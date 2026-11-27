"""Phase 3 governed AutoML: policy integrity, nested no-leakage, determinism, proposal-only output."""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analytics"))

from engine import candidates as cand  # noqa: E402
from engine.automl import load_search_policy, nested_plan, run_automl, trial_configurations  # noqa: E402
from engine.contract import ContractError, canonical_sha256, load_contract  # noqa: E402
from engine.features import fold_plan  # noqa: E402

ENGINE = ROOT / "config" / "engine"
POLICY = ENGINE / "search_policy_a1.json"
REGISTRY = ENGINE / "candidate_registry_e1.json"
EVIDENCE = ROOT / "evidence" / "engine"


def _registry():
    return cand.load_registry(REGISTRY)


def test_committed_search_policy_loads_and_binds_to_registry():
    registry, candidates = _registry()
    policy = load_search_policy(POLICY, registry, candidates)
    assert policy["adoption"] == "proposal_only_requires_human_decision"
    assert "negative_binomial_nb2" not in policy["search_spaces"], "MLE model without hyperparameters is not tuned"


@pytest.mark.parametrize("mutate, message", [
    (lambda d: d["search_spaces"]["ridge_log1p"].update({"not_a_parameter": {"distribution": "uniform", "low": 0, "high": 1}}), "not a registry parameter"),
    (lambda d: d["search_spaces"].update({"previous_period_naive": {"x": {"distribution": "uniform", "low": 0, "high": 1}}}), "non-tunable"),
    (lambda d: d["complexity_classes"].pop("poisson_glm"), "complexity class"),
    (lambda d: d.update({"registry_version": "e9"}), "different engine registry"),
])
def test_invalid_search_policies_are_refused(tmp_path, mutate, message):
    document = json.loads(POLICY.read_text(encoding="utf-8"))
    mutate(document)
    document["search_policy_sha256"] = canonical_sha256(document, "search_policy_sha256")
    path = tmp_path / "policy.json"
    path.write_text(json.dumps(document), encoding="utf-8")
    registry, candidates = _registry()
    with pytest.raises(ContractError, match=message):
        load_search_policy(path, registry, candidates)


def test_tampered_search_policy_hash_is_refused(tmp_path):
    document = json.loads(POLICY.read_text(encoding="utf-8"))
    document["trials_per_family"] = 50
    path = tmp_path / "policy.json"
    path.write_text(json.dumps(document), encoding="utf-8")
    registry, candidates = _registry()
    with pytest.raises(ContractError, match="hash"):
        load_search_policy(path, registry, candidates)


def test_default_is_trial_zero_and_draws_are_seeded():
    registry, candidates = _registry()
    policy = json.loads(POLICY.read_text(encoding="utf-8"))
    ridge = next(c for c in candidates if c.model_id == "ridge_log1p")
    first = trial_configurations(ridge, policy["search_spaces"]["ridge_log1p"], 10, policy["seed"], 3)
    again = trial_configurations(ridge, policy["search_spaces"]["ridge_log1p"], 10, policy["seed"], 3)
    assert first[0] == dict(ridge.parameters) and first == again and len(first) == 10
    assert all(0.001 <= c["alpha"] <= 100 for c in first[1:])


def test_nested_plan_never_tunes_on_outer_targets():
    contract = load_contract(ENGINE / "contract_dhaka_division_dghs_weekly.json")
    frame = pd.DataFrame({"period_start": pd.date_range("2022-01-03", periods=249, freq="7D"), "target": 1.0})
    folds = fold_plan(frame, contract)
    plan = nested_plan(folds, {"outer_blocks": 4, "inner_window_folds": 26, "inner_step": 2})
    assert len(plan.blocks) == 4 and sum(len(b) for b in plan.blocks) == len(plan.outer)
    for block, inner in zip(plan.blocks, plan.inner):
        assert inner, "each block needs inner folds"
        block_start = folds[block[0]].origin
        assert all(folds[i].target_index <= block_start for i in inner), "inner targets must be observed before the block"
        assert not set(inner) & set(block)


def _synthetic(n=150, seed=5):
    rng = np.random.default_rng(seed)
    t = np.arange(n)
    mean = np.exp(4 + np.sin(2 * np.pi * t / 52))
    return pd.DataFrame({"period_start": pd.date_range("2020-01-06", periods=n, freq="7D"),
                         "target": rng.negative_binomial(6, 6 / (6 + mean)).astype(float)})


def _small(tmp_path, workers):
    document = json.loads((ENGINE / "contract_dhaka_division_dghs_weekly.json").read_text(encoding="utf-8"))
    document["features"]["covariates"] = []
    document["folds"]["minimum_training_periods"] = 60
    document["intervals"]["minimum_prior_errors"] = 6
    document["contract_sha256"] = canonical_sha256(document, "contract_sha256")
    path = tmp_path / "contract.json"
    path.write_text(json.dumps(document), encoding="utf-8")
    contract = load_contract(path)
    registry, candidates = _registry()
    keep = ["previous_period_naive", "ridge_log1p", "poisson_glm", "negative_binomial_nb2"]
    chosen = [c for c in candidates if c.model_id in keep]
    base = json.loads(POLICY.read_text(encoding="utf-8"))
    policy = {**base, "trials_per_family": 3, "nested": {"outer_blocks": 2, "inner_window_folds": 8, "inner_step": 2},
              "complexity_classes": {k: base["complexity_classes"][k] for k in keep},
              "search_spaces": {k: base["search_spaces"][k] for k in keep if k in base["search_spaces"]},
              "permutation_importance": {"repeats": 3}}
    policy["search_policy_sha256"] = canonical_sha256(policy, "search_policy_sha256")
    return run_automl(_synthetic(), contract, registry, chosen, policy, workers=workers)


def test_automl_is_reproducible_and_proposal_only(tmp_path):
    sequential, parallel = _small(tmp_path, 1), _small(tmp_path, 2)
    assert sequential["evidenceSha256"] == parallel["evidenceSha256"], "same seed must give identical evidence"
    assert sequential["evidenceSha256"] == canonical_sha256(sequential, "evidenceSha256")
    assert sequential["proposal"]["adoption"] == "proposal_only_requires_human_decision"
    assert sequential["proposal"]["proposedVariant"] == sequential["ranking"][0]
    ids = {v["variantId"] for v in sequential["variants"]}
    assert {"ridge_log1p__tuned", "poisson_glm__tuned"} <= ids and "negative_binomial_nb2__tuned" not in ids
    assert sequential["evidenceCard"]["simplestAdequateVariant"] in sequential["significance"]["notSignificantlyWorseThanWinner"]
    for family in sequential["families"]:
        if family["tuned"]:
            assert all(b["trialInnerMae"] for b in family["blocks"])


@pytest.mark.parametrize("name, contract_file", [
    ("dhaka_division_dghs_weekly_a1.json", "contract_dhaka_division_dghs_weekly.json"),
    ("opendengue_bgd_national_monthly_a1.json", "contract_opendengue_bgd_national_monthly.json"),
])
def test_committed_automl_evidence_is_bound_and_self_consistent(name, contract_file):
    evidence = json.loads((EVIDENCE / name).read_text(encoding="utf-8"))
    policy = json.loads(POLICY.read_text(encoding="utf-8"))
    registry, _ = _registry()
    assert evidence["evidenceSha256"] == canonical_sha256(evidence, "evidenceSha256")
    assert evidence["searchPolicy"]["sha256"] == policy["search_policy_sha256"]
    assert evidence["registry"]["sha256"] == registry["registry_sha256"]
    assert evidence["contract"]["sha256"] == load_contract(ENGINE / contract_file).sha256
    assert evidence["proposal"]["adoption"] == "proposal_only_requires_human_decision"
    assert evidence["tuningEffect"] and evidence["evidenceCard"]["interpretability"]
