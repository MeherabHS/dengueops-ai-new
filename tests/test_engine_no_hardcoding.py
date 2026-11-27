"""Invariants for the governed engine path: no place, source or threshold is fixed in code, and a new dataset
needs only a new contract (transfer test). The archived legacy workflow is out of scope: its frozen policies
bind it to its original deployment by design (guardrail 3)."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analytics"))

from engine import candidates as cand  # noqa: E402
from engine.assess import assess  # noqa: E402
from engine.contract import canonical_sha256, load_contract, load_dataset  # noqa: E402

# Code (not configuration) on the governed engine path: the engine, its runtime jobs, its routes and its UI.
ENGINE_PATH = [
    *sorted((ROOT / "analytics" / "engine").glob("*.py")),
    ROOT / "analytics" / "runtime_engine_assessment.py",
    ROOT / "analytics" / "runtime_engine_forecast.py",
    ROOT / "analytics" / "runtime_engine_validate.py",
    ROOT / "lib" / "runtime" / "engine-assessment.ts",
    ROOT / "lib" / "runtime" / "engine-forecast.ts",
    ROOT / "lib" / "runtime" / "engine-contract.ts",
    ROOT / "app" / "api" / "runtime" / "engine-validate" / "route.ts",
    ROOT / "components" / "forecast" / "EngineWorkflow.tsx",
    ROOT / "app" / "forecast" / "page.tsx",
]
# equivalence.py is a verification harness that names the two datasets it compares; it is not engine logic.
HARNESS = {ROOT / "analytics" / "engine" / "equivalence.py"}
PLACE_OR_SOURCE = re.compile(r"dhaka|dghs|bgd-|bangladesh|opendengue|nasa", re.IGNORECASE)


@pytest.mark.parametrize("path", [p for p in ENGINE_PATH if p not in HARNESS], ids=lambda p: p.name)
def test_engine_code_names_no_place_or_data_source(path):
    # Lines explicitly marked as frozen dc-v1 semantics (the two original adapters) are allowed: they are what a
    # fingerprinted v1 contract means and must not change (guardrail 3).
    hits = [line.strip() for line in path.read_text(encoding="utf-8").splitlines()
            if PLACE_OR_SOURCE.search(line) and "frozen dc-v1" not in line]
    assert not hits, f"{path.name} hardcodes a place or source: {hits[:3]}"


def test_former_engine_literals_are_gone():
    assess_src = (ROOT / "analytics" / "engine" / "assess.py").read_text(encoding="utf-8")
    automl_src = (ROOT / "analytics" / "engine" / "automl.py").read_text(encoding="utf-8")
    forecast_src = (ROOT / "analytics" / "engine" / "forecast.py").read_text(encoding="utf-8")
    assert "len(folds) < 10" not in assess_src
    assert '"test": "diebold_mariano_hln", "loss": "absolute_error"' not in assess_src
    assert "abs(alpha - 0.1)" not in assess_src
    for source in (assess_src, automl_src):
        assert 'results[m]["metrics"]["meanAbsoluteError"],\n' not in source
        assert "holm_adjust(" not in source, "the multiplicity correction must come from the registry"
    assert '"intervalMethod": "empirical_outer_fold_errors"' not in forecast_src
    validator_src = (ROOT / "analytics" / "runtime_engine_validate.py").read_text(encoding="utf-8")
    assert "maximum=52" not in validator_src and "* 52" not in validator_src


def test_a_new_place_frequency_and_column_layout_needs_only_a_new_contract(tmp_path):
    """Transfer test: a monthly series for another place, with its own column names, runs end to end."""
    base = json.loads((ROOT / "config" / "engine" / "contract_opendengue_bgd_national_monthly_dc-v2.json").read_text(encoding="utf-8"))
    contract = {**base, "contract_id": "transfer_test_monthly", "description": "Transfer test: another place and layout.",
                "geography": {"level": "province", "id": "XX-TEST-01"},
                "target": {"column": "admissions", "kind": "count"},
                "input": {**base["input"], "source": "Synthetic transfer-test series.", "license": "Test only.",
                          "files": {"dengue": {"period_start_column": "month_start", "date_format": "%Y-%m-%d",
                                               "geography": {"column": "region_code", "mode": "require_all_rows"},
                                               "period_label": {"year_column": "yr", "period_column": "mo", "maximum_period": 12},
                                               "filters": []}},
                          "value_ranges": {"admissions": {"minimum": 0, "maximum": 100000}}}}
    contract["contract_sha256"] = canonical_sha256(contract, "contract_sha256")
    contract_path = tmp_path / "contract_transfer_test_monthly_dc-v2.json"
    contract_path.write_text(json.dumps(contract), encoding="utf-8")

    months = pd.date_range("2012-01-01", periods=150, freq="MS")
    rng = np.random.default_rng(9)
    seasonal = np.exp(4 + 1.4 * np.sin(2 * np.pi * np.arange(150) / 12))
    pd.DataFrame({"yr": months.year, "mo": months.month, "month_start": months.strftime("%Y-%m-%d"), "region_code": "XX-TEST-01",
                  "admissions": rng.poisson(seasonal)}).to_csv(tmp_path / "series.csv", index=False)

    loaded = load_contract(contract_path)
    frame = load_dataset(loaded, {"dengue": tmp_path / "series.csv"})
    registry, candidates = cand.load_registry(ROOT / "config" / "engine" / "candidate_registry_e2.json")
    quick = [c for c in candidates if c.role == "naive_baseline" or c.model_id in {"poisson_glm", "ridge_log1p"}]
    evidence = assess(frame, loaded, registry, quick)
    assert evidence["contract"]["id"] == "transfer_test_monthly" and evidence["dataset"]["rows"] == 150
    assert evidence["ranking"] and evidence["significance"]["comparisons"]
    assert evidence["foldPlan"]["horizonPeriods"] == base["horizon_periods"]
