"""Phase 2.5 forecasting engine: contract, leakage, scoring, significance, determinism, evidence."""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from scipy import stats

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analytics"))

from engine import candidates as cand  # noqa: E402
from engine.assess import assess  # noqa: E402
from engine.contract import ContractError, DatasetContract, canonical_sha256, load_contract, load_dataset  # noqa: E402
from engine.features import build_design, fold_plan  # noqa: E402
from engine.scoring import diebold_mariano, holm_adjust, interval_score, weighted_interval_score  # noqa: E402

ENGINE = ROOT / "config" / "engine"
WEEKLY = ENGINE / "contract_dhaka_division_dghs_weekly.json"
MONTHLY = ENGINE / "contract_opendengue_bgd_national_monthly.json"
REGISTRY = ENGINE / "candidate_registry_e1.json"
EVIDENCE = ROOT / "evidence" / "engine"


def _contract(tmp_path: Path, base: Path, **changes) -> Path:
    document = json.loads(base.read_text(encoding="utf-8"))
    for dotted, value in changes.items():
        node = document
        *parents, leaf = dotted.split(".")
        for key in parents:
            node = node[key]
        node[leaf] = value
    document["contract_sha256"] = canonical_sha256(document, "contract_sha256")
    path = tmp_path / base.name
    path.write_text(json.dumps(document), encoding="utf-8")
    return path


def _synthetic_weekly(n: int = 170, seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    t = np.arange(n)
    mean = np.exp(4 + 1.2 * np.sin(2 * np.pi * t / 52))
    return pd.DataFrame({"period_start": pd.date_range("2020-01-06", periods=n, freq="7D"),
                         "target": rng.negative_binomial(5, 5 / (5 + mean)).astype(float)})


# --- contract ------------------------------------------------------------------------------------

def test_committed_contracts_and_registry_load_and_verify():
    assert load_contract(WEEKLY).horizon == 2
    assert load_contract(MONTHLY).season_length == 12
    registry, candidates = cand.load_registry(REGISTRY)
    assert registry["registry_version"] == "e1" and len(candidates) == 13
    assert {c.role for c in candidates} == {"naive_baseline", "learned_model", "statistical_reference"}


def test_tampered_or_inconsistent_contract_is_refused(tmp_path):
    tampered = json.loads(WEEKLY.read_text(encoding="utf-8"))
    tampered["horizon_periods"] = 3
    path = tmp_path / "tampered.json"
    path.write_text(json.dumps(tampered), encoding="utf-8")
    with pytest.raises(ContractError, match="hash"):
        load_contract(path)
    with pytest.raises(ContractError, match="season length"):
        load_contract(_contract(tmp_path, WEEKLY, **{"time.season_length": 12}))


def test_every_learned_candidate_declares_a_count_safe_target_treatment():
    _, candidates = cand.load_registry(REGISTRY)
    for candidate in candidates:
        if candidate.role != "naive_baseline":
            assert candidate.target_treatment in {"count_likelihood", "log1p_squared_error", "log1p_state_space"}


def test_opendengue_adapter_yields_contiguous_monthly_counts():
    frame = load_dataset(load_contract(MONTHLY), {"dengue": ROOT / "data" / "opendengue_bangladesh_raw.csv"})
    assert len(frame) == 132 and frame["target"].min() >= 0
    months = frame["period_start"].dt.year * 12 + frame["period_start"].dt.month
    assert (months.diff().dropna() == 1).all()


# --- leakage -------------------------------------------------------------------------------------

def test_features_use_only_data_observed_by_the_origin_and_label_is_t_plus_h():
    contract = DatasetContract({**json.loads(WEEKLY.read_text(encoding="utf-8")),
                                "features": {"target_lags": [0, 1, 2, 3], "rolling_windows": [8],
                                             "target_feature_transform": "log1p", "fourier_order": 2, "covariates": []}})
    frame = _synthetic_weekly()
    X, label = build_design(frame, contract)
    origin = 120
    future = frame.copy()
    future.loc[origin + 1:, "target"] = 10 ** 6
    X_future, _ = build_design(future, contract)
    pd.testing.assert_series_equal(X.loc[origin], X_future.loc[origin])
    assert label.loc[origin] == frame["target"].iloc[origin + contract.horizon]


def test_fold_plan_embargoes_labels_not_yet_observed():
    contract = load_contract(WEEKLY)
    frame = _synthetic_weekly(249)
    folds = fold_plan(frame, contract)
    assert folds, "expected folds"
    for fold in folds:
        assert fold.train_rows[1] + contract.horizon <= fold.origin
        assert fold.target_index == fold.origin + contract.horizon <= len(frame) - 1
        assert fold.train_rows[1] - fold.train_rows[0] + 1 >= 104


# --- scoring -------------------------------------------------------------------------------------

def test_weighted_interval_score_matches_the_bracher_definition():
    assert interval_score(5, 15, 10, 0.2) == 10
    assert interval_score(5, 15, 20, 0.2) == pytest.approx(10 + (2 / 0.2) * 5)
    assert weighted_interval_score(10, [(0.2, 5, 15)], 10) == pytest.approx((0.1 * 10) / 1.5)
    assert weighted_interval_score(10, [(0.2, 5, 15)], 20) == pytest.approx((0.5 * 10 + 0.1 * 60) / 1.5)


def test_hln_dm_at_horizon_one_equals_the_one_sample_t_test():
    rng = np.random.default_rng(3)
    a, b = rng.gamma(2, 1, 60), rng.gamma(2.2, 1, 60)
    result = diebold_mariano(a, b, horizon=1)
    reference = stats.ttest_1samp(a - b, 0.0)
    assert result["statistic"] == pytest.approx(reference.statistic, rel=1e-9)
    assert result["pValue"] == pytest.approx(reference.pvalue, rel=1e-9)
    assert diebold_mariano(a, a, horizon=2)["meanDifference"] == 0


def test_holm_adjustment_is_monotone_step_down():
    assert holm_adjust([0.01, 0.04, 0.03, None]) == pytest.approx([0.03, 0.06, 0.06, None], abs=1e-12)


# --- models and determinism ----------------------------------------------------------------------

def _small_run(tmp_path):
    contract = load_contract(_contract(tmp_path, WEEKLY, **{
        "features.covariates": [], "folds.minimum_training_periods": 60}))
    registry, candidates = cand.load_registry(REGISTRY)
    keep = {"previous_period_naive", "seasonal_naive", "ridge_log1p", "poisson_glm", "negative_binomial_nb2"}
    return assess(_synthetic_weekly(), contract, registry, [c for c in candidates if c.model_id in keep])


def test_engine_is_deterministic_and_count_models_never_predict_negative(tmp_path):
    first, second = _small_run(tmp_path), _small_run(tmp_path)
    assert first["evidenceSha256"] == second["evidenceSha256"]
    assert first["evidenceSha256"] == canonical_sha256(first, "evidenceSha256")
    by_id = {c["modelId"]: c for c in first["candidates"]}
    assert by_id["negative_binomial_nb2"]["status"] == "complete", by_id["negative_binomial_nb2"]
    for candidate in first["candidates"]:
        if candidate["status"] == "complete" and candidate["targetTreatment"] != "observed_value":
            assert candidate["negativeRawPredictionCount"] == 0
    assert first["recommendation"]["adoption"] == "proposal_only_requires_human_decision"
    assert first["significance"]["winner"] == first["ranking"][0]


# --- committed evidence (E7) ---------------------------------------------------------------------

@pytest.mark.parametrize("name, contract_path", [
    ("dhaka_division_dghs_weekly_e1.json", WEEKLY),
    ("opendengue_bgd_national_monthly_e1.json", MONTHLY),
])
def test_committed_evidence_is_self_consistent_and_bound_to_current_config(name, contract_path):
    evidence = json.loads((EVIDENCE / name).read_text(encoding="utf-8"))
    assert evidence["evidenceSha256"] == canonical_sha256(evidence, "evidenceSha256")
    assert evidence["contract"]["sha256"] == load_contract(contract_path).sha256
    registry, _ = cand.load_registry(REGISTRY)
    assert evidence["registry"]["sha256"] == registry["registry_sha256"]
    complete = [c for c in evidence["candidates"] if c["status"] == "complete"]
    assert len(complete) == len(evidence["candidates"]), "every candidate must complete all folds"
    assert all(c["negativeRawPredictionCount"] == 0 for c in complete if c["targetTreatment"] != "observed_value")
    assert evidence["significance"]["comparisons"], "DM comparisons must be present"


def test_opendengue_evidence_reproduces_from_committed_inputs():
    contract = load_contract(MONTHLY)
    registry, candidates = cand.load_registry(REGISTRY)
    frame = load_dataset(contract, {"dengue": ROOT / "data" / "opendengue_bangladesh_raw.csv"})
    fresh = assess(frame, contract, registry, candidates)
    committed = json.loads((EVIDENCE / "opendengue_bgd_national_monthly_e1.json").read_text(encoding="utf-8"))
    assert fresh["evidenceSha256"] == committed["evidenceSha256"]
