"""Evaluate bounded arithmetic expressions over synthetic input columns."""

import ast
import operator
from collections.abc import Callable

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .graph import GraphError

BINARY: dict[type[ast.operator], Callable] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: np.divide,
    ast.Pow: np.power,
}
FUNCTIONS: dict[str, Callable] = {
    "sin": np.sin,
    "cos": np.cos,
    "tan": np.tan,
    "exp": np.exp,
    "sqrt": np.sqrt,
    "log": np.log,
    "abs": np.abs,
    "tanh": np.tanh,
}


def values(expression: str, rows: ArrayLike) -> NDArray:
    samples = np.asarray(rows, dtype=np.float64)
    try:
        tree = ast.parse(expression, mode="eval")
    except (SyntaxError, ValueError) as exc:
        raise GraphError(
            "Enter an arithmetic expression such as sin(x) + x**2."
        ) from exc
    if sum(1 for _ in ast.walk(tree)) > 80:
        raise GraphError("Reduce the number of operations in the expression.")
    columns: dict[str, float | NDArray] = {"x": samples[:, 0], "pi": np.pi, "e": np.e}
    columns.update({f"x{i + 1}": col for i, col in enumerate(samples.T)})

    def evaluate(expr: ast.AST):
        if (
            isinstance(expr, ast.Constant)
            and isinstance(expr.value, (int, float))
            and not isinstance(expr.value, bool)
        ):
            if abs(expr.value) > 1e6:
                raise GraphError(
                    "Use numerical constants with magnitude at most 1,000,000."
                )
            return float(expr.value)
        if isinstance(expr, ast.Name) and expr.id in columns:
            return columns[expr.id]
        if isinstance(expr, ast.UnaryOp) and isinstance(expr.op, (ast.UAdd, ast.USub)):
            value = evaluate(expr.operand)
            return -value if isinstance(expr.op, ast.USub) else value
        if isinstance(expr, ast.BinOp) and type(expr.op) in BINARY:
            return BINARY[type(expr.op)](evaluate(expr.left), evaluate(expr.right))
        if (
            isinstance(expr, ast.Call)
            and isinstance(expr.func, ast.Name)
            and expr.func.id in FUNCTIONS
            and len(expr.args) == 1
            and not expr.keywords
        ):
            return FUNCTIONS[expr.func.id](evaluate(expr.args[0]))
        raise GraphError("Use feature names, arithmetic, and the listed functions.")

    try:
        with np.errstate(all="raise"):
            result = np.broadcast_to(evaluate(tree.body), (len(samples),))
    except (FloatingPointError, ZeroDivisionError, OverflowError) as exc:
        raise GraphError(
            "The expression has a non-finite value in this range."
        ) from exc
    if not np.isfinite(result).all() or np.abs(result).max() > 1e30:
        raise GraphError("The expression produces values outside the supported range.")
    return result
