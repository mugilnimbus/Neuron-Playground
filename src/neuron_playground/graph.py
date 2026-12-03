from __future__ import annotations

from collections.abc import Sequence
from typing import Literal

import torch
from pydantic import BaseModel, ConfigDict, Field
from torch import Tensor, nn
from torch.nn import functional as F

Activation = Literal[
    "linear",
    "zero",
    "relu",
    "leaky_relu",
    "sigmoid",
    "tanh",
    "elu",
    "softplus",
    "gelu",
    "softmax",
]
Kind = Literal[
    "input",
    "neuron",
    "activation",
    "add",
    "multiply",
    "constant",
    "concat",
    "select",
    "output",
]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Layer(Contract):
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    name: str = Field(max_length=80)
    kind: Literal["input", "hidden", "output"]


class Node(Contract):
    layer: str | None = None
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    kind: Kind
    name: str = Field(max_length=80)
    x: float
    y: float
    bias: float
    activation: Activation
    value: float
    size: int = Field(ge=1, le=32)
    index: int = Field(ge=0, le=255)


class Edge(Contract):
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,164}$")
    source: str
    target: str
    weight: float


class Graph(Contract):
    version: Literal[1]
    layers: list[Layer] = Field(default_factory=list, max_length=256)
    nodes: list[Node] = Field(max_length=256)
    edges: list[Edge] = Field(max_length=1024)


class GraphError(ValueError):
    pass


class Layout:
    def __init__(self, graph: Graph):
        self.graph = graph
        layer_ids = {layer.id for layer in graph.layers}
        if len(layer_ids) != len(graph.layers) or any(
            node.layer is not None and node.layer not in layer_ids
            for node in graph.nodes
        ):
            raise GraphError("Invalid layer membership.")
        by_id = {node.id: node for node in graph.nodes}
        if len(by_id) != len(graph.nodes) or len(
            {edge.id for edge in graph.edges}
        ) != len(graph.edges):
            raise GraphError("Graph IDs must be unique.")
        self.inputs = [node for node in graph.nodes if node.kind == "input"]
        self.outputs = [node for node in graph.nodes if node.kind == "output"]
        if not self.inputs or not self.outputs:
            raise GraphError("Add an input and an output.")
        self.incoming: dict[str, list[Edge]] = {key: [] for key in by_id}
        pairs: set[tuple[str, str]] = set()
        for edge in graph.edges:
            source, target = by_id.get(edge.source), by_id.get(edge.target)
            pair = (edge.source, edge.target)
            if (
                source is None
                or target is None
                or source.kind == "output"
                or target.kind in ("input", "constant")
                or pair in pairs
                or (target.kind != "neuron" and edge.weight != 1)
            ):
                raise GraphError("Invalid connection.")
            self.incoming[target.id].append(edge)
            pairs.add(pair)
        self.order: list[Node] = []
        self.sizes: dict[str, int] = {}
        active: set[str] = set()

        def visit(node: Node):
            if node.id in active:
                raise GraphError("Remove a connection to break the cycle.")
            if node.id in self.sizes:
                return
            active.add(node.id)
            edges = self.incoming[node.id]
            for edge in edges:
                visit(by_id[edge.source])
            widths = [self.sizes[edge.source] for edge in edges]
            if node.kind in ("activation", "select", "output") and len(widths) != 1:
                raise GraphError(f"{node.name} needs exactly one input.")
            if node.kind in ("neuron", "concat", "add", "multiply") and not widths:
                raise GraphError(f"{node.name} needs an input.")
            if node.kind in ("neuron", "add", "multiply") and len(set(widths)) != 1:
                raise GraphError(f"{node.name} needs inputs with equal widths.")
            if node.kind == "select" and node.index >= widths[0]:
                raise GraphError(f"{node.name} selects a feature outside its input.")
            match node.kind:
                case "input":
                    size = node.size
                case "constant" | "select":
                    size = 1
                case "concat":
                    size = sum(widths)
                case _:
                    size = widths[0]
            if size > 256:
                raise GraphError(f"{node.name} exceeds the vector width limit of 256.")
            if (
                node.kind in ("neuron", "activation")
                and node.activation == "softmax"
                and size < 2
            ):
                raise GraphError("Softmax needs a vector.")
            self.sizes[node.id] = size
            self.order.append(node)
            active.remove(node.id)

        for node in graph.nodes:
            visit(node)
        self.features = sum(node.size for node in self.inputs)
        if self.features > 256:
            raise GraphError("Use at most 256 input features.")
        self.output_width = sum(self.sizes[node.id] for node in self.outputs)


def activation(z: Tensor, kind: Activation) -> Tensor:
    operations = {
        "linear": lambda: z,
        "zero": lambda: z * 0,
        "relu": lambda: F.relu(z),
        "leaky_relu": lambda: F.leaky_relu(z),
        "sigmoid": lambda: torch.sigmoid(z),
        "tanh": lambda: torch.tanh(z),
        "elu": lambda: F.elu(z),
        "softplus": lambda: F.softplus(z),
        "gelu": lambda: F.gelu(z, approximate="tanh"),
        "softmax": lambda: F.softmax(z, dim=-1),
    }
    return operations[kind]()


class Network(nn.Module):
    def __init__(self, graph: Graph, device: str = "cpu"):
        super().__init__()
        self.layout = Layout(graph)
        self.device_name = device
        neurons = [node for node in self.layout.order if node.kind == "neuron"]
        self.bias_index = {node.id: i for i, node in enumerate(neurons)}
        weighted = [edge for node in neurons for edge in self.layout.incoming[node.id]]
        self.weight_index = {edge.id: i for i, edge in enumerate(weighted)}
        self.biases = nn.Parameter(
            torch.tensor(
                [node.bias for node in neurons], dtype=torch.float32, device=device
            )
        )
        self.weights = nn.Parameter(
            torch.tensor(
                [edge.weight for edge in weighted], dtype=torch.float32, device=device
            )
        )
        self.trace: dict[str, tuple[Tensor, Tensor, list[Tensor]]] = {}

    def forward(self, features: Tensor, inspect: bool = False) -> Tensor:
        if features.ndim != 2 or features.shape[1] != self.layout.features:
            raise GraphError(f"The graph needs {self.layout.features} input features.")
        trace: dict[str, tuple[Tensor, Tensor, list[Tensor]]] = {}
        cursor = 0
        for node in self.layout.inputs:
            a = features[:, cursor : cursor + node.size]
            cursor += node.size
            trace[node.id] = (a, a, [])
        for node in self.layout.order:
            if node.kind == "input":
                continue
            edges = self.layout.incoming[node.id]
            values = [trace[edge.source][1] for edge in edges]
            terms: list[Tensor] = []
            match node.kind:
                case "constant":
                    z = features.new_full((features.shape[0], 1), node.value)
                case "concat":
                    z = torch.cat(values, dim=-1)
                case "select":
                    z = values[0][:, node.index : node.index + 1]
                case "neuron":
                    for edge, value in zip(edges, values, strict=True):
                        terms.append(value * self.weights[self.weight_index[edge.id]])
                    z = (
                        torch.stack(terms).sum(0)
                        + self.biases[self.bias_index[node.id]]
                    )
                case "add":
                    z = torch.stack(values).sum(0)
                case "multiply":
                    z = torch.stack(values).prod(0)
                case _:
                    z = values[0]
            a = (
                activation(z, node.activation)
                if node.kind in ("neuron", "activation")
                else z
            )
            trace[node.id] = (z, a, terms)
            if inspect:
                for tensor in (z, a):
                    if tensor.requires_grad:
                        tensor.retain_grad()
        if inspect:
            for node in self.layout.inputs:
                a = trace[node.id][1]
                if a.requires_grad:
                    a.retain_grad()
        self.trace = trace
        return torch.cat([trace[node.id][1] for node in self.layout.outputs], dim=-1)

    def graph(self) -> Graph:
        graph = self.layout.graph.model_copy(deep=True)
        weights = self.weights.detach().cpu().tolist()
        biases = self.biases.detach().cpu().tolist()
        for edge in graph.edges:
            if edge.id in self.weight_index:
                edge.weight = weights[self.weight_index[edge.id]]
        for node in graph.nodes:
            if node.id in self.bias_index:
                node.bias = biases[self.bias_index[node.id]]
        return graph

    def inspect(self) -> dict:
        return {
            key: {
                "z": z[:1].detach().cpu().tolist(),
                "a": a[:1].detach().cpu().tolist(),
                "terms": [term[:1].detach().cpu().tolist() for term in terms],
                "dz": z.grad[:1].detach().cpu().tolist()
                if z.grad is not None
                else None,
                "da": a.grad[:1].detach().cpu().tolist()
                if a.grad is not None
                else None,
            }
            for key, (z, a, terms) in self.trace.items()
        }

    def parameter_gradients(self) -> dict[str, dict[str, float]]:
        weights = self.weights.grad
        biases = self.biases.grad
        return {
            "weights": dict(
                zip(self.weight_index, weights.detach().cpu().tolist(), strict=True)
            )
            if weights is not None
            else {},
            "biases": dict(
                zip(self.bias_index, biases.detach().cpu().tolist(), strict=True)
            )
            if biases is not None
            else {},
        }


def sample_tensor(rows: Sequence[Sequence[float]], device: str) -> Tensor:
    return torch.tensor(rows, device=device, dtype=torch.float32)
