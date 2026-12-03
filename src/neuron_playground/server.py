from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from threading import Lock
from typing import Literal
from uuid import uuid4

import numpy as np
import torch
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from .data import Dataset, Prepared
from .export import model_code
from .expressions import values
from .graph import Contract, Graph, GraphError, Network, sample_tensor
from .projects import ProjectError, ProjectSave, ProjectStore
from .training import (
    Command,
    Loss,
    ParameterEdit,
    Run,
    RunRequest,
    device_for,
    loss_for,
)


class Evaluation(Contract):
    graph: Graph
    features: list[list[float]] = Field(min_length=1, max_length=20000)
    nodes: list[str] | None = Field(default=None, max_length=256)


class Expression(Contract):
    expression: str = Field(min_length=1, max_length=256)
    features: list[list[float]] = Field(min_length=3, max_length=20000)


class Projection(Contract):
    points: list[list[float]] = Field(min_length=3, max_length=2500)


class Landscape(Contract):
    graph: Graph
    dataset: Dataset
    loss: Loss
    horizontal: str
    vertical: str
    radius: float = Field(gt=0, le=1000)


class Control(Contract):
    action: Command
    delay_ms: int | None = Field(default=None, ge=0, le=2000)


class Export(Contract):
    graph: Graph
    target: Literal["numpy", "torch"]


@lru_cache(maxsize=1)
def devices():
    available = torch.cuda.is_available()
    return {
        "cuda": available,
        "default": device_for("auto"),
        "name": torch.cuda.get_device_name(0) if available else None,
    }


class LocalRequests:
    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        if scope["type"] != "http" or scope["method"] != "POST":
            await self.app(scope, receive, send)
            return
        request = Request(scope, receive)
        origin = request.headers.get("origin")
        if origin and origin != f"{request.url.scheme}://{request.headers.get('host')}":
            response = JSONResponse(
                {"detail": "Use the local app to make this request."}, status_code=403
            )
            await response(scope, receive, send)
            return
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
            response = JSONResponse(
                {"detail": "Send application/json."}, status_code=415
            )
            await response(scope, receive, send)
            return
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > 32 * 1024 * 1024:
                response = JSONResponse(
                    {"detail": "The request exceeds 32 MiB."}, status_code=413
                )
                await response(scope, receive, send)
                return
            body.extend(chunk)
        pending = True

        async def replay():
            nonlocal pending
            if pending:
                pending = False
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        await self.app(scope, replay, send)


def create_app(static: Path | None = None, project_dir: Path | None = None) -> FastAPI:
    app = FastAPI(title="Neuron Playground")
    app.add_middleware(LocalRequests)
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"]
    )
    runs: dict[str, Run] = {}
    lock = Lock()
    project_store = ProjectStore(
        project_dir
        or Path(
            os.environ.get("NEURON_PLAYGROUND_PROJECTS")
            or str(Path(__file__).resolve().parents[2] / ".runtime/projects")
        )
    )

    @app.exception_handler(ProjectError)
    async def invalid_project(_request: Request, exc: ProjectError):
        return JSONResponse({"detail": str(exc)}, status_code=exc.status)

    @app.get("/api/projects")
    def list_projects():
        try:
            return project_store.list()
        except OSError as exc:
            raise HTTPException(
                500, "Cannot read the project folder. Check its permissions."
            ) from exc

    @app.post("/api/projects/save")
    def save_project(query: ProjectSave):
        try:
            return project_store.save(query)
        except OSError as exc:
            raise HTTPException(
                500,
                "Cannot save the project. Check folder permissions and free disk space.",
            ) from exc

    @app.get("/api/projects/{filename}")
    def read_project(filename: str):
        try:
            return project_store.read(filename)
        except OSError as exc:
            raise HTTPException(
                500, "Cannot read the project file. Check its permissions."
            ) from exc

    @app.exception_handler(GraphError)
    async def invalid(_request: Request, exc: GraphError):
        return JSONResponse({"detail": str(exc)}, status_code=422)

    @app.get("/api/devices")
    def get_devices():
        return devices()

    @app.post("/api/evaluate")
    def evaluate(query: Evaluation):
        if any(len(row) > 256 for row in query.features):
            raise GraphError("Use at most 256 input features.")
        model = Network(query.graph)
        if any(len(row) != model.layout.features for row in query.features):
            raise GraphError(f"The graph needs {model.layout.features} input features.")
        with torch.no_grad():
            batch = sample_tensor(query.features, "cpu")
            prediction = model(batch)
        keys = set(model.trace) if query.nodes is None else set(query.nodes)
        if not torch.isfinite(prediction).all():
            raise GraphError("A node produced a non-finite value.")
        if (
            len(query.features) * sum(model.layout.sizes.get(key, 0) for key in keys)
            > 2_000_000
        ):
            raise GraphError("Select fewer nodes or samples to plot.")
        trace = {}
        for key, (z, a, terms) in model.trace.items():
            if key not in keys:
                continue
            if not (torch.isfinite(z).all() and torch.isfinite(a).all()):
                raise GraphError("A node produced a non-finite value.")
            trace[key] = {"z": z.tolist(), "a": a.tolist()}
            if terms:
                trace[key]["terms"] = [term[:1].tolist() for term in terms]
        return {"predictions": prediction.tolist(), "trace": trace}

    @app.post("/api/expression")
    def expression(query: Expression):
        width = len(query.features[0])
        if not 1 <= width <= 3 or any(len(row) != width for row in query.features):
            raise GraphError("Use one to three input features.")
        return {"values": values(query.expression, query.features).tolist()}

    @app.post("/api/project")
    def project(query: Projection):
        width = len(query.points[0])
        if not 4 <= width <= 256 or any(len(row) != width for row in query.points):
            raise GraphError(
                "Projection needs rows with the same four or more features."
            )
        points = np.asarray(query.points, dtype=np.float64)
        if np.abs(points).max() > 1e30:
            raise GraphError("Projection input magnitudes exceed the supported range.")
        centered = points - points.mean(0)
        scale = centered.std(0)
        scaled = centered / np.where(scale == 0, 1, scale)
        _, values, vectors = np.linalg.svd(scaled, full_matrices=False)
        ratios = values**2
        total = ratios.sum()
        return {
            "points": (scaled @ vectors[:2].T).tolist(),
            "variance": (ratios[:2] / total).tolist() if total else [0, 0],
        }

    @app.post("/api/landscape")
    def landscape(query: Landscape):
        model = Network(query.graph)
        if query.horizontal == query.vertical:
            raise GraphError("Select two different parameters.")
        if len(query.graph.nodes) > 64 or len(query.graph.edges) > 256:
            raise GraphError(
                "Use a graph with at most 64 nodes and 256 connections for a loss landscape."
            )
        params = {
            **{f"w:{key}": (model.weights, i) for key, i in model.weight_index.items()},
            **{f"b:{key}": (model.biases, i) for key, i in model.bias_index.items()},
        }
        if query.horizontal not in params or query.vertical not in params:
            raise GraphError("Select two trainable parameters.")
        data = Prepared(query.dataset)
        if model.layout.features != data.x.shape[1]:
            raise GraphError("The dataset input shape does not match the graph.")
        width = model.layout.output_width
        if query.loss == "multiclass":
            if (
                width < 2
                or data.y.shape[1] != 1
                or any(
                    value != int(value) or value < 0 or value >= width
                    for value in data.y[:, 0]
                )
            ):
                raise GraphError("Use integer targets and one output logit per class.")
        elif width != data.y.shape[1] or (
            query.loss == "binary"
            and (width != 1 or not ((data.y == 0) | (data.y == 1)).all())
        ):
            raise GraphError(
                "The output and target shapes do not match the selected loss."
            )
        ids = data.train[:128]
        features, target, weights = (
            torch.tensor(array[ids], dtype=torch.float32)
            for array in (data.x, data.y, data.weights)
        )
        row, ri = params[query.horizontal]
        col, ci = params[query.vertical]
        xs = torch.linspace(-query.radius, query.radius, 13) + row[ri].item()
        ys = torch.linspace(-query.radius, query.radius, 13) + col[ci].item()
        z = []
        with torch.no_grad():
            for y in ys:
                col[ci] = y
                losses = []
                for x in xs:
                    row[ri] = x
                    value = loss_for(model(features), target, query.loss, weights)
                    losses.append(value.item() if torch.isfinite(value) else None)
                z.append(losses)
        return {"x": xs.tolist(), "y": ys.tolist(), "z": z, "samples": len(ids)}

    @app.post("/api/datasets/inspect")
    def inspect(data: Dataset):
        return Prepared(data).summary()

    def find(run_id: str):
        with lock:
            run = runs.get(run_id)
        if run is None:
            raise HTTPException(
                status_code=404,
                detail="Run not found. Load a saved checkpoint to resume.",
            )
        return run

    @app.post("/api/runs", status_code=201)
    def start_run(query: RunRequest):
        with lock:
            if len(runs) >= 8:
                finished = next(
                    (
                        key
                        for key, run in runs.items()
                        if run.get()["status"] in ("completed", "failed", "stopped")
                    ),
                    None,
                )
                if finished is None:
                    raise HTTPException(
                        status_code=409, detail="Stop an existing run first."
                    )
                del runs[finished]
            try:
                run = Run(query)
            except torch.OutOfMemoryError as exc:
                raise GraphError(
                    "CUDA ran out of memory. Choose CPU or use a smaller dataset."
                ) from exc
            run_id = uuid4().hex
            runs[run_id] = run
        return {"id": run_id, **run.get()}

    @app.get("/api/runs/{run_id}")
    def run_status(run_id: str):
        return {"id": run_id, **find(run_id).get()}

    @app.post("/api/runs/{run_id}/control", status_code=202)
    def control(run_id: str, command: Control):
        find(run_id).send(command.action, command.delay_ms)
        return {"accepted": True}

    @app.post("/api/runs/{run_id}/parameters")
    def edit_parameters(run_id: str, parameters: ParameterEdit):
        return {"id": run_id, **find(run_id).edit_parameters(parameters)}

    @app.get("/api/runs/{run_id}/test")
    def test_run(run_id: str):
        return {"loss": find(run_id).test()}

    @app.post("/api/export", response_class=PlainTextResponse)
    def export(query: Export):
        return model_code(query.graph, query.target)

    if static:
        app.mount("/", StaticFiles(directory=static, html=True), name="site")
    return app
