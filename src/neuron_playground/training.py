from __future__ import annotations

from threading import Condition, Thread
from time import monotonic
from typing import Literal

import numpy as np
import torch
from pydantic import Field
from torch import Tensor
from torch.nn import functional as F

from .data import Dataset, Prepared
from .graph import Contract, Graph, GraphError, Network

Loss = Literal["mse", "mae", "binary", "multiclass"]
Command = Literal[
    "run",
    "pause",
    "stop",
    "forward",
    "loss",
    "backward",
    "update",
    "step",
    "epoch",
    "speed",
]


class Settings(Contract):
    loss: Loss = "mse"
    optimizer: Literal["sgd", "momentum", "adam", "rmsprop"] = "adam"
    rate: float = Field(default=0.02, gt=0, le=10)
    seed: int = Field(default=7, ge=0, le=2**32 - 1)
    batch: int = Field(default=32, ge=1, le=4096)
    epochs: int = Field(default=50, ge=1, le=1000)
    device: Literal["cpu", "cuda", "auto"] = "auto"
    initialization: Literal["graph", "seeded"] = "graph"
    clip: float = Field(default=0, ge=0, le=1e6)
    interval: int = Field(default=1, ge=1, le=1000)


class Checkpoint(Contract):
    graph: Graph
    epoch: int = Field(ge=0, le=1000)
    cursor: int = Field(ge=0, le=20000)
    step: int = Field(ge=0, le=20_000_000)
    optimizer: dict[str, dict[str, float | list[float]]]


class RunRequest(Contract):
    graph: Graph
    dataset: Dataset
    settings: Settings
    checkpoint: Checkpoint | None = None


class ParameterEdit(Contract):
    weights: dict[str, float] = Field(default_factory=dict, max_length=4096)
    biases: dict[str, float] = Field(default_factory=dict, max_length=256)


def device_for(choice: str) -> str:
    available = torch.cuda.is_available()
    if choice == "cuda" and not available:
        raise GraphError(
            "CUDA is unavailable. Install the CUDA PyTorch build or choose CPU."
        )
    return "cuda" if available and choice != "cpu" else "cpu"


def loss_for(prediction: Tensor, target: Tensor, kind: Loss, weights: Tensor) -> Tensor:
    if kind == "binary":
        each = F.binary_cross_entropy_with_logits(
            prediction, target, reduction="none"
        ).mean(1)
    elif kind == "multiclass":
        each = F.cross_entropy(prediction, target[:, 0].long(), reduction="none")
    elif kind == "mae":
        each = (prediction - target).abs().mean(1)
    else:
        each = (prediction - target).square().mean(1)
    return (each * weights).sum() / weights.sum()


class Run:
    def __init__(self, request: RunRequest):
        self.settings = request.settings
        self.device = device_for(self.settings.device)
        self.data = Prepared(request.dataset)
        checkpoint = request.checkpoint
        self.model = Network(
            checkpoint.graph if checkpoint else request.graph, self.device
        )
        if self.model.layout.features != self.data.x.shape[1]:
            raise GraphError(
                f"The graph needs {self.model.layout.features} input features."
            )
        width = self.model.layout.output_width
        targets = self.data.y
        kind = self.settings.loss
        if kind == "multiclass":
            if (
                width < 2
                or targets.shape[1] != 1
                or not (
                    (targets == targets.astype(int))
                    & (targets >= 0)
                    & (targets < width)
                ).all()
            ):
                raise GraphError(
                    "Multiclass training needs one integer class ID per sample and at least two output logits."
                )
        elif width != targets.shape[1] or (
            kind == "binary"
            and (width != 1 or not ((targets == 0) | (targets == 1)).all())
        ):
            raise GraphError(
                "The output and target shapes do not match the selected loss."
            )
        if kind in ("binary", "multiclass"):
            by_id = {node.id: node for node in self.model.layout.order}
            for output in self.model.layout.outputs:
                parent = by_id[self.model.layout.incoming[output.id][0].source]
                if parent.kind in ("neuron", "activation") and parent.activation in (
                    "sigmoid",
                    "softmax",
                ):
                    raise GraphError(
                        "Classification loss expects logits. Set the final activation to Linear."
                    )
        if not self.model.weights.numel():
            raise GraphError("Add a trainable neuron before training.")
        if self.settings.initialization == "seeded" and not checkpoint:
            generator = torch.Generator().manual_seed(self.settings.seed)
            with torch.no_grad():
                weights = (
                    torch.randn(self.model.weights.shape, generator=generator) * 0.5
                )
                self.model.weights.copy_(weights.to(self.device))
                self.model.biases.zero_()
        params = list(self.model.parameters())
        rate = self.settings.rate
        optimizers = {
            "sgd": lambda: torch.optim.SGD(params, lr=rate),
            "momentum": lambda: torch.optim.SGD(params, lr=rate, momentum=0.9),
            "adam": lambda: torch.optim.Adam(params, lr=rate),
            "rmsprop": lambda: torch.optim.RMSprop(params, lr=rate),
        }
        self.optimizer = optimizers[self.settings.optimizer]()
        self.x = torch.tensor(self.data.x, dtype=torch.float32, device=self.device)
        self.y = torch.tensor(targets, dtype=torch.float32, device=self.device)
        self.weights = torch.tensor(
            self.data.weights, dtype=torch.float32, device=self.device
        )
        self.epoch = checkpoint.epoch if checkpoint else 0
        self.step = checkpoint.step if checkpoint else 0
        self.cursor = checkpoint.cursor if checkpoint else 0
        if self.cursor >= len(self.data.train) or self.epoch >= self.settings.epochs:
            raise GraphError("The checkpoint does not fit these run settings.")
        if checkpoint:
            self.restore_optimizer(checkpoint)
        self.phase = "ready"
        self.condition = Condition()
        self.command: Command | None = None
        self.delay_ms = 0
        self.status = "paused"
        self.error: str | None = None
        self.metrics: list[dict] = []
        self.checkpoints: list[dict] = []
        self.details: dict = {}
        self.prediction: Tensor | None = None
        self.batch_loss: Tensor | None = None
        self.selected: Tensor
        self.last_graph = self.model.graph().model_dump()
        self.last_publish = monotonic()
        self.elapsed = 0.0
        self.save()
        self.published = self.snapshot()
        Thread(target=self.work, daemon=True).start()

    def restore_optimizer(self, checkpoint: Checkpoint):
        allowed = {
            "sgd": set(),
            "momentum": {"momentum_buffer"},
            "adam": {"step", "exp_avg", "exp_avg_sq"},
            "rmsprop": {"step", "square_avg"},
        }[self.settings.optimizer]
        for name, values in checkpoint.optimizer.items():
            if name not in ("biases", "weights") or set(values) != allowed:
                raise GraphError(
                    "Checkpoint optimizer state does not match the optimizer."
                )
            parameter = self.model.biases if name == "biases" else self.model.weights
            state = {}
            for key, value in values.items():
                tensor = torch.tensor(
                    value,
                    dtype=torch.float32,
                    device="cpu" if key == "step" else self.device,
                )
                expected = torch.Size([]) if key == "step" else parameter.shape
                if tensor.shape != expected or not torch.isfinite(tensor).all():
                    raise GraphError("Checkpoint optimizer state has an invalid value.")
                state[key] = tensor
            self.optimizer.state[parameter] = state

    def save(self):
        optimizer = {
            name: {
                key: tensor.detach().cpu().tolist()
                for key, tensor in self.optimizer.state.get(parameter, {}).items()
            }
            for name, parameter in (
                ("biases", self.model.biases),
                ("weights", self.model.weights),
            )
            if self.optimizer.state.get(parameter)
        }
        checkpoint = {
            "epoch": self.epoch,
            "step": self.step,
            "cursor": self.cursor,
            "graph": self.last_graph,
            "optimizer": optimizer,
        }
        if self.checkpoints and self.checkpoints[-1]["step"] == self.step:
            self.checkpoints[-1] = checkpoint
        else:
            self.checkpoints.append(checkpoint)
            if len(self.checkpoints) > 201:
                self.checkpoints.pop(1)

    def snapshot(self) -> dict:
        return {
            "device": self.device,
            "status": self.status,
            "error": self.error,
            "phase": self.phase,
            "epoch": self.epoch,
            "step": self.step,
            "graph": self.last_graph,
            "elapsed": self.elapsed,
            "metrics": self.metrics.copy(),
            "checkpoints": self.checkpoints.copy(),
            "details": self.details,
            "split": self.data.summary(),
        }

    def get(self):
        with self.condition:
            return self.published

    def edit_parameters(self, edit: ParameterEdit):
        with self.condition:
            if self.status != "paused" or self.command is not None:
                raise GraphError("Pause training before editing weights or biases.")
            changes = []
            for values, indexes, parameter in (
                (edit.weights, self.model.weight_index, self.model.weights),
                (edit.biases, self.model.bias_index, self.model.biases),
            ):
                if any(key not in indexes for key in values):
                    raise GraphError(
                        "Select an existing trainable weight or neuron bias."
                    )
                tensor = torch.tensor(
                    list(values.values()), device=self.device, dtype=torch.float32
                )
                if not torch.isfinite(tensor).all():
                    raise GraphError(
                        "Use finite values within the model's numeric range."
                    )
                changes.append((parameter, [indexes[key] for key in values], tensor))
            with torch.no_grad():
                for parameter, indexes, values in changes:
                    parameter[indexes] = values
            self.optimizer.zero_grad(set_to_none=True)
            self.prediction = None
            self.batch_loss = None
            self.model.trace = {}
            self.details = {}
            self.phase = "ready"
            self.last_graph = self.model.graph().model_dump()
            self.save()
            self.published = self.snapshot()
            return self.published

    def send(self, command: Command, delay_ms: int | None = None):
        with self.condition:
            if (
                self.status in ("completed", "stopped", "failed")
                or self.command == "stop"
            ):
                raise GraphError("Create a run or resume a checkpoint.")
            if delay_ms is not None:
                self.delay_ms = delay_ms
            if command == "speed":
                self.condition.notify_all()
                return
            if command == "pause":
                self.command = None
                self.condition.notify_all()
                return
            if command != "stop" and self.command is not None:
                raise GraphError("Pause the current action before starting another.")
            if (
                command in ("forward", "loss", "backward", "update")
                and command
                != {
                    "ready": "forward",
                    "forward": "loss",
                    "loss": "backward",
                    "backward": "update",
                }[self.phase]
            ):
                raise GraphError("Run Forward, Loss, Backward, and Update in order.")
            self.command = command
            self.condition.notify()

    def work(self):
        try:
            while True:
                with self.condition:
                    if self.command is None:
                        self.status = "paused"
                        self.published = self.snapshot()
                        self.condition.wait_for(lambda: self.command is not None)
                    command = self.command
                    before = self.epoch
                    if command == "stop":
                        self.status = "stopped"
                        self.last_graph = self.model.graph().model_dump()
                        self.save()
                        self.published = self.snapshot()
                        return
                    self.status = "running"
                    self.published = {**self.published, "status": "running"}
                start = monotonic()
                if command in ("run", "epoch", "step"):
                    while self.phase != "backward":
                        self.advance(inspect=command == "step")
                    self.advance(inspect=command == "step")
                else:
                    self.advance()
                with self.condition:
                    self.elapsed += monotonic() - start
                    if self.epoch >= self.settings.epochs:
                        self.status = "completed"
                        self.last_graph = self.model.graph().model_dump()
                        self.save()
                        self.published = self.snapshot()
                        return
                    if self.command == command and (
                        command not in ("run", "epoch")
                        or (command == "epoch" and self.epoch > before)
                    ):
                        self.command = None
                    if self.command is None:
                        self.status = "paused"
                    if (
                        self.command != "run"
                        or self.epoch > before
                        or monotonic() - self.last_publish >= 0.2
                    ):
                        self.last_graph = self.model.graph().model_dump()
                        self.last_publish = monotonic()
                        self.published = self.snapshot()
                    if self.command == "run" and self.delay_ms:
                        delay = self.delay_ms
                        self.condition.wait_for(
                            lambda delay=delay: self.command != "run" or self.delay_ms != delay,
                            timeout=delay / 1000,
                        )
        except (GraphError, RuntimeError, OverflowError) as exc:
            with self.condition:
                self.status = "failed"
                self.error = (
                    "CUDA ran out of memory. Resume a checkpoint on CPU or use a smaller batch."
                    if isinstance(exc, torch.OutOfMemoryError)
                    else str(exc)
                )
                self.published = self.snapshot()

    def advance(self, inspect: bool = True):
        if self.phase == "ready":
            ids = np.random.default_rng([self.settings.seed, self.epoch]).permutation(
                self.data.train
            )
            self.selected = torch.as_tensor(
                ids[self.cursor : self.cursor + self.settings.batch], device=self.device
            )
            self.optimizer.zero_grad(set_to_none=True)
            self.prediction = self.model(
                self.x[self.selected].requires_grad_(inspect), inspect=inspect
            )
            self.details = {"trace": self.model.inspect()} if inspect else {}
            self.phase = "forward"
        elif self.phase == "forward":
            assert self.prediction is not None
            self.batch_loss = loss_for(
                self.prediction,
                self.y[self.selected],
                self.settings.loss,
                self.weights[self.selected],
            )
            self.phase = "loss"
            if inspect:
                self.details = {**self.details, "loss": self.batch_loss.detach().item()}
        elif self.phase == "loss":
            assert self.batch_loss is not None
            if not torch.isfinite(self.batch_loss):
                raise GraphError(
                    "Training produced a non-finite loss. Reduce the learning rate."
                )
            self.batch_loss.backward()
            self.phase = "backward"
            if inspect:
                self.details = {
                    **self.details,
                    "trace": self.model.inspect(),
                    "gradients": self.model.parameter_gradients(),
                }
        else:
            assert self.batch_loss is not None
            if self.settings.clip:
                torch.nn.utils.clip_grad_norm_(
                    self.model.parameters(), self.settings.clip, error_if_nonfinite=True
                )
            if any(
                param.grad is not None and not torch.isfinite(param.grad).all()
                for param in self.model.parameters()
            ):
                raise GraphError(
                    "Training produced a non-finite gradient. Reduce the learning rate."
                )
            previous = self.last_graph
            self.optimizer.step()
            self.step += 1
            self.cursor += len(self.selected)
            if self.cursor >= len(self.data.train):
                self.cursor = 0
                self.epoch += 1
            if inspect or not self.cursor:
                self.last_graph = self.model.graph().model_dump()
            if inspect:
                self.details = {
                    **self.details,
                    "before": previous,
                    "after": self.last_graph,
                }
            if not self.cursor:
                validation = self.evaluate(self.data.validation)
                training = self.evaluate(self.data.train)
                if not np.isfinite([training, validation]).all():
                    raise GraphError(
                        "Training produced a non-finite evaluation loss. Reduce the learning rate."
                    )
                self.metrics.append(
                    {
                        "epoch": self.epoch,
                        "step": self.step,
                        "training": training,
                        "validation": validation,
                    }
                )
                if self.epoch % self.settings.interval == 0:
                    self.save()
            self.prediction = None
            self.batch_loss = None
            self.model.trace = {}
            self.phase = "ready"

    def evaluate(self, ids: np.ndarray) -> float:
        with torch.no_grad():
            indexes = torch.as_tensor(ids, device=self.device)
            return loss_for(
                self.model(self.x[indexes]),
                self.y[indexes],
                self.settings.loss,
                self.weights[indexes],
            ).item()

    def test(self) -> float:
        result = self.get()
        if result["status"] != "completed":
            raise GraphError("Complete the run before evaluating the test split.")
        return self.evaluate(self.data.test)
