"""Engine candidates built from a hashed registry.

Target treatment is declared per candidate (E2): count likelihoods predict a non-negative mean by
construction; squared-error learners are fitted on log1p(y) and back-transformed with expm1.
"""
from __future__ import annotations

import json
import math
import warnings
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Mapping

import numpy as np
import pandas as pd
from jsonschema import Draft202012Validator
from sklearn.compose import TransformedTargetRegressor
from sklearn.ensemble import ExtraTreesRegressor, GradientBoostingRegressor, HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import ElasticNet, PoissonRegressor, Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import SplineTransformer, StandardScaler

from .contract import ROOT, ContractError, DatasetContract, canonical_sha256
from .features import Fold

REGISTRY_SCHEMA_PATH = ROOT / "config" / "engine" / "candidate_registry.schema.json"


class CandidateFailure(RuntimeError):
    """A candidate could not produce a valid forecast for a fold; the reason is recorded."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


@dataclass(frozen=True)
class Candidate:
    model_id: str
    role: str                 # naive_baseline | learned_model | statistical_reference
    estimator: str
    target_treatment: str     # observed_value | count_likelihood | log1p_squared_error | log1p_state_space
    parameters: Mapping[str, Any]


def load_registry(path: Path) -> tuple[Mapping[str, Any], list[Candidate]]:
    document = json.loads(Path(path).read_text(encoding="utf-8"))
    schema = json.loads(REGISTRY_SCHEMA_PATH.read_text(encoding="utf-8"))
    errors = sorted(error.message for error in Draft202012Validator(schema).iter_errors(document))
    if errors:
        raise ContractError("Engine registry schema violation: " + "; ".join(errors))
    if canonical_sha256(document, "registry_sha256") != document["registry_sha256"]:
        raise ContractError("The engine registry hash does not match its content.")
    candidates = [Candidate(c["model_id"], c["role"], c["estimator"], c["target_treatment"], c["parameters"])
                  for c in document["candidates"]]
    if len({c.model_id for c in candidates}) != len(candidates):
        raise ContractError("Engine registry model identifiers must be unique.")
    for candidate in candidates:
        if candidate.estimator not in BUILDERS:
            raise ContractError(f"Unknown engine estimator: {candidate.estimator}.")
        if BUILDERS[candidate.estimator][0] != candidate.target_treatment:
            raise ContractError(f"{candidate.model_id}: target treatment does not match its estimator.")
    return document, candidates


# --- learned estimators -------------------------------------------------------------------------

def _scaled(model: Any) -> Pipeline:
    return Pipeline([("scaler", StandardScaler()), ("model", model)])


def _log1p(model: Any) -> TransformedTargetRegressor:
    return TransformedTargetRegressor(regressor=model, func=np.log1p, inverse_func=np.expm1, check_inverse=False)


def _spline_poisson(p: Mapping[str, Any]) -> Pipeline:
    return Pipeline([
        ("scaler", StandardScaler()),
        ("splines", SplineTransformer(degree=p["spline_degree"], n_knots=p["spline_n_knots"], knots=p["spline_knots"],
                                      extrapolation=p["spline_extrapolation"], include_bias=False)),
        ("model", PoissonRegressor(alpha=p["alpha"], max_iter=p["max_iter"], tol=p["tol"])),
    ])


SKLEARN: dict[str, tuple[str, Callable[[Mapping[str, Any]], Any]]] = {
    "ridge": ("log1p_squared_error", lambda p: _log1p(_scaled(Ridge(**p)))),
    "elastic_net": ("log1p_squared_error", lambda p: _log1p(_scaled(ElasticNet(**p)))),
    "random_forest": ("log1p_squared_error", lambda p: _log1p(RandomForestRegressor(**p))),
    "extra_trees": ("log1p_squared_error", lambda p: _log1p(ExtraTreesRegressor(**p))),
    "gradient_boosting": ("log1p_squared_error", lambda p: _log1p(GradientBoostingRegressor(**p))),
    "poisson_glm": ("count_likelihood", lambda p: _scaled(PoissonRegressor(**p))),
    "poisson_spline_additive": ("count_likelihood", _spline_poisson),
    "hist_gradient_boosting_poisson": ("count_likelihood", lambda p: HistGradientBoostingRegressor(loss="poisson", **p)),
}


def _fit_predict_sklearn(candidate: Candidate, X_train: pd.DataFrame, y_train: np.ndarray, x_test: pd.DataFrame) -> float:
    model = SKLEARN[candidate.estimator][1](candidate.parameters)
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter("always")
        model.fit(X_train, y_train)
        value = float(model.predict(x_test)[0])
    if any("converge" in str(w.message).lower() for w in caught):
        raise CandidateFailure("optimizer_not_converged")
    return value


def _negative_binomial(candidate: Candidate, X_train: pd.DataFrame, y_train: np.ndarray, x_test: pd.DataFrame) -> float:
    """NB2 with standardized features, Poisson warm start, bounded dispersion, declared optimizer fallbacks (E3)."""
    import statsmodels.api as sm
    from statsmodels.discrete.discrete_model import NegativeBinomial, Poisson

    p = candidate.parameters
    scaler = StandardScaler().fit(X_train)
    exog = sm.add_constant(scaler.transform(X_train), has_constant="add")
    test = sm.add_constant(scaler.transform(x_test), has_constant="add")
    if np.linalg.matrix_rank(exog) < exog.shape[1]:
        raise CandidateFailure("design_rank_deficient")
    start = np.zeros(exog.shape[1])
    start[0] = math.log(max(float(np.mean(y_train)), 1e-6))
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        try:
            poisson = Poisson(y_train, exog).fit(start_params=start, method="newton", maxiter=p["max_iter"], disp=False)
            if poisson.mle_retvals.get("converged") and np.all(np.isfinite(poisson.params)):
                start = np.asarray(poisson.params)
        except Exception:  # noqa: BLE001 - warm start is optional; NB fit decides
            pass
        start = np.append(start, p["initial_alpha"])
        lower, upper = p["alpha_bounds"]
        for method in p["optimizers"]:
            try:
                result = NegativeBinomial(y_train, exog, loglike_method="nb2").fit(
                    start_params=start, method=method, maxiter=p["max_iter"], disp=False)
            except Exception:  # noqa: BLE001 - try the next declared optimizer
                continue
            params = np.asarray(result.params)
            if not (result.mle_retvals.get("converged") and np.all(np.isfinite(params))):
                continue
            if not lower <= params[-1] <= upper:
                continue
            value = float(np.exp(np.clip(test @ params[:-1], -50, 50))[0])
            if not math.isfinite(value):
                raise CandidateFailure("nonfinite_prediction")
            return value
    raise CandidateFailure("negative_binomial_not_converged_within_declared_optimizers")


def _sarimax(candidate: Candidate, frame: pd.DataFrame, fold: Fold, contract: DatasetContract) -> float:
    """Dynamic harmonic regression: ARMA errors on log1p(y) with Fourier seasonality (Hyndman & Athanasopoulos, Forecasting: Principles and Practice, 2nd ed., §9.5)."""
    from statsmodels.tsa.statespace.sarimax import SARIMAX

    p = candidate.parameters
    k = int(p["fourier_order"])
    dates = frame["period_start"]
    if contract.frequency == "weekly":
        future = [dates.iloc[fold.origin] + pd.DateOffset(days=7 * step) for step in range(1, contract.horizon + 1)]
    else:
        future = [dates.iloc[fold.origin] + pd.DateOffset(months=step) for step in range(1, contract.horizon + 1)]

    def fourier(values: pd.Series) -> np.ndarray:
        fraction = (pd.DatetimeIndex(values).dayofyear.to_numpy() - 1) / 365.25
        return np.column_stack([f(2 * np.pi * j * fraction) for j in range(1, k + 1) for f in (np.sin, np.cos)])

    history = np.log1p(frame["target"].iloc[: fold.origin + 1].to_numpy())
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        for method in p["optimizers"]:
            try:
                model = SARIMAX(history, exog=fourier(dates.iloc[: fold.origin + 1]), order=tuple(p["order"]),
                                trend=p["trend"], enforce_stationarity=True, enforce_invertibility=True)
                result = model.fit(disp=False, method=method, maxiter=p["max_iter"])
            except Exception:  # noqa: BLE001 - try the next declared optimizer
                continue
            if not result.mle_retvals.get("converged", False):
                continue
            forecast = result.forecast(steps=contract.horizon, exog=fourier(pd.Series(future)))
            value = float(np.expm1(forecast[-1]))
            if math.isfinite(value):
                return value
    raise CandidateFailure("sarimax_not_converged_within_declared_optimizers")


# --- baselines ---------------------------------------------------------------------------------

def _baseline(candidate: Candidate, frame: pd.DataFrame, fold: Fold, contract: DatasetContract) -> float:
    y = frame["target"].to_numpy()
    if candidate.estimator == "previous_period_naive":
        return float(y[fold.origin])
    if candidate.estimator == "moving_average":
        window = int(contract.document["baselines"]["moving_average_window"])
        return float(np.mean(y[fold.origin - window + 1: fold.origin + 1]))
    index = fold.target_index - contract.season_length
    if index < 0 or index > fold.origin:
        raise CandidateFailure("seasonal_reference_unavailable")
    return float(y[index])


BUILDERS: dict[str, tuple[str, str]] = {
    **{name: (treatment, "sklearn") for name, (treatment, _) in SKLEARN.items()},
    "negative_binomial_nb2": ("count_likelihood", "nb"),
    "sarimax_harmonic": ("log1p_state_space", "sarimax"),
    "previous_period_naive": ("observed_value", "baseline"),
    "moving_average": ("observed_value", "baseline"),
    "seasonal_naive": ("observed_value", "baseline"),
}


def predict(candidate: Candidate, frame: pd.DataFrame, X: pd.DataFrame, label: pd.Series,
            fold: Fold, contract: DatasetContract) -> float:
    """Raw (unclipped) forecast of the target at fold.target_index, using only data observed by fold.origin."""
    kind = BUILDERS[candidate.estimator][1]
    if kind == "baseline":
        return _baseline(candidate, frame, fold, contract)
    if kind == "sarimax":
        return _sarimax(candidate, frame, fold, contract)
    first, last = fold.train_rows
    X_train = X.iloc[first: last + 1]
    y_train = label.iloc[first: last + 1].to_numpy(dtype=float)
    if np.isnan(y_train).any() or X_train.isna().any().any():
        raise CandidateFailure("training_window_incomplete")
    x_test = X.iloc[[fold.origin]]
    if kind == "nb":
        return _negative_binomial(candidate, X_train, y_train, x_test)
    return _fit_predict_sklearn(candidate, X_train, y_train, x_test)


def fitted_predictor(candidate: Candidate, X_train: pd.DataFrame, y_train: np.ndarray):
    """Fit a feature-based candidate once; return (predict_fn, model) or None for baselines/SARIMAX.

    Used for interpretability evidence (permutation importance, rate ratios); never for adoption.
    """
    kind = BUILDERS[candidate.estimator][1]
    if kind == "sklearn":
        model = SKLEARN[candidate.estimator][1](candidate.parameters)
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            model.fit(X_train, y_train)
        return (lambda X: np.asarray(model.predict(X), dtype=float)), model
    if kind == "nb":
        import statsmodels.api as sm
        from statsmodels.discrete.discrete_model import NegativeBinomial

        p = candidate.parameters
        scaler = StandardScaler().fit(X_train)
        exog = sm.add_constant(scaler.transform(X_train), has_constant="add")
        start = np.zeros(exog.shape[1])
        start[0] = math.log(max(float(np.mean(y_train)), 1e-6))
        start = np.append(start, p["initial_alpha"])
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            for method in p["optimizers"]:
                try:
                    result = NegativeBinomial(y_train, exog, loglike_method="nb2").fit(
                        start_params=start, method=method, maxiter=p["max_iter"], disp=False)
                except Exception:  # noqa: BLE001
                    continue
                params = np.asarray(result.params)
                if result.mle_retvals.get("converged") and np.all(np.isfinite(params)):
                    def predict_fn(X: pd.DataFrame, _p=params, _s=scaler) -> np.ndarray:
                        design = sm.add_constant(_s.transform(X), has_constant="add")
                        return np.exp(np.clip(design @ _p[:-1], -50, 50))
                    return predict_fn, {"scaler": scaler, "params": params}
        return None
    return None
