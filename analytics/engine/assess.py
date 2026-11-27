"""Run every registered candidate on the contract's fold plan and return hashed evidence."""
from __future__ import annotations

import platform
from typing import Any, Mapping, Sequence

import numpy as np
import pandas as pd

from .candidates import Candidate, CandidateFailure, predict
from .contract import DatasetContract, canonical_sha256, dataset_sha256
from .features import Fold, build_design, fold_plan
from .scoring import empirical_interval, weighted_interval_score
from .settings import EngineSettings, engine_settings

EVIDENCE_SCHEMA_VERSION = "engine-evidence-1.0"           # settings frozen by v1 documents
EVIDENCE_SCHEMA_VERSION_DECLARED = "engine-evidence-1.1"  # every setting declared by v2 documents


def _r(value: float | None, digits: int = 6) -> float | None:
    return None if value is None else round(float(value), digits)


def _versions() -> dict[str, str]:
    import scipy
    import sklearn
    import statsmodels
    return {"python": platform.python_version(), "numpy": np.__version__, "pandas": pd.__version__,
            "scipy": scipy.__version__, "scikit-learn": sklearn.__version__, "statsmodels": statsmodels.__version__}


def _run_candidate(candidate: Candidate, frame: pd.DataFrame, X: pd.DataFrame, label: pd.Series,
                   folds: Sequence[Fold], contract: DatasetContract) -> dict[str, Any]:
    raw: list[float] = []
    failures: dict[str, int] = {}
    first_failure: int | None = None
    for fold in folds:
        try:
            raw.append(predict(candidate, frame, X, label, fold, contract))
        except CandidateFailure as failure:
            failures[failure.reason] = failures.get(failure.reason, 0) + 1
            first_failure = fold.origin if first_failure is None else first_failure
            raw.append(float("nan"))
    return {"raw": raw, "failures": failures, "firstFailedOrigin": first_failure}


def _intervals_and_scores(points: np.ndarray, actuals: np.ndarray, folds: Sequence[Fold],
                          alphas: Sequence[float], minimum: int,
                          coverage_levels: Sequence[float] = (0.5, 0.9), by_level: bool = False) -> dict[str, Any]:
    """Interval score and empirical coverage. coverage50/coverage90 are always reported (null when that level
    is not declared) so readers stay stable; declared settings also report every level in coverageByLevel."""
    errors = actuals - points
    wis: list[float] = []
    covered: dict[float, list[bool]] = {float(level): [] for level in coverage_levels}
    for i, fold in enumerate(folds):
        prior = [errors[j] for j in range(i) if folds[j].target_index <= fold.origin]
        if len(prior) < minimum:
            continue
        median = max(0.0, points[i] + float(np.quantile(prior, 0.5)))
        bounds = [(alpha, *empirical_interval(points[i], prior, alpha)) for alpha in alphas]
        wis.append(weighted_interval_score(median, bounds, actuals[i]))
        for alpha, lower, upper in bounds:
            inside = lower <= actuals[i] <= upper
            for level, hits in covered.items():
                if abs(alpha - (1.0 - level)) < 1e-12:
                    hits.append(inside)

    def share(level: float) -> float | None:
        hits = covered.get(level)
        return _r(np.mean(hits)) if hits else None

    result = {
        "intervalFoldCount": len(wis),
        "weightedIntervalScore": _r(np.mean(wis)) if wis else None,
        "coverage50": share(0.5),
        "coverage90": share(0.9),
    }
    if by_level:
        result["coverageByLevel"] = {f"{level:g}": share(level) for level in covered}
    return result


def assess(frame: pd.DataFrame, contract: DatasetContract, registry: Mapping[str, Any],
           candidates: Sequence[Candidate]) -> dict[str, Any]:
    settings: EngineSettings = engine_settings(contract, registry)
    X, label = build_design(frame, contract)
    folds = fold_plan(frame, contract)
    if len(folds) < settings.minimum_folds:
        raise ValueError(f"The dataset yields fewer than {settings.minimum_folds} rolling-origin folds under this contract.")
    actuals = np.array([frame["target"].iloc[f.target_index] for f in folds], dtype=float)
    alphas = list(contract.document["intervals"]["alphas"])
    minimum_prior = int(contract.document["intervals"]["minimum_prior_errors"])

    results: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        run = _run_candidate(candidate, frame, X, label, folds, contract)
        raw = np.array(run["raw"], dtype=float)
        entry: dict[str, Any] = {"modelId": candidate.model_id, "role": candidate.role,
                                 "estimator": candidate.estimator, "targetTreatment": candidate.target_treatment,
                                 "parametersSha256": canonical_sha256(dict(candidate.parameters))}
        if run["failures"]:
            entry.update({"status": "failed", "failedFoldCount": int(sum(run["failures"].values())),
                          "failureReasons": dict(sorted(run["failures"].items())),
                          "firstFailedOrigin": run["firstFailedOrigin"], "metrics": None})
            results[candidate.model_id] = entry
            continue
        published = np.maximum(raw, 0.0)
        absolute = np.abs(actuals - published)
        loss = settings.significance.loss(actuals - published)
        entry.update({
            "status": "complete", "failedFoldCount": 0, "failureReasons": {},
            "negativeRawPredictionCount": int((raw < 0).sum()),
            "metrics": {"foldCount": len(folds), "meanAbsoluteError": _r(absolute.mean()),
                        "rootMeanSquaredError": _r(np.sqrt(np.mean((actuals - published) ** 2))),
                        **_intervals_and_scores(published, actuals, folds, alphas, minimum_prior,
                                                settings.coverage_levels, settings.declared)},
            "predictions": [_r(v, 4) for v in published],
            "_loss": loss,
        })
        results[candidate.model_id] = entry

    order = [c.model_id for c in candidates]
    complete = [m for m in order if results[m]["status"] == "complete"]
    ranked = sorted(complete, key=lambda m: (*settings.rank_key(results[m]["metrics"]), order.index(m)))
    for rank, model_id in enumerate(ranked, start=1):
        results[model_id]["rank"] = rank

    significance: dict[str, Any] = {"winner": None, "comparisons": [], "notSignificantlyWorseThanWinner": []}
    recommendation: dict[str, Any] = {"technicalWinner": None}
    sig = settings.significance
    level = sig.level
    if ranked:
        winner = ranked[0]
        base = results[winner]["_loss"]
        comparisons = []
        for other in ranked[1:]:
            loss = results[other]["_loss"]
            dm = sig.test(base, loss, contract.horizon)
            wins = int((base < loss - 1e-9).sum()); losses = int((base > loss + 1e-9).sum())
            comparisons.append({"modelId": other, "dm": {k: _r(v) if isinstance(v, float) else v for k, v in dm.items()},
                                "winnerFoldWins": wins, "winnerFoldLosses": losses, "ties": len(folds) - wins - losses})
        adjusted = sig.adjust([c["dm"]["pValue"] for c in comparisons])
        for comparison, p in zip(comparisons, adjusted):
            if settings.declared:
                comparison["adjustedPValue"] = _r(p)
            if sig.multiplicity_name == "holm":
                comparison["holmAdjustedPValue"] = _r(p)
            comparison["winnerSignificantlyBetter"] = bool(p is not None and p < level
                                                           and (comparison["dm"]["meanDifference"] or 0) < 0)
        significance = {
            "winner": winner, "test": sig.test_name, "loss": sig.loss_name, "multiplicity": sig.multiplicity_name,
            "level": level, "comparisons": comparisons,
            "notSignificantlyWorseThanWinner": [winner] + [c["modelId"] for c in comparisons if not c["winnerSignificantlyBetter"]],
            "summaryNote": f"Pairwise DM tests against the winner with {sig.multiplicity_name.capitalize()} adjustment; "
                           "a model-confidence-set style summary, not the Hansen-Lunde-Nason MCS procedure.",
        }
        if settings.declared:
            significance["rankingMetrics"] = list(settings.ranking)
        baselines = [m for m in ranked if results[m]["role"] == "naive_baseline"]
        learned = [m for m in ranked if results[m]["role"] != "naive_baseline"]
        best_baseline_mae = min((results[m]["metrics"]["meanAbsoluteError"] for m in baselines), default=None)
        for model_id in learned:
            mae = results[model_id]["metrics"]["meanAbsoluteError"]
            results[model_id]["beatsEveryBaseline"] = best_baseline_mae is None or mae < best_baseline_mae
        runner = comparisons[0] if comparisons else None
        separated = bool(runner and runner["winnerSignificantlyBetter"])
        lowest = {"mean_absolute_error": "MAE", "root_mean_squared_error": "RMSE"}[settings.ranking[0]]
        statement = (f"{winner} has the lowest {lowest}. " +
                     (f"It is significantly better than the runner-up after {sig.multiplicity_name.capitalize()} adjustment."
                      if separated else
                      "It is not significantly better than the runner-up; treat the ranking among "
                      "not-significantly-worse models as uncertain."))
        if results[winner]["role"] == "naive_baseline":
            statement += " No learned model beats the best naive baseline on this dataset."
        recommendation = {"technicalWinner": winner, "winnerRole": results[winner]["role"],
                          "runnerUp": runner["modelId"] if runner else None,
                          "winnerSignificantlyBetterThanRunnerUp": separated, "statement": statement,
                          "adoption": "proposal_only_requires_human_decision"}

    for entry in results.values():
        entry.pop("_loss", None)
    evidence = {
        "evidenceSchemaVersion": EVIDENCE_SCHEMA_VERSION_DECLARED if settings.declared else EVIDENCE_SCHEMA_VERSION,
        "contract": {"id": contract.document["contract_id"], "version": contract.document["contract_version"],
                     "sha256": contract.sha256},
        "registry": {"version": registry["registry_version"], "sha256": registry["registry_sha256"]},
        "dataset": {"sha256": dataset_sha256(frame), "rows": len(frame),
                    "firstPeriod": frame["period_start"].iloc[0].strftime("%Y-%m-%d"),
                    "lastPeriod": frame["period_start"].iloc[-1].strftime("%Y-%m-%d")},
        "foldPlan": {"foldCount": len(folds), "horizonPeriods": contract.horizon,
                     "firstOrigin": folds[0].origin, "lastOrigin": folds[-1].origin,
                     "minimumTrainingPeriods": contract.document["folds"]["minimum_training_periods"],
                     "labelEmbargo": "training rows s <= origin - horizon",
                     "actuals": [_r(v, 4) for v in actuals]},
        "environment": _versions(),
        "candidates": [results[m] for m in order],
        "ranking": ranked,
        "significance": significance,
        "recommendation": recommendation,
    }
    evidence["evidenceSha256"] = canonical_sha256(evidence, "evidenceSha256")
    return evidence
