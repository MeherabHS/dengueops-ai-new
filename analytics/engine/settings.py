"""Resolved engine settings, read from the versioned contract, registry and search policy.

The engine never chooses a metric, test, loss, multiplicity correction, minimum fold count or coverage
level itself: it reads them here from the governed documents. Each setting may name only a method that
is implemented below; an unknown name fails closed (the schemas also restrict the allowed values).

Documents written before these fields existed (contract schema 1.0, registry schema 1.0, search schema
1.0) keep their frozen semantics, recorded in FROZEN_V1 so old evidence reproduces byte for byte.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Mapping, Sequence

import numpy as np

from .contract import ContractError, DatasetContract
from .scoring import bonferroni_adjust, diebold_mariano, holm_adjust

# Metric name -> evidence key. Ranking and selection may use only these.
METRIC_KEYS: dict[str, str] = {
    "mean_absolute_error": "meanAbsoluteError",
    "root_mean_squared_error": "rootMeanSquaredError",
}
LOSSES: dict[str, Callable[[np.ndarray], np.ndarray]] = {
    "absolute_error": lambda errors: np.abs(errors),
    "squared_error": lambda errors: np.square(errors),
}
ADJUSTMENTS: dict[str, Callable[[Sequence[float | None]], list[float | None]]] = {
    "holm": holm_adjust,
    "bonferroni": bonferroni_adjust,
}
TESTS: dict[str, Callable[..., dict[str, Any]]] = {
    "diebold_mariano_hln": diebold_mariano,
}

# Frozen behaviour of schema-1.0 documents, which predate the declared fields. Not configurable: changing
# these would silently change what an existing, fingerprinted version means.
FROZEN_V1 = {
    "ranking_tiebreak": "root_mean_squared_error",   # e1 ranks by primary_metric, then RMSE
    "minimum_folds": 10,                              # dc-v1 engine minimum
    "coverage_levels": (0.5, 0.9),                    # dc-v1 reported coverage
}


def _require(table: Mapping[str, Any], name: str, what: str) -> Any:
    if name not in table:
        raise ContractError(f"Unsupported {what}: {name}.")
    return table[name]


@dataclass(frozen=True)
class Significance:
    test_name: str
    loss_name: str
    multiplicity_name: str
    level: float
    test: Callable[..., dict[str, Any]]
    loss: Callable[[np.ndarray], np.ndarray]
    adjust: Callable[[Sequence[float | None]], list[float | None]]


@dataclass(frozen=True)
class EngineSettings:
    declared: bool                    # True when every setting was declared by v2 documents
    ranking: tuple[str, ...]          # metric names, most important first
    significance: Significance
    minimum_folds: int
    coverage_levels: tuple[float, ...]

    def rank_key(self, metrics: Mapping[str, Any]) -> tuple[float, ...]:
        return tuple(float(metrics[METRIC_KEYS[name]]) for name in self.ranking)


def ranking_metrics(registry: Mapping[str, Any]) -> tuple[str, ...]:
    if registry.get("registry_schema_version") == "2.0":
        names = tuple(registry["ranking"]["metrics"])
    else:
        names = (str(registry["primary_metric"]), FROZEN_V1["ranking_tiebreak"])
    for name in names:
        _require(METRIC_KEYS, name, "ranking metric")
    return names


def significance(registry: Mapping[str, Any]) -> Significance:
    spec = registry["significance"]
    return Significance(
        test_name=spec["test"], loss_name=spec["loss"], multiplicity_name=spec["multiplicity"], level=float(spec["level"]),
        test=_require(TESTS, spec["test"], "significance test"),
        loss=_require(LOSSES, spec["loss"], "significance loss"),
        adjust=_require(ADJUSTMENTS, spec["multiplicity"], "multiplicity correction"),
    )


def evaluation(contract: DatasetContract) -> tuple[int, tuple[float, ...]]:
    document = contract.document
    if document.get("contract_schema_version") == "2.0":
        return int(document["evaluation"]["minimum_folds"]), tuple(float(v) for v in document["evaluation"]["coverage_levels"])
    return int(FROZEN_V1["minimum_folds"]), tuple(FROZEN_V1["coverage_levels"])


def engine_settings(contract: DatasetContract, registry: Mapping[str, Any]) -> EngineSettings:
    minimum_folds, coverage = evaluation(contract)
    declared = contract.document.get("contract_schema_version") == "2.0" and registry.get("registry_schema_version") == "2.0"
    return EngineSettings(declared, ranking_metrics(registry), significance(registry), minimum_folds, coverage)


def selection_metric(policy: Mapping[str, Any]) -> str:
    name = str(policy["selection_metric"])
    _require(METRIC_KEYS, name, "selection metric")
    return name


def metric_value(name: str, errors: np.ndarray) -> float:
    """Value of a ranking/selection metric for a vector of forecast errors (actual - forecast)."""
    if name == "mean_absolute_error":
        return float(np.mean(np.abs(errors)))
    if name == "root_mean_squared_error":
        return float(np.sqrt(np.mean(np.square(errors))))
    raise ContractError(f"Unsupported metric: {name}.")
