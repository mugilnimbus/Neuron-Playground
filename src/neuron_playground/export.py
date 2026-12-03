from typing import Literal

from .graph import Graph, Layout


def model_code(graph: Graph, target: Literal["numpy", "torch"]) -> str:
    layout = Layout(graph)
    tensor = target == "torch"
    name = "torch" if tensor else "np"
    lines = ["import torch" if tensor else "import numpy as np", ""]
    if tensor:
        lines.extend(["from torch.nn import functional as F", ""])
    lines.extend(
        ["def predict(x):", "    # x is a batch with one column per input feature."]
    )
    variables = {node.id: f"v{i}" for i, node in enumerate(layout.order)}
    start = 0
    for node in layout.inputs:
        end = start + node.size
        lines.append(f"    {variables[node.id]} = x[:, {start}:{end}]")
        start = end
    act = {
        "linear": "{z}",
        "zero": "{z} * 0",
        "relu": "F.relu({z})" if tensor else "np.maximum({z}, 0)",
        "leaky_relu": "F.leaky_relu({z})"
        if tensor
        else "np.maximum({z}, 0) + 0.01 * np.minimum({z}, 0)",
        "sigmoid": "torch.sigmoid({z})" if tensor else "np.exp(-np.logaddexp(0, -{z}))",
        "tanh": name + ".tanh({z})",
        "elu": "F.elu({z})"
        if tensor
        else "np.maximum({z}, 0) + np.expm1(np.minimum({z}, 0))",
        "softplus": "F.softplus({z})"
        if tensor
        else "np.where({z} > 20, {z}, np.logaddexp(0, {z}))",
        "gelu": 'F.gelu({z}, approximate="tanh")'
        if tensor
        else "0.5 * {z} * (1 + np.tanh(0.7978845608028654 * ({z} + 0.044715 * {z}**3)))",
        "softmax": "F.softmax({z}, dim=-1)"
        if tensor
        else "np.exp({z} - {z}.max(1, keepdims=True)) / np.exp({z} - {z}.max(1, keepdims=True)).sum(1, keepdims=True)",
    }
    for node in layout.order:
        if node.kind == "input":
            continue
        current = variables[node.id]
        incoming = layout.incoming[node.id]
        args = [variables[edge.source] for edge in incoming]
        match node.kind:
            case "constant":
                shape = "(x.shape[0], 1)"
                expr = (
                    f"x.new_full({shape}, {node.value!r})"
                    if tensor
                    else f"np.full({shape}, {node.value!r}, dtype=x.dtype)"
                )
            case "concat":
                expr = f"{name}.{'cat' if tensor else 'concatenate'}([{', '.join(args)}], -1)"
            case "select":
                expr = f"{args[0]}[:, {node.index}:{node.index + 1}]"
            case "neuron":
                terms = [
                    f"{arg} * {edge.weight!r}"
                    for arg, edge in zip(args, incoming, strict=True)
                ]
                expr = f"{' + '.join(terms)} + {node.bias!r}"
            case "add":
                expr = " + ".join(args)
            case "multiply":
                expr = " * ".join(args)
            case _:
                expr = args[0]
        lines.append(f"    {current} = {expr}")
        if node.kind in ("neuron", "activation") and node.activation != "linear":
            lines.append(f"    {current} = {act[node.activation].format(z=current)}")
    outputs = ", ".join(variables[node.id] for node in layout.outputs)
    lines.append(
        f"    return {name}.{'cat' if tensor else 'concatenate'}([{outputs}], -1)"
    )
    return "\n".join(lines) + "\n"
