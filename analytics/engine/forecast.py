"""Phase 4: forecast with a human-approved engine variant, and monitor it against newer data.

The approved variant is fitted on every labelled period of the assessed upload and forecasts the
contract horizon beyond the latest observed period. Intervals add empirical quantiles of the variant's
own outer-fold errors (Williams & Goodman 1971). Monitoring is descriptive: outcome scoring, revisions
to overlapping periods, and Population Stability Index drift (thresholds not validated; never acted on).
"""
from __future__ import annotations

import dataclasses
from typing import Any, Mapping, Sequence

import numpy as np
import pandas as pd

from .assess import _r
from .candidates import Candidate, predict
from .contract import DatasetContract, canonical_sha256, dataset_sha256
from .features import Fold, build_design, target_dates
from .scoring import empirical_interval


def resolve_variant(variant_id: str, automl: Mapping[str, Any], evidence: Mapping[str, Any],
                    candidates: Sequence[Candidate]) -> tuple[Candidate, list[float], list[float], str]:
    """Return (candidate with approved parameters, outer predictions, matching actuals, evidence source)."""
    by_id = {c.model_id: c for c in candidates}
    if automl.get("status", "complete") == "complete" and automl.get("variants"):
        for variant in automl["variants"]:
            if variant["variantId"] == variant_id and variant["status"] == "complete":
                candidate = by_id[variant["modelId"]]
                if variant["tuned"]:
                    family = next(f for f in automl["families"] if f["modelId"] == variant["modelId"])
                    candidate = dataclasses.replace(candidate, parameters=family["blocks"][-1]["chosenParameters"])
                return candidate, variant["predictions"], automl["nestedPlan"]["actuals"], "automl_outer_folds"
    for entry in evidence["candidates"]:
        if entry["modelId"] == variant_id and entry["status"] == "complete":
            return by_id[variant_id], entry["predictions"], evidence["foldPlan"]["actuals"], "engine_rolling_folds"
    raise ValueError("The approved variant is not a complete candidate of this engine assessment.")


# Interval methods a decision policy may name. Only implemented methods can be selected (fail-closed).
INTERVAL_METHODS = {"empirical_outer_fold_errors": empirical_interval}


def make_forecast(frame: pd.DataFrame, contract: DatasetContract, candidate: Candidate,
                  outer_predictions: Sequence[float], outer_actuals: Sequence[float],
                  interval_method: str = "empirical_outer_fold_errors") -> dict[str, Any]:
    if interval_method not in INTERVAL_METHODS:
        raise ValueError(f"Unsupported interval method: {interval_method}.")
    interval = INTERVAL_METHODS[interval_method]
    X, label = build_design(frame, contract)
    n, h = len(frame), contract.horizon
    first_valid = contract.max_lookback
    if n - 1 - h - first_valid + 1 < int(contract.document["folds"]["minimum_training_periods"]):
        raise ValueError("Too few labelled periods to fit the approved variant.")
    fold = Fold(origin=n - 1, target_index=n - 1 + h, train_rows=(first_valid, n - 1 - h))
    raw = predict(candidate, frame, X, label, fold, contract)
    point = max(0.0, float(raw))
    errors = np.asarray(outer_actuals, dtype=float) - np.asarray(outer_predictions, dtype=float)
    alphas = list(contract.document["intervals"]["alphas"])
    target = target_dates(frame.iloc[[n - 1]], contract).iloc[0]
    return {
        "lastObservedPeriod": frame["period_start"].iloc[-1].strftime("%Y-%m-%d"),
        "targetPeriod": pd.Timestamp(target).strftime("%Y-%m-%d"),
        "horizonPeriods": h,
        "trainingRows": n - 1 - h - first_valid + 1,
        "rawPrediction": _r(raw),
        "pointForecast": _r(point),
        "median": _r(max(0.0, point + float(np.quantile(errors, 0.5)))),
        "intervals": [{"alpha": a, "coverage": round(1 - a, 4), "lower": _r(lo), "upper": _r(hi)}
                      for a, (lo, hi) in ((a, interval(point, errors, a)) for a in alphas)],
        "intervalMethod": interval_method,
        "errorSampleSize": int(errors.size),
        "datasetSha256": dataset_sha256(frame),
    }


def _psi(base: np.ndarray, recent: np.ndarray, bins: int) -> float | None:
    if base.size < bins or recent.size == 0:
        return None
    edges = np.unique(np.quantile(base, np.linspace(0, 1, bins + 1)))
    if edges.size < 3:
        return None
    edges[0], edges[-1] = -np.inf, np.inf
    expected = np.histogram(base, edges)[0] / base.size
    actual = np.histogram(recent, edges)[0] / recent.size
    expected, actual = np.clip(expected, 1e-6, None), np.clip(actual, 1e-6, None)
    return float(np.sum((actual - expected) * np.log(actual / expected)))


def monitor_forecast(forecast: Mapping[str, Any], training: pd.DataFrame, newer: pd.DataFrame,
                     contract: DatasetContract, monitoring_policy: Mapping[str, Any]) -> dict[str, Any]:
    target = pd.Timestamp(forecast["targetPeriod"])
    row = newer.loc[newer["period_start"] == target]
    outcome: dict[str, Any] = {"status": "target_not_yet_observed"}
    if not row.empty:
        actual = float(row["target"].iloc[0])
        intervals = forecast["intervals"]
        outcome = {"status": "scored", "actual": _r(actual), "absoluteError": _r(abs(actual - forecast["pointForecast"])),
                   "insideInterval": {str(i["coverage"]): bool(i["lower"] <= actual <= i["upper"]) for i in intervals}}
    merged = training[["period_start", "target"]].merge(newer[["period_start", "target"]], on="period_start", suffixes=("_then", "_now"))
    changed = merged.loc[(merged["target_then"] - merged["target_now"]).abs() > 0]
    revisions = {"overlappingPeriods": int(len(merged)), "revisedPeriods": int(len(changed)),
                 "maxAbsoluteRevision": _r(float((changed["target_then"] - changed["target_now"]).abs().max())) if len(changed) else 0.0,
                 "examples": [{"period": p.strftime("%Y-%m-%d"), "then": _r(a), "now": _r(b)}
                              for p, a, b in changed[["period_start", "target_then", "target_now"]].head(10).itertuples(index=False)]}
    window, bins = int(monitoring_policy["recent_window_periods"]), int(monitoring_policy["psi_bins"])
    recent = newer.tail(window)
    columns = ["target"] + [c["column"] for c in contract.features["covariates"]]
    drift = [{"variable": c, "psi": _r(_psi(training[c].to_numpy(float), recent[c].to_numpy(float), bins))} for c in columns]
    return {"outcome": outcome, "revisions": revisions,
            "drift": {"method": "population_stability_index", "recentWindowPeriods": window, "bins": bins,
                      "interpretation": monitoring_policy["psi_interpretation"], "variables": drift},
            "newerDataset": {"sha256": dataset_sha256(newer), "rows": len(newer),
                             "lastPeriod": newer["period_start"].iloc[-1].strftime("%Y-%m-%d")}}


def sealed(document: dict[str, Any], key: str) -> dict[str, Any]:
    document[key] = canonical_sha256(document, key)
    return document
