"""Governed AutoML (Phase 3): seeded random search inside nested rolling-origin evaluation.

Design basis (docs/AUTOML_RELATED_WORK.md):
- Seeded random search, untuned default as trial 0 (Bergstra & Bengio 2012, JMLR 13:281-305).
- Nested evaluation: each outer block's configuration is selected only on inner folds whose targets
  were observed before the block starts; performance is reported on outer folds the search never saw
  (Varma & Simon 2006; Cawley & Talbot 2010). The inner/outer gap is reported.
- Permutation importance on held-out folds (Breiman 2001, Machine Learning 45:5-32).
The output is a proposal for a human decision; nothing is adopted.
"""
from __future__ import annotations

import dataclasses
import json
import math
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any, Mapping, Sequence

import numpy as np
import pandas as pd
from .assess import _intervals_and_scores, _r, _versions
from .candidates import Candidate, CandidateFailure, fitted_predictor, predict
from .contract import ContractError, DatasetContract, canonical_sha256, dataset_sha256, validate_document
from .features import Fold, build_design, fold_plan
from .settings import engine_settings, metric_value, selection_metric

EVIDENCE_SCHEMA_VERSION = "engine-automl-evidence-1.0"           # settings frozen by v1 documents
EVIDENCE_SCHEMA_VERSION_DECLARED = "engine-automl-evidence-1.1"  # every setting declared by v2 documents


def load_search_policy(path: Path, registry: Mapping[str, Any], candidates: Sequence[Candidate]) -> dict[str, Any]:
    policy = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(policy, dict):
        raise ContractError("The search policy must be a JSON object.")
    validate_document("search_policy", policy, "search_schema_version", "Search policy")
    if canonical_sha256(policy, "search_policy_sha256") != policy["search_policy_sha256"]:
        raise ContractError("The search policy hash does not match its content.")
    if policy["registry_version"] != registry["registry_version"]:
        raise ContractError("The search policy is bound to a different engine registry.")
    selection_metric(policy)  # fails closed on an unsupported metric
    by_id = {c.model_id: c for c in candidates}
    if set(policy["complexity_classes"]) != set(by_id):
        raise ContractError("Every registry candidate needs exactly one declared complexity class.")
    for model_id, space in policy["search_spaces"].items():
        if model_id not in by_id or by_id[model_id].role == "naive_baseline":
            raise ContractError(f"Search space declared for a non-tunable candidate: {model_id}.")
        for name, spec in space.items():
            if name not in by_id[model_id].parameters:
                raise ContractError(f"{model_id}: search parameter {name} is not a registry parameter.")
            if spec["distribution"] == "choice" and not spec.get("values"):
                raise ContractError(f"{model_id}.{name}: choice needs values.")
            if spec["distribution"] != "choice" and not ("low" in spec and "high" in spec and spec["low"] < spec["high"]):
                raise ContractError(f"{model_id}.{name}: range needs low < high.")
            if spec["distribution"] == "log_uniform" and spec["low"] <= 0:
                raise ContractError(f"{model_id}.{name}: log-uniform needs a positive lower bound.")
    return policy


def _sample(space: Mapping[str, Any], rng: np.random.Generator) -> dict[str, Any]:
    values: dict[str, Any] = {}
    for name in sorted(space):
        spec = space[name]
        kind = spec["distribution"]
        if kind == "log_uniform":
            value: Any = float(f"{math.exp(rng.uniform(math.log(spec['low']), math.log(spec['high']))):.6g}")
        elif kind == "uniform":
            value = float(f"{rng.uniform(spec['low'], spec['high']):.6g}")
        elif kind == "int_uniform":
            value = int(rng.integers(int(spec["low"]), int(spec["high"]) + 1))
        else:
            value = spec["values"][int(rng.integers(len(spec["values"])))]
        values[name] = value
    return values


def trial_configurations(candidate: Candidate, space: Mapping[str, Any] | None, trials: int, seed: int, index: int) -> list[dict[str, Any]]:
    """Trial 0 is the registry default; the rest are seeded random draws from the declared space."""
    configs = [dict(candidate.parameters)]
    if space:
        rng = np.random.default_rng([seed, index])
        configs += [{**candidate.parameters, **_sample(space, rng)} for _ in range(trials - 1)]
    return configs


@dataclasses.dataclass(frozen=True)
class NestedPlan:
    outer: tuple[int, ...]                       # fold indices scored on outer evaluation
    blocks: tuple[tuple[int, ...], ...]          # outer fold indices per block
    inner: tuple[tuple[int, ...], ...]           # inner fold indices used to tune each block


def nested_plan(folds: Sequence[Fold], nested: Mapping[str, Any]) -> NestedPlan:
    window, step = int(nested["inner_window_folds"]), int(nested["inner_step"])

    def eligible(k: int) -> list[int]:
        return [j for j in range(k) if folds[j].target_index <= folds[k].origin]

    first = next((k for k in range(len(folds)) if len(eligible(k)) >= window), None)
    if first is None or len(folds) - first < int(nested["outer_blocks"]):
        raise ValueError("Too few folds for the declared nested plan.")
    outer = tuple(range(first, len(folds)))
    blocks = tuple(tuple(int(i) for i in chunk) for chunk in np.array_split(np.array(outer), int(nested["outer_blocks"])))
    inner = []
    for block in blocks:
        recent = eligible(block[0])[-window:]
        inner.append(tuple(sorted(recent[::-1][::step])))
    return NestedPlan(outer, blocks, tuple(inner))


def _evaluate(candidate: Candidate, frame: pd.DataFrame, X, label, folds: Sequence[Fold], indices: Sequence[int],
              contract: DatasetContract) -> tuple[list[float], int]:
    values, failures = [], 0
    for i in indices:
        try:
            values.append(predict(candidate, frame, X, label, folds[i], contract))
        except CandidateFailure:
            failures += 1
            values.append(float("nan"))
    return values, failures


def _search_family(task: dict[str, Any]) -> dict[str, Any]:
    """Runs in a worker process. Deterministic given its inputs."""
    candidate: Candidate = task["candidate"]
    frame: pd.DataFrame = task["frame"]
    contract = DatasetContract(task["contract"])
    plan: NestedPlan = task["plan"]
    X, label = build_design(frame, contract)
    folds = fold_plan(frame, contract)
    actual = frame["target"].to_numpy()
    configs: list[dict[str, Any]] = task["configs"]
    metric = task["selection_metric"]

    default_outer, default_failures = _evaluate(candidate, frame, X, label, folds, plan.outer, contract)
    result: dict[str, Any] = {"modelId": candidate.model_id, "tuned": len(configs) > 1,
                              "defaultOuter": default_outer, "defaultFailures": default_failures, "blocks": []}
    if len(configs) == 1:
        return result
    tuned_outer: list[float] = []
    tuned_failures = 0
    for block, inner in zip(plan.blocks, plan.inner):
        scores = []
        for config in configs:
            trial = dataclasses.replace(candidate, parameters=config)
            preds, failed = _evaluate(trial, frame, X, label, folds, inner, contract)
            if failed:
                scores.append({"innerMae": None, "innerFailures": failed})
                continue
            truth = np.array([actual[folds[i].target_index] for i in inner], dtype=float)
            errors = truth - np.maximum(np.array(preds), 0.0)
            scores.append({"innerMae": float(np.mean(np.abs(errors))), "innerScore": metric_value(metric, errors), "innerFailures": 0})
        valid = [k for k, s in enumerate(scores) if s["innerMae"] is not None]
        chosen = min(valid, key=lambda k: (scores[k]["innerScore"], k)) if valid else 0
        trial = dataclasses.replace(candidate, parameters=configs[chosen])
        preds, failed = _evaluate(trial, frame, X, label, folds, block, contract)
        tuned_outer += preds
        tuned_failures += failed
        block = {"chosenTrial": chosen, "chosenParameters": configs[chosen],
                 "chosenParametersSha256": canonical_sha256(configs[chosen]),
                 "innerMae": None if not valid else _r(scores[chosen]["innerMae"]),
                 "validTrials": len(valid), "trialInnerMae": [_r(s["innerMae"]) for s in scores]}
        if metric != "mean_absolute_error":
            block["trialInnerSelectionScore"] = [_r(s.get("innerScore")) for s in scores]
        result["blocks"].append(block)
    result.update({"tunedOuter": tuned_outer, "tunedFailures": tuned_failures})
    return result


def _permutation_importance(predict_fn, X_eval: pd.DataFrame, y_eval: np.ndarray, repeats: int, seed: int) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    base = float(np.mean(np.abs(y_eval - np.maximum(predict_fn(X_eval), 0.0))))
    rows = []
    for column in X_eval.columns:
        increases = []
        for _ in range(repeats):
            shuffled = X_eval.copy()
            shuffled[column] = rng.permutation(shuffled[column].to_numpy())
            increases.append(float(np.mean(np.abs(y_eval - np.maximum(predict_fn(shuffled), 0.0)))) - base)
        rows.append({"feature": column, "maeIncreaseMean": _r(np.mean(increases)), "maeIncreaseStd": _r(np.std(increases))})
    return sorted(rows, key=lambda r: -(r["maeIncreaseMean"] or 0))


def _rate_ratios(candidate: Candidate, model: Any, columns: Sequence[str]) -> list[dict[str, Any]] | None:
    """Multiplicative change in expected cases per 1 standard deviation of each feature (log-link models)."""
    if candidate.estimator == "poisson_glm":
        coefficients = model.named_steps["model"].coef_
    elif candidate.estimator == "negative_binomial_nb2":
        coefficients = model["params"][1:-1]
    else:
        return None
    return [{"feature": c, "rateRatioPerSd": _r(math.exp(float(b)), 4)} for c, b in zip(columns, coefficients)]


def run_automl(frame: pd.DataFrame, contract: DatasetContract, registry: Mapping[str, Any], candidates: Sequence[Candidate],
               policy: Mapping[str, Any], workers: int = 1) -> dict[str, Any]:
    settings = engine_settings(contract, registry)
    sig = settings.significance
    declared = settings.declared and policy.get("search_schema_version") == "2.0"
    folds = fold_plan(frame, contract)
    plan = nested_plan(folds, policy["nested"])
    actual = frame["target"].to_numpy(dtype=float)
    truth = np.array([actual[folds[i].target_index] for i in plan.outer], dtype=float)
    outer_folds = [folds[i] for i in plan.outer]
    alphas = list(contract.document["intervals"]["alphas"])
    minimum_prior = int(contract.document["intervals"]["minimum_prior_errors"])

    tasks = []
    for index, candidate in enumerate(candidates):
        space = policy["search_spaces"].get(candidate.model_id)
        configs = trial_configurations(candidate, space, int(policy["trials_per_family"]), int(policy["seed"]), index)
        tasks.append({"candidate": candidate, "frame": frame, "contract": dict(contract.document), "plan": plan, "configs": configs,
                      "selection_metric": selection_metric(policy)})
    if workers > 1:
        with ProcessPoolExecutor(max_workers=workers) as pool:
            results = list(pool.map(_search_family, tasks))
    else:
        results = [_search_family(task) for task in tasks]

    by_id = {c.model_id: c for c in candidates}
    variants: dict[str, dict[str, Any]] = {}
    families = []
    for result in results:
        candidate = by_id[result["modelId"]]
        for variant, raw_list, failures in ((candidate.model_id, result["defaultOuter"], result["defaultFailures"]),
                                            *(((f"{candidate.model_id}__tuned", result["tunedOuter"], result["tunedFailures"]),)
                                              if result["tuned"] else ())):
            entry: dict[str, Any] = {"variantId": variant, "modelId": candidate.model_id, "role": candidate.role,
                                     "tuned": variant.endswith("__tuned"),
                                     "complexityClass": int(policy["complexity_classes"][candidate.model_id])}
            raw = np.array(raw_list, dtype=float)
            if failures:
                entry.update({"status": "failed", "failedFoldCount": failures, "metrics": None})
            else:
                published = np.maximum(raw, 0.0)
                errors = truth - published
                entry.update({"status": "complete", "failedFoldCount": 0, "negativeRawPredictionCount": int((raw < 0).sum()),
                              "metrics": {"foldCount": len(truth), "meanAbsoluteError": _r(np.mean(np.abs(errors))),
                                          "rootMeanSquaredError": _r(np.sqrt(np.mean(errors ** 2))),
                                          **_intervals_and_scores(published, truth, outer_folds, alphas, minimum_prior,
                                                                  settings.coverage_levels, declared)},
                              "predictions": [_r(v, 4) for v in published], "_abs": np.abs(errors), "_err": errors,
                              "_loss": sig.loss(errors)})
            variants[variant] = entry
        family = {"modelId": candidate.model_id, "tuned": result["tuned"], "blocks": result["blocks"]}
        if result["tuned"] and variants[f"{candidate.model_id}__tuned"]["status"] == "complete":
            inner = [b["innerMae"] for b in result["blocks"] if b["innerMae"] is not None]
            family["meanChosenInnerMae"] = _r(np.mean(inner)) if inner else None
            family["outerMae"] = variants[f"{candidate.model_id}__tuned"]["metrics"]["meanAbsoluteError"]
            family["innerOuterGap"] = _r(family["outerMae"] - family["meanChosenInnerMae"]) if inner else None
        families.append(family)

    order = list(variants)
    complete = [v for v in order if variants[v]["status"] == "complete"]
    ranked = sorted(complete, key=lambda v: (*settings.rank_key(variants[v]["metrics"]), order.index(v)))
    for rank, v in enumerate(ranked, 1):
        variants[v]["rank"] = rank
    level = sig.level

    def adjusted(item: dict[str, Any], p: float | None) -> None:
        if declared:
            item["adjustedPValue"] = _r(p)
        if sig.multiplicity_name == "holm":
            item["holmAdjustedPValue"] = _r(p)

    winner = ranked[0]
    comparisons = []
    for other in ranked[1:]:
        dm = sig.test(variants[winner]["_loss"], variants[other]["_loss"], contract.horizon)
        comparisons.append({"variantId": other, "dm": {k: _r(x) if isinstance(x, float) else x for k, x in dm.items()}})
    for comparison, p in zip(comparisons, sig.adjust([c["dm"]["pValue"] for c in comparisons])):
        adjusted(comparison, p)
        comparison["winnerSignificantlyBetter"] = bool(p is not None and p < level and (comparison["dm"]["meanDifference"] or 0) < 0)
    adequate = [winner] + [c["variantId"] for c in comparisons if not c["winnerSignificantlyBetter"]]
    # Separate, smaller family answering "does the proposal beat the naive baselines?" (E4).
    versus_baselines = []
    if variants[winner]["role"] != "naive_baseline":
        for other in [v for v in ranked if variants[v]["role"] == "naive_baseline"]:
            dm = sig.test(variants[winner]["_loss"], variants[other]["_loss"], contract.horizon)
            versus_baselines.append({"variantId": other, "dm": {k: _r(x) if isinstance(x, float) else x for k, x in dm.items()}})
        for item, p in zip(versus_baselines, sig.adjust([b["dm"]["pValue"] for b in versus_baselines])):
            adjusted(item, p)
            item["winnerSignificantlyBetter"] = bool(p is not None and p < level and (item["dm"]["meanDifference"] or 0) < 0)

    tuning = []
    for family in families:
        tuned, default = f"{family['modelId']}__tuned", family["modelId"]
        if family["tuned"] and variants[tuned]["status"] == "complete" and variants[default]["status"] == "complete":
            dm = sig.test(variants[tuned]["_loss"], variants[default]["_loss"], contract.horizon)
            tuning.append({"modelId": default, "tunedMae": variants[tuned]["metrics"]["meanAbsoluteError"],
                           "defaultMae": variants[default]["metrics"]["meanAbsoluteError"],
                           "dm": {k: _r(x) if isinstance(x, float) else x for k, x in dm.items()}})
    for item, p in zip(tuning, sig.adjust([t["dm"]["pValue"] for t in tuning])):
        adjusted(item, p)
        item["verdict"] = ("tuning_significantly_better" if p is not None and p < level and item["dm"]["meanDifference"] < 0
                           else "tuning_significantly_worse" if p is not None and p < level and item["dm"]["meanDifference"] > 0
                           else "no_significant_difference")

    # Operator evidence card -------------------------------------------------------------------------
    threshold = float(np.quantile(truth, float(policy["phase_threshold_quantile"])))
    outbreak = truth >= threshold
    block_positions = [[plan.outer.index(i) for i in block] for block in plan.blocks]
    block_ranks: dict[str, list[int]] = {v: [] for v in complete}
    for positions in block_positions:
        ordered = sorted(complete, key=lambda v: (float(np.mean(variants[v]["_abs"][positions])), order.index(v)))
        for rank, v in enumerate(ordered, 1):
            block_ranks[v].append(rank)
    for v in complete:
        e = variants[v]
        e["behaviour"] = {
            "outbreakMae": _r(np.mean(e["_abs"][outbreak])) if outbreak.any() else None,
            "quietMae": _r(np.mean(e["_abs"][~outbreak])) if (~outbreak).any() else None,
            "outbreakBias": _r(np.mean(e["_err"][outbreak])) if outbreak.any() else None,
            "blockRanks": block_ranks[v],
            "topThreeBlockShare": _r(np.mean([r <= 3 for r in block_ranks[v]]), 4),
        }
    # A baseline the proposal significantly beats in the dedicated baseline family is not "adequate"
    # for the parsimony flag, even if the larger all-variant Holm family cannot separate it.
    beaten = {b["variantId"] for b in versus_baselines if b["winnerSignificantlyBetter"]}
    simplicity_pool = [v for v in adequate if v not in beaten]
    simplest = min(simplicity_pool, key=lambda v: (variants[v]["complexityClass"], variants[v]["metrics"]["meanAbsoluteError"], order.index(v)))

    X, label = build_design(frame, contract)
    interpretability = []
    last_block = plan.blocks[-1]
    first_last = folds[last_block[0]]
    for v in dict.fromkeys([winner, simplest]):
        e = variants[v]
        candidate = by_id[e["modelId"]]
        if e["tuned"]:
            chosen = next(f for f in families if f["modelId"] == e["modelId"])["blocks"][-1]["chosenParameters"]
            candidate = dataclasses.replace(candidate, parameters=chosen)
        start, end = first_last.train_rows
        fitted = fitted_predictor(candidate, X.iloc[start:end + 1], label.iloc[start:end + 1].to_numpy(dtype=float))
        if fitted is None:
            interpretability.append({"variantId": v, "method": "not_applicable",
                                     "note": "Baselines and SARIMAX have no feature inputs to attribute."})
            continue
        predict_fn, model = fitted
        eval_rows = [folds[i].origin for i in last_block]
        X_eval = X.iloc[eval_rows]
        y_eval = np.array([actual[folds[i].target_index] for i in last_block], dtype=float)
        interpretability.append({
            "variantId": v, "method": "permutation_importance_on_held_out_last_block",
            "evaluationFolds": len(last_block),
            "importance": _permutation_importance(predict_fn, X_eval, y_eval, int(policy["permutation_importance"]["repeats"]), int(policy["seed"])),
            "rateRatios": _rate_ratios(candidate, model, list(X.columns)),
        })

    for e in variants.values():
        e.pop("_abs", None)
        e.pop("_err", None)
        e.pop("_loss", None)
    lowest = {"mean_absolute_error": "MAE", "root_mean_squared_error": "RMSE"}[settings.ranking[0]]
    statement = (f"Proposed: {winner} (lowest outer-fold {lowest}). "
                 + ("It is significantly better than every other candidate." if len(adequate) == 1 else
                    f"{len(adequate) - 1} other candidate(s) are not significantly worse after adjustment across all variants; "
                    f"the simplest adequate model (excluding baselines the proposal significantly beats) is {simplest}.")
                 + " A person decides; nothing is adopted automatically.")
    evidence = {
        "evidenceSchemaVersion": EVIDENCE_SCHEMA_VERSION_DECLARED if declared else EVIDENCE_SCHEMA_VERSION,
        "contract": {"id": contract.document["contract_id"], "version": contract.document["contract_version"], "sha256": contract.sha256},
        "registry": {"version": registry["registry_version"], "sha256": registry["registry_sha256"]},
        "searchPolicy": {"version": policy["search_policy_version"], "sha256": policy["search_policy_sha256"],
                         "strategy": policy["strategy"], "seed": policy["seed"], "trialsPerFamily": policy["trials_per_family"],
                         **({"selectionMetric": selection_metric(policy)} if declared else {})},
        "dataset": {"sha256": dataset_sha256(frame), "rows": len(frame)},
        "nestedPlan": {"totalFolds": len(folds), "outerFoldCount": len(plan.outer), "firstOuterFold": plan.outer[0],
                       "blocks": [{"firstFold": b[0], "lastFold": b[-1], "innerFoldCount": len(i), "lastInnerTargetIndex": folds[i[-1]].target_index,
                                   "firstOuterOrigin": folds[b[0]].origin} for b, i in zip(plan.blocks, plan.inner)],
                       "actuals": [_r(v, 4) for v in truth]},
        "environment": _versions(),
        "families": families,
        "variants": [variants[v] for v in order],
        "ranking": ranked,
        "significance": {"winner": winner, "level": level, "comparisons": comparisons, "notSignificantlyWorseThanWinner": adequate,
                         "winnerVersusBaselines": versus_baselines,
                         **({"test": sig.test_name, "loss": sig.loss_name, "multiplicity": sig.multiplicity_name,
                             "rankingMetrics": list(settings.ranking)} if declared else {}),
                         "note": f"Comparisons against every variant are {sig.multiplicity_name.capitalize()}-adjusted together; "
                                 "the winner-versus-baselines family is adjusted separately."},
        "tuningEffect": tuning,
        "evidenceCard": {"phaseThreshold": _r(threshold), "phaseThresholdQuantile": policy["phase_threshold_quantile"],
                         "simplestAdequateVariant": simplest, "interpretability": interpretability},
        "proposal": {"proposedVariant": winner, "simplestAdequateVariant": simplest, "statement": statement,
                     "adoption": "proposal_only_requires_human_decision"},
    }
    evidence["evidenceSha256"] = canonical_sha256(evidence, "evidenceSha256")
    return evidence
