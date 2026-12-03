from __future__ import annotations

from typing import Literal

import numpy as np
from pydantic import Field

from .graph import Contract, GraphError


class Sample(Contract):
    x: list[float] = Field(min_length=1, max_length=256)
    y: list[float] = Field(min_length=1, max_length=256)
    weight: float = Field(default=1, gt=0)


class Category(Contract):
    name: str = Field(max_length=80)
    color: str = Field(pattern=r"^#[a-fA-F0-9]{6}$")


class Dataset(Contract):
    task: Literal["classification", "regression"] | None = None
    categories: list[Category] = Field(default_factory=list, max_length=32)
    featureNames: list[str] = Field(default_factory=list, max_length=256)
    samples: list[Sample] = Field(min_length=3, max_length=20000)
    seed: int = Field(default=7, ge=0, le=2**32 - 1)
    validation: float = Field(default=0.2, gt=0, lt=1)
    test: float = Field(default=0.2, gt=0, lt=1)
    normalize: bool = False


class Prepared:
    def __init__(self, data: Dataset):
        if data.validation + data.test >= 1:
            raise GraphError("Validation and test fractions must sum to less than 1.")
        if (
            len({len(row.x) for row in data.samples}) != 1
            or len({len(row.y) for row in data.samples}) != 1
        ):
            raise GraphError("Every sample needs the same feature and target counts.")
        x = np.asarray([row.x for row in data.samples], dtype=np.float64)
        self.y = np.asarray([row.y for row in data.samples], dtype=np.float64)
        self.weights = np.asarray(
            [row.weight for row in data.samples], dtype=np.float64
        )
        ids = np.random.default_rng(data.seed).permutation(len(x))
        nval = max(1, int(len(x) * data.validation))
        ntest = max(1, int(len(x) * data.test))
        if nval + ntest >= len(x):
            raise GraphError("The split leaves no training samples.")
        self.validation, self.test, self.train = (
            ids[:nval],
            ids[nval : nval + ntest],
            ids[nval + ntest :],
        )
        train = x[self.train]
        self.mean = train.mean(0) if data.normalize else np.zeros(x.shape[1])
        scale = train.std(0) if data.normalize else np.ones(x.shape[1])
        self.scale = np.where(scale == 0, 1, scale)
        self.x = (x - self.mean) / self.scale
        if not all(
            np.isfinite(array).all() and np.max(np.abs(array)) <= 1e30
            for array in (self.x, self.y, self.weights)
        ):
            raise GraphError("Sample magnitudes exceed the supported range.")

    def summary(self) -> dict:
        return {
            "mean": self.mean.tolist(),
            "scale": self.scale.tolist(),
            "train": self.train.tolist(),
            "validation": self.validation.tolist(),
            "test": self.test.tolist(),
        }
