"""Contract-driven upload validation for the forecasting engine (analytics/runtime_engine_validate.py)."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import uuid
from pathlib import Path

import jsonschema
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analytics"))

import runtime_engine_validate as validator  # noqa: E402
from engine.contract import governed_schema  # noqa: E402

CONTRACT_ID = "dhaka_division_dghs_weekly"


def _files(workspace: Path, rows: int = 170, start: str = "2020-01-06", drop: str | None = None, bom: bool = False) -> None:
    dates = pd.date_range(start, periods=rows, freq="7D")
    iso = dates.isocalendar()
    rng = np.random.default_rng(5)
    t = np.arange(rows)
    base = {"epi_year": iso.year.to_numpy(), "epi_week": iso.week.to_numpy(), "date_start": dates.strftime("%Y-%m-%d"),
            "geography_id": "BGD-DHAKA-DIVISION"}
    dengue = pd.DataFrame({**base, "cases": rng.poisson(np.exp(5 + np.sin(2 * np.pi * t / 52)))})
    climate = pd.DataFrame({**base, "rainfall_mm": rng.gamma(2, 20, rows).round(2), "avg_temp_c": (27 + 3 * np.sin(t / 8)).round(2),
                            "humidity_pct": (75 + 5 * np.cos(t / 8)).round(2)})
    if drop:
        dengue = dengue.drop(columns=[drop])
    (workspace / "inputs" / "original").mkdir(parents=True, exist_ok=True)
    text = dengue.to_csv(index=False, lineterminator="\r\n")
    (workspace / "inputs/original/dengue.csv").write_bytes(("﻿" if bom else "").encode("utf-8") + text.encode("utf-8"))
    climate.to_csv(workspace / "inputs/original/climate.csv", index=False)


def _run(workspace: Path) -> dict:
    args = argparse.Namespace(
        workspace_root=str(workspace), workspace_id=str(uuid.uuid4()), created_at="2026-11-27T00:00:00Z", contract_id=CONTRACT_ID,
        deployment_id="test_deployment", dengue_input=str(workspace / "inputs/original/dengue.csv"),
        climate_input=str(workspace / "inputs/original/climate.csv"),
        canonical_dengue_output=str(workspace / "inputs/canonical/dengue_cases.csv"),
        canonical_climate_output=str(workspace / "inputs/canonical/climate_data.csv"),
        validation_output=str(workspace / "metadata/validation.json"))
    return validator.validate(args)


def test_a_valid_upload_with_an_iso_week_53_year_is_accepted_and_recorded(tmp_path):
    _files(tmp_path, start="2020-01-06", bom=True)  # ISO 2020 has 53 weeks; BOM and CRLF are normalized
    record = _run(tmp_path)
    assert record["status"] == "ready" and record["issues"] == []
    assert record["eligibility"]["engineAssessment"]["testPeriods"] >= record["eligibility"]["engineAssessment"]["minimumTestPeriods"]
    jsonschema.Draft202012Validator(governed_schema("engine_validation", "1.0")).validate(record)
    canonical = (tmp_path / "inputs/canonical/dengue_cases.csv").read_bytes()
    assert not canonical.startswith(b"\xef\xbb\xbf") and b"\r\n" not in canonical
    assert record["files"]["canonical"]["dengueSha256"] == hashlib.sha256(canonical).hexdigest()
    stored = json.loads((tmp_path / "metadata/validation.json").read_text(encoding="utf-8"))
    assert stored == record and stored["contract"]["id"] == CONTRACT_ID


def test_a_missing_column_is_reported_in_plain_language(tmp_path):
    _files(tmp_path, drop="cases")
    record = _run(tmp_path)
    assert record["status"] == "invalid"
    assert record["issues"][0]["code"] == "dengue_missing_columns" and "cases" in record["issues"][0]["message"]


def test_too_little_history_is_refused_with_the_contract_minimum(tmp_path):
    _files(tmp_path, rows=110)
    record = _run(tmp_path)
    assert record["status"] == "invalid"
    issue = next(i for i in record["issues"] if i["code"] == "insufficient_history")
    assert str(record["eligibility"]["engineAssessment"]["minimumTestPeriods"]) in issue["message"]
