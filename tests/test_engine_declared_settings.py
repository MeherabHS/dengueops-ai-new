"""Engine settings are declared in versioned documents and read by the code (contract dc-v2, registry e2,
search policy a2). Each test changes one declared value and checks that the engine's behaviour follows it,
or that an unsupported value is refused (fail-closed). v1 documents keep their frozen semantics."""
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
from engine.assess import assess  # noqa: E402
from engine.automl import load_search_policy  # noqa: E402
from engine.contract import ContractError, canonical_sha256, dataset_sha256, load_contract, load_dataset, read_mapped_dataset  # noqa: E402
from engine.settings import FROZEN_V1, engine_settings  # noqa: E402

ENGINE = ROOT / "config" / "engine"
MONTHLY_V1 = ENGINE / "contract_opendengue_bgd_national_monthly.json"
MONTHLY_V2 = ENGINE / "contract_opendengue_bgd_national_monthly_dc-v2.json"
WEEKLY_V2 = ENGINE / "contract_dhaka_division_dghs_weekly_dc-v2.json"
E1, E2 = ENGINE / "candidate_registry_e1.json", ENGINE / "candidate_registry_e2.json"
OPENDENGUE = ROOT / "data" / "opendengue_bangladesh_raw.csv"


def _write(tmp_path: Path, base: Path, hash_key: str, edit) -> Path:
    document = json.loads(base.read_text(encoding="utf-8"))
    edit(document)
    document[hash_key] = canonical_sha256(document, hash_key)
    path = tmp_path / base.name
    path.write_text(json.dumps(document), encoding="utf-8")
    return path


def _baselines_only(registry_path: Path):
    registry, candidates = cand.load_registry(registry_path)
    return registry, [c for c in candidates if c.role == "naive_baseline" or c.model_id == "poisson_glm"]


# --- equivalence: declaring the settings changes nothing ---------------------------------------------

def test_v2_documents_reproduce_v1_data_and_results_on_opendengue():
    c1, c2 = load_contract(MONTHLY_V1), load_contract(MONTHLY_V2)
    f1, f2 = load_dataset(c1, {"dengue": OPENDENGUE}), load_dataset(c2, {"dengue": OPENDENGUE})
    assert f1.equals(f2) and dataset_sha256(f1) == dataset_sha256(f2)
    r1, k1 = _baselines_only(E1)
    r2, k2 = _baselines_only(E2)
    a, b = assess(f1, c1, r1, k1), assess(f2, c2, r2, k2)
    assert a["ranking"] == b["ranking"]
    assert [c["metrics"] for c in a["candidates"]] == [{k: v for k, v in c["metrics"].items() if k != "coverageByLevel"}
                                                      for c in b["candidates"]]
    assert b["evidenceSchemaVersion"] == "engine-evidence-1.1" and a["evidenceSchemaVersion"] == "engine-evidence-1.0"


def test_v1_documents_keep_their_frozen_semantics():
    settings = engine_settings(load_contract(MONTHLY_V1), cand.load_registry(E1)[0])
    assert not settings.declared
    assert settings.ranking == ("mean_absolute_error", FROZEN_V1["ranking_tiebreak"])
    assert settings.minimum_folds == FROZEN_V1["minimum_folds"]
    assert settings.coverage_levels == FROZEN_V1["coverage_levels"]


# --- each declared setting is read --------------------------------------------------------------------

def test_ranking_follows_the_declared_metric_order(tmp_path):
    frame = load_dataset(load_contract(MONTHLY_V2), {"dengue": OPENDENGUE})
    contract = load_contract(MONTHLY_V2)
    rmse_first = _write(tmp_path, E2, "registry_sha256",
                        lambda d: d["ranking"].update(metrics=["root_mean_squared_error", "mean_absolute_error"]))
    registry, candidates = _baselines_only(rmse_first)
    evidence = assess(frame, contract, registry, candidates)
    complete = {c["modelId"]: c["metrics"] for c in evidence["candidates"] if c["status"] == "complete"}
    expected = sorted(complete, key=lambda m: (complete[m]["rootMeanSquaredError"], complete[m]["meanAbsoluteError"]))
    assert evidence["ranking"] == expected
    assert evidence["significance"]["rankingMetrics"] == ["root_mean_squared_error", "mean_absolute_error"]


def test_multiplicity_and_loss_follow_the_registry(tmp_path):
    frame = load_dataset(load_contract(MONTHLY_V2), {"dengue": OPENDENGUE})
    contract = load_contract(MONTHLY_V2)
    path = _write(tmp_path, E2, "registry_sha256",
                  lambda d: d["significance"].update(multiplicity="bonferroni", loss="squared_error"))
    registry, candidates = _baselines_only(path)
    significance = assess(frame, contract, registry, candidates)["significance"]
    assert significance["multiplicity"] == "bonferroni" and significance["loss"] == "squared_error"
    comparisons = significance["comparisons"]
    raw = [c["dm"]["pValue"] for c in comparisons]
    assert [c["adjustedPValue"] for c in comparisons] == [round(min(1.0, len(raw) * p), 6) for p in raw]
    assert all("holmAdjustedPValue" not in c for c in comparisons), "a Holm label must never hold a Bonferroni value"


def test_minimum_folds_and_coverage_levels_come_from_the_contract(tmp_path):
    many = _write(tmp_path, MONTHLY_V2, "contract_sha256", lambda d: d["evaluation"].update(minimum_folds=500))
    frame = load_dataset(load_contract(many), {"dengue": OPENDENGUE})
    registry, candidates = _baselines_only(E2)
    with pytest.raises(ValueError, match="fewer than 500"):
        assess(frame, load_contract(many), registry, candidates)
    eighty = _write(tmp_path, MONTHLY_V2, "contract_sha256", lambda d: d["evaluation"].update(coverage_levels=[0.8]))
    evidence = assess(frame, load_contract(eighty), registry, candidates)
    metrics = next(c["metrics"] for c in evidence["candidates"] if c["status"] == "complete")
    assert set(metrics["coverageByLevel"]) == {"0.8"} and metrics["coverage90"] is None


def test_selection_metric_is_read_and_unsupported_values_fail_closed(tmp_path):
    registry, candidates = cand.load_registry(E2)
    policy = load_search_policy(ENGINE / "search_policy_a2.json", registry, candidates)
    assert policy["selection_metric"] == "mean_absolute_error"
    bad = _write(tmp_path, ENGINE / "search_policy_a2.json", "search_policy_sha256",
                 lambda d: d.update(selection_metric="r_squared"))
    with pytest.raises(ContractError, match="schema violation"):
        load_search_policy(bad, registry, candidates)


@pytest.mark.parametrize("edit, message", [
    (lambda d: d["significance"].update(test="t_test"), "schema violation"),
    (lambda d: d["ranking"].update(metrics=["r_squared"]), "schema violation"),
    (lambda d: d.update(registry_schema_version="9.9"), "not governed"),
])
def test_unsupported_registry_settings_are_refused(tmp_path, edit, message):
    with pytest.raises(ContractError, match=message):
        cand.load_registry(_write(tmp_path, E2, "registry_sha256", edit))


@pytest.mark.parametrize("edit, message", [
    (lambda d: d["evaluation"].update(coverage_levels=[0.75]), "no matching interval alpha"),
    (lambda d: d["input"]["value_ranges"].update(unknown_column={"minimum": 0}), "undeclared column"),
    (lambda d: d["input"]["files"]["dengue"]["period_label"].update(maximum_period=60), "schema violation"),
])
def test_inconsistent_v2_contracts_are_refused(tmp_path, edit, message):
    with pytest.raises(ContractError, match=message):
        load_contract(_write(tmp_path, WEEKLY_V2, "contract_sha256", edit))


# --- the declared input mapping ------------------------------------------------------------------------

def _weekly_files(tmp_path: Path, rows: int = 140, start: str = "2020-01-06", week_offset: int = 0) -> dict[str, Path]:
    dates = pd.date_range(start, periods=rows, freq="7D")
    iso = dates.isocalendar()
    rng = np.random.default_rng(3)
    base = {"epi_year": iso.year.to_numpy(), "epi_week": iso.week.to_numpy() + week_offset,
            "date_start": dates.strftime("%Y-%m-%d"), "geography_id": "BGD-DHAKA-DIVISION"}
    dengue, climate = tmp_path / "dengue.csv", tmp_path / "climate.csv"
    pd.DataFrame({**base, "cases": rng.poisson(200, rows)}).to_csv(dengue, index=False)
    pd.DataFrame({**base, "rainfall_mm": rng.gamma(2, 20, rows).round(2), "avg_temp_c": 28.0,
                  "humidity_pct": 75.0}).to_csv(climate, index=False)
    return {"dengue": dengue, "climate": climate}


def test_week_53_years_are_accepted(tmp_path):
    sources = _weekly_files(tmp_path, start="2020-01-06")  # ISO 2020 has 53 weeks
    frame, issues = read_mapped_dataset(load_contract(WEEKLY_V2), sources)
    assert issues == [] and frame is not None and len(frame) == 140


def test_mapping_problems_are_reported_in_plain_language(tmp_path):
    contract = load_contract(WEEKLY_V2)
    sources = _weekly_files(tmp_path, week_offset=1)  # week 54 appears
    _, issues = read_mapped_dataset(contract, sources)
    assert any(i["code"] == "dengue_invalid_period_label" for i in issues)
    sources = _weekly_files(tmp_path)
    climate = pd.read_csv(sources["climate"]); climate.loc[5, "humidity_pct"] = 140
    climate.to_csv(sources["climate"], index=False)
    _, issues = read_mapped_dataset(contract, sources)
    assert [i["code"] for i in issues] == ["value_above_maximum"]
    dengue = pd.read_csv(sources["dengue"]).drop(columns=["cases"]); dengue.to_csv(sources["dengue"], index=False)
    _, issues = read_mapped_dataset(contract, sources)
    assert issues[0]["code"] == "dengue_missing_columns" and "cases" in issues[0]["message"]
