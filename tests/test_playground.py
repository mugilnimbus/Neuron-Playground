import json
import shutil
import subprocess
from time import monotonic, sleep

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient

from neuron_playground.data import Dataset, Prepared
from neuron_playground.export import model_code
from neuron_playground.graph import Graph, GraphError, Network
from neuron_playground.server import create_app
from neuron_playground.training import device_for


def example(name="absolute"):
    node = shutil.which("node")
    assert node is not None, "Install Node.js to exercise the shared fixtures."
    code = f"import {{example}} from './web/src/graph.ts'; console.log(JSON.stringify(example({json.dumps(name)})))"
    return json.loads(
        subprocess.check_output(
            [node, "--input-type=module", "-e", code], encoding="utf-8"
        )
    )


@pytest.fixture(scope="module")
def client():
    return TestClient(create_app())


def samples():
    return {
        "samples": [{"x": [x / 8], "y": [2 * x / 8 - 0.4]} for x in range(-16, 17)],
        "seed": 7,
    }


def status(client, run_id):
    response = client.get(f"/api/runs/{run_id}")
    assert response.status_code == 200, response.text
    return response.json()


def action(client, run_id, name, predicate=lambda r: r["status"] != "running"):
    response = client.post(f"/api/runs/{run_id}/control", json={"action": name})
    assert response.status_code == 202, response.text
    timeout = monotonic() + 25
    while monotonic() < timeout:
        result = status(client, run_id)
        assert result["status"] != "failed", result["error"]
        if predicate(result):
            return result
        sleep(0.025)
    pytest.fail(f"Run did not finish command {name}: {result}")


def test_local_browser_graph_matches_typescript_trace(client):
    node = shutil.which("node")
    assert node is not None
    cases = {
        "absolute": [[-3], [-2], [0], [2]],
        "single-relu": [[-4], [0], [1], [3]],
        "xor": [[0, 0], [0, 1], [1, 0], [1, 1]],
    }
    code = f"""import {{example,evaluator}} from './web/src/graph.ts';
    const cases={json.dumps(cases)};
    console.log(JSON.stringify(Object.entries(cases).map(([name, features]) => {{
        const graph=example(name);
        return {{graph, features, rows:features.map(evaluator(graph))}};
    }})));"""
    fixtures = json.loads(
        subprocess.check_output(
            [node, "--input-type=module", "-e", code], encoding="utf-8"
        )
    )
    for fixture in fixtures:
        response = client.post(
            "/api/evaluate", json={k: fixture[k] for k in ("graph", "features")}
        )
        assert response.status_code == 200, response.text
        trace = response.json()["trace"]
        for index, row in enumerate(fixture["rows"]):
            for node_id, signal in row.items():
                for field in ("z", "a"):
                    np.testing.assert_allclose(
                        trace[node_id][field][index],
                        signal[field],
                        atol=1e-6,
                        rtol=1e-5,
                    )


def test_gradients_at_fanout_match_finite_differences():
    spec = Graph.model_validate(example())
    # Bias the first branch so both paths carry a gradient.
    spec.nodes[1].bias = 0.7
    model = Network(spec)
    x = torch.tensor([[0.31], [-0.8]], requires_grad=True)
    prediction = model(x, inspect=True)
    prediction.square().sum().backward()
    grad = model.parameter_gradients()
    epsilon = 1e-3
    for variable, entities, attr in (
        ("weights", spec.edges, "weight"),
        ("biases", spec.nodes, "bias"),
    ):
        for entity in entities:
            if entity.id not in grad[variable]:
                continue
            value = getattr(entity, attr)
            setattr(entity, attr, value + epsilon)
            plus = Network(spec)(x).square().sum().item()
            setattr(entity, attr, value - epsilon)
            minus = Network(spec)(x).square().sum().item()
            setattr(entity, attr, value)
            assert grad[variable][entity.id] == pytest.approx(
                (plus - minus) / (2 * epsilon), abs=5e-4
            )


@pytest.mark.parametrize("target", ["numpy", "torch"])
def test_export_matches_visible_graph(target):
    graph = Graph.model_validate(example("xor"))
    model = Network(graph)
    batch = torch.tensor([[0.3, -0.7], [0.91, 0.2], [-1.2, 1.8]])
    namespace = {}
    exec(model_code(graph, target), namespace)  # noqa: S102 - execute only generated fixture code
    output = namespace["predict"](batch if target == "torch" else batch.numpy())
    np.testing.assert_allclose(
        model(batch).detach().numpy(), output, atol=1e-6, rtol=1e-5
    )


def test_split_normalizes_only_training_samples():
    data = Dataset.model_validate({**samples(), "normalize": True})
    split = Prepared(data)
    raw = np.asarray([sample.x for sample in data.samples])
    np.testing.assert_allclose(split.mean, raw[split.train].mean(0))
    np.testing.assert_allclose(split.x[split.train].mean(0), [0], atol=1e-10)
    assert len(set(split.train) | set(split.validation) | set(split.test)) == len(raw)
    assert not set(split.train) & (set(split.validation) | set(split.test))


def test_local_api_rejects_cross_origin_and_invalid_connection(client):
    assert (
        client.post(
            "/api/evaluate", json={}, headers={"Origin": "https://other.example"}
        ).status_code
        == 403
    )
    spec = example("series")
    spec["edges"].append({"id": "loop", "source": "n2", "target": "n1", "weight": 1})
    response = client.post("/api/evaluate", json={"graph": spec, "features": [[0]]})
    assert response.status_code == 422
    assert "cycle" in response.json()["detail"]


def test_training_steps_and_resumes_exactly_from_checkpoint(client):
    settings = {"device": "cpu", "epochs": 15, "batch": 8, "rate": 0.08, "interval": 1}
    body = {"graph": example("single"), "dataset": samples(), "settings": settings}
    initial = client.post("/api/runs", json=body)
    assert initial.status_code == 201, initial.text
    run_id = initial.json()["id"]
    for name, expected in (
        ("forward", "forward"),
        ("loss", "loss"),
        ("backward", "backward"),
    ):
        result = action(
            client, run_id, name, lambda r, phase=expected: r["phase"] == phase
        )
    assert result["details"]["gradients"]["weights"]["x-n1"] != 0
    updated = action(client, run_id, "update", lambda r: r["step"] == 1)
    assert updated["details"]["before"] != updated["details"]["after"]
    epoch = action(
        client, run_id, "epoch", lambda r: r["epoch"] == 1 and r["status"] == "paused"
    )
    completed = action(client, run_id, "run", lambda r: r["status"] == "completed")
    assert completed["metrics"][-1]["training"] < completed["metrics"][0]["training"]
    assert client.get(f"/api/runs/{run_id}/test").json()["loss"] < 0.02
    resumed = client.post(
        "/api/runs", json={**body, "checkpoint": epoch["checkpoints"][-1]}
    )
    assert resumed.status_code == 201, resumed.text
    final = action(
        client, resumed.json()["id"], "run", lambda r: r["status"] == "completed"
    )
    assert final["graph"] == completed["graph"]


def test_device_auto_and_override():
    assert device_for("cpu") == "cpu"
    assert device_for("auto") == ("cuda" if torch.cuda.is_available() else "cpu")
    if not torch.cuda.is_available():
        with pytest.raises(GraphError, match="unavailable"):
            device_for("cuda")


@pytest.mark.skipif(not torch.cuda.is_available(), reason="Requires a CUDA GPU")
def test_cuda_and_cpu_first_optimizer_step_match(client):
    body = {"graph": example("absolute"), "dataset": samples()}
    results = []
    for target in ("auto", "cpu"):
        request = {**body, "settings": {"device": target, "epochs": 2, "batch": 64}}
        created = client.post("/api/runs", json=request)
        assert created.status_code == 201, created.text
        run = created.json()
        assert run["device"] == ("cuda" if target == "auto" else "cpu")
        results.append(action(client, run["id"], "step", lambda r: r["step"] == 1))
    for name in ("biases", "weights"):
        for key, value in results[0]["details"]["gradients"][name].items():
            assert results[1]["details"]["gradients"][name][key] == pytest.approx(
                value, rel=1e-5, abs=1e-6
            )
    for gpu_edge, cpu_edge in zip(
        results[0]["graph"]["edges"], results[1]["graph"]["edges"], strict=True
    ):
        assert gpu_edge["weight"] == pytest.approx(
            cpu_edge["weight"], rel=1e-5, abs=1e-6
        )
    checkpoint = results[0]["checkpoints"][-1]
    resumed = client.post(
        "/api/runs",
        json={
            **body,
            "checkpoint": checkpoint,
            "settings": {"device": "cpu", "epochs": 2, "batch": 64},
        },
    )
    assert resumed.status_code == 201, resumed.text
    final = action(
        client, resumed.json()["id"], "run", lambda r: r["status"] == "completed"
    )
    assert final["step"] == 2


def test_synthetic_expression_accepts_math_and_rejects_calls(client):
    features = [[0], [1], [2]]
    response = client.post(
        "/api/expression", json={"expression": "x**2 + sin(x)", "features": features}
    )
    assert response.status_code == 200, response.text
    assert response.json()["values"] == pytest.approx(
        [x**2 + np.sin(x) for [x] in features]
    )
    rejected = client.post(
        "/api/expression", json={"expression": "x.__class__", "features": features}
    )
    assert rejected.status_code == 422


def test_pca_and_landscape_return_real_evaluations(client):
    projected = client.post(
        "/api/project", json={"points": [[i, 2 * i, -3 * i, 4 * i] for i in range(6)]}
    )
    assert projected.status_code == 200, projected.text
    assert projected.json()["variance"][0] == pytest.approx(1)
    response = client.post(
        "/api/landscape",
        json={
            "graph": example("single"),
            "dataset": samples(),
            "loss": "mse",
            "horizontal": "w:x-n1",
            "vertical": "b:n1",
            "radius": 1,
        },
    )
    assert response.status_code == 200, response.text
    landscape = response.json()
    assert landscape["z"][4][-1] < landscape["z"][6][6]


@pytest.mark.parametrize(
    "kind", ["relu", "leaky_relu", "sigmoid", "tanh", "elu", "softplus", "gelu"]
)
def test_each_scalar_activation_exports_with_same_values(kind):
    raw = example("single-relu")
    raw["nodes"][2]["activation"] = kind
    graph = Graph.model_validate(raw)
    batch = torch.tensor([[-100.0], [-0.2], [0.0], [0.4], [80.0]])
    namespace = {}
    exec(model_code(graph, "numpy"), namespace)  # noqa: S102 - only fixture-generated source
    primary = Network(graph)(batch).detach().numpy()
    np.testing.assert_allclose(
        primary, namespace["predict"](batch.numpy()), atol=1e-6, rtol=1e-5
    )


@pytest.mark.parametrize("loss", ["binary", "multiclass"])
def test_classification_losses_train_the_visible_graph(client, loss):
    graph = example("single")
    if loss == "multiclass":
        graph["nodes"].extend(
            [
                {**graph["nodes"][1], "id": "class2", "name": "Logit 2"},
                {**graph["nodes"][2], "id": "output2", "name": "Output 2"},
            ]
        )
        graph["edges"].extend(
            [
                {"source": "x", "target": "class2", "id": "w2", "weight": 0.1},
                {"source": "class2", "target": "output2", "id": "v2", "weight": 1},
            ]
        )
    points = {"samples": [{"x": [i / 8], "y": [int(i > 0)]} for i in range(-32, 33)]}
    created = client.post(
        "/api/runs",
        json={
            "graph": graph,
            "dataset": points,
            "settings": {"epochs": 12, "device": "cpu", "loss": loss, "rate": 0.12},
        },
    )
    assert created.status_code == 201, created.text
    final = action(
        client, created.json()["id"], "run", lambda r: r["status"] == "completed"
    )
    assert final["metrics"][-1]["validation"] < final["metrics"][0]["validation"]


def test_layer_metadata_and_zero_activation_match_exports(client):
    raw = example("single")
    raw["layers"] = [
        {"id": "input", "name": "Inputs", "kind": "input"},
        {"id": "hidden", "name": "Hidden 1", "kind": "hidden"},
        {"id": "output", "name": "Output", "kind": "output"},
    ]
    for node, layer in zip(raw["nodes"], ["input", "hidden", "output"], strict=True):
        node["layer"] = layer
    raw["nodes"][1]["activation"] = "zero"
    graph = Graph.model_validate(raw)
    batch = torch.tensor([[-2.0], [1.0], [3.0]])
    model = Network(graph)
    result = model(batch)
    assert torch.equal(result, torch.zeros_like(result))
    result.sum().backward()
    for target in ["numpy", "torch"]:
        namespace = {}
        exec(model_code(graph, target), namespace)  # noqa: S102 - fixture-generated source
        output = namespace["predict"](batch.numpy() if target == "numpy" else batch)
        np.testing.assert_array_equal(output, 0)
    response = client.post("/api/evaluate", json={"graph": raw, "features": [[2.0]]})
    assert response.status_code == 200, response.text
    assert response.json()["predictions"] == [[0.0]]
    raw["nodes"][1]["layer"] = "missing"
    with pytest.raises(GraphError, match="layer"):
        Network(Graph.model_validate(raw))


def test_dataset_categories_and_feature_names_round_trip():
    raw = {
        "samples": [{"x": [0.2, 0.5], "y": [i]} for i in range(3)],
        "task": "classification",
        "featureNames": ["Width", "Height"],
        "categories": [
            {"name": "A", "color": "#62b9ee"},
            {"name": "B", "color": "#ed8cb8"},
            {"name": "C", "color": "#80ccaa"},
        ],
    }
    restored = Dataset.model_validate(raw).model_dump()
    assert restored["categories"] == raw["categories"]
    assert restored["featureNames"] == raw["featureNames"]


def test_paused_edits_keep_optimizer_and_resume_same_run(client):
    # training.parameters: preserve run identity, cursor, and optimizer memory.
    body = {
        "graph": example("single"),
        "dataset": samples(),
        "settings": {"device": "cpu", "epochs": 10, "batch": 8},
    }
    run_id = client.post("/api/runs", json=body).json()["id"]
    before = action(
        client, run_id, "epoch", lambda r: r["epoch"] == 1 and r["status"] == "paused"
    )
    changed = client.post(
        f"/api/runs/{run_id}/parameters",
        json={"weights": {"x-n1": -2.5}, "biases": {"n1": 1.25}},
    )
    assert changed.status_code == 200, changed.text
    after = changed.json()
    assert after["id"] == run_id and after["step"] == before["step"]
    checkpoint = after["checkpoints"][-1]
    assert checkpoint["optimizer"] == before["checkpoints"][-1]["optimizer"]
    # Compare the edit against a checkpoint from the same current batch boundary.
    again = client.post(
        f"/api/runs/{run_id}/parameters", json={"biases": {"n1": 1.5}}
    ).json()
    assert again["checkpoints"][-1]["optimizer"] == checkpoint["optimizer"]
    assert checkpoint["optimizer"]["weights"]["step"] == before["step"]
    assert (
        next(e["weight"] for e in after["graph"]["edges"] if e["id"] == "x-n1") == -2.5
    )
    assert next(n["bias"] for n in after["graph"]["nodes"] if n["id"] == "n1") == 1.25
    resumed = action(client, run_id, "step", lambda r: r["step"] == before["step"] + 1)
    assert resumed["details"]["before"] == again["graph"]
    action(client, run_id, "stop", lambda r: r["status"] == "stopped")


def test_paused_edits_refuse_invalid_parameters_atomically(client):
    # training.parameters.valid: unknown IDs and float32 overflow are refused.
    run_id = client.post(
        "/api/runs",
        json={
            "graph": example("single"),
            "dataset": samples(),
            "settings": {"device": "cpu"},
        },
    ).json()["id"]
    before = status(client, run_id)["graph"]
    for patch in [
        {"weights": {"missing": 3}},
        {"biases": {"x": 2}},
        {"weights": {"x-n1": 1e100}},
        {"weights": {"x-n1": 2}, "biases": {"missing": 1}},
    ]:
        response = client.post(f"/api/runs/{run_id}/parameters", json=patch)
        assert response.status_code == 422, response.text
        assert status(client, run_id)["graph"] == before
    action(client, run_id, "stop", lambda r: r["status"] == "stopped")


def test_paced_training_pauses_and_rejects_running_edits(client):
    # training.update: pause interrupts the between-batch delay.
    run_id = client.post(
        "/api/runs",
        json={
            "graph": example("single"),
            "dataset": samples(),
            "settings": {"device": "cpu", "epochs": 100, "batch": 4},
        },
    ).json()["id"]
    response = client.post(
        f"/api/runs/{run_id}/control", json={"action": "run", "delay_ms": 2000}
    )
    assert response.status_code == 202
    timeout = monotonic() + 5
    while status(client, run_id)["step"] < 1 and monotonic() < timeout:
        sleep(0.01)
    assert (
        client.post(
            f"/api/runs/{run_id}/parameters", json={"weights": {"x-n1": 2}}
        ).status_code
        == 422
    )
    start = monotonic()
    paused = action(client, run_id, "pause", lambda r: r["status"] == "paused")
    assert monotonic() - start < 1
    count = paused["step"]
    sleep(0.05)
    assert status(client, run_id)["step"] == count
    assert (
        client.post(
            f"/api/runs/{run_id}/control", json={"action": "speed", "delay_ms": 0}
        ).status_code
        == 202
    )
    action(client, run_id, "stop", lambda r: r["status"] == "stopped")
