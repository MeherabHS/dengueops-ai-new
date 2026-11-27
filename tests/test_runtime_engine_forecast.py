"""Phase 4: forecast from a recorded human decision; monitoring against a newer validated upload."""
from __future__ import annotations

import hashlib
import json
import sys
import uuid
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analytics"))
sys.path.insert(0, str(ROOT / "tests"))

import runtime_engine_assessment as assessment_job  # noqa: E402
import runtime_engine_forecast as forecast_job  # noqa: E402
from policy_manifest import load_policy_manifest  # noqa: E402
from test_runtime_engine_assessment import _args, _runtime, _sha  # noqa: E402


def _policy():
    engine = load_policy_manifest()["engine"]
    entry = engine["forecast_decision_policies"][engine["current_forecast_decision_policy"]]
    return json.loads((ROOT / entry["file"]).read_text(encoding="utf-8"))


def _committed_assessment(tmp_path):
    root, job, job_path = _runtime(tmp_path)
    commit = assessment_job.execute(_args(root, job, job_path))
    return root, job, commit


def _decide(root: Path, job: dict, commit: dict, variant: str, reason="", authorized=True):
    policy = _policy()
    decision = {"schemaVersion": "engine-decision-1.0", "decisionId": str(uuid.uuid4()), "forecastId": str(uuid.uuid4()),
                "engineAssessmentId": job["engineAssessmentId"], "decision": "approve_proposal", "variantId": variant,
                "proposedVariant": variant, "reason": reason, "acknowledgeAlternative": False, "operator": "test",
                "decidedAt": "2026-11-27T00:00:00Z", "forecastAuthorized": authorized, "scope": "one_forecast_per_human_decision",
                "policy": {"version": policy["policy_version"], "sha256": policy["policy_sha256"]},
                "assessment": {"evidenceSha256": commit["evidenceSha256"], "automlEvidenceSha256": commit["automlEvidenceSha256"]}}
    directory = root / "engine-decisions" / job["engineAssessmentId"]
    directory.mkdir(parents=True)
    raw = (json.dumps(decision, indent=2) + "\n").encode()
    (directory / "decision.json").write_bytes(raw)
    (directory / "commit.json").write_text(json.dumps({"decisionSha256": hashlib.sha256(raw).hexdigest()}), encoding="utf-8")
    return decision


def test_forecast_follows_the_recorded_decision_and_is_sealed(tmp_path):
    root, job, commit = _committed_assessment(tmp_path)
    winner = commit["technicalWinner"]
    decision = _decide(root, job, commit, winner)
    result = forecast_job.run_forecast(root, job["engineAssessmentId"])
    directory = root / "engine-forecasts" / decision["forecastId"]
    forecast = json.loads((directory / "forecast.json").read_text(encoding="utf-8"))
    assert result["forecastSha256"] == forecast["forecastSha256"] and forecast["variantId"] == winner
    assert forecast["pointForecast"] >= 0 and forecast["intervalSource"] == "engine_rolling_folds"
    lows = {round(i["coverage"], 2): (i["lower"], i["upper"]) for i in forecast["intervals"]}
    assert lows[0.9][0] <= lows[0.5][0] <= lows[0.5][1] <= lows[0.9][1], "nested intervals"
    last = pd.Timestamp(forecast["lastObservedPeriod"])
    assert pd.Timestamp(forecast["targetPeriod"]) == last + pd.Timedelta(weeks=2)
    assert forecast_job.run_forecast(root, job["engineAssessmentId"])["forecastId"] == decision["forecastId"], "idempotent"


def test_forecast_refuses_a_tampered_or_out_of_policy_decision(tmp_path):
    root, job, commit = _committed_assessment(tmp_path)
    _decide(root, job, commit, commit["technicalWinner"], reason="not authorized", authorized=False)
    with pytest.raises(ValueError, match="outside the forecast decision policy"):
        forecast_job.run_forecast(root, job["engineAssessmentId"])
    decision_path = root / "engine-decisions" / job["engineAssessmentId"] / "decision.json"
    decision_path.write_bytes(decision_path.read_bytes().replace(b"not authorized", b"edited after commit"))
    with pytest.raises(ValueError, match="integrity"):
        forecast_job.run_forecast(root, job["engineAssessmentId"])


def test_monitoring_scores_outcome_revisions_and_drift(tmp_path):
    root, job, commit = _committed_assessment(tmp_path)
    decision = _decide(root, job, commit, commit["technicalWinner"])
    forecast_job.run_forecast(root, job["engineAssessmentId"])
    newer_root, newer_job, _ = _runtime(tmp_path / "newer", rows=136)
    source = newer_root / "workspaces" / newer_job["workspaceId"]
    workspace = root / "workspaces" / newer_job["workspaceId"]
    workspace.parent.mkdir(parents=True, exist_ok=True)
    import shutil
    shutil.copytree(source, workspace)
    old = pd.read_csv(root / "workspaces" / job["workspaceId"] / "inputs/canonical/dengue_cases.csv")
    new = pd.read_csv(workspace / "inputs/canonical/dengue_cases.csv")
    new.loc[: len(old) - 1, "cases"] = old["cases"].to_numpy()
    new.loc[10, "cases"] = int(new.loc[10, "cases"]) + 5
    new.to_csv(workspace / "inputs/canonical/dengue_cases.csv", index=False)
    old_climate = pd.read_csv(root / "workspaces" / job["workspaceId"] / "inputs/canonical/climate_data.csv")
    new_climate = pd.read_csv(workspace / "inputs/canonical/climate_data.csv")
    new_climate.loc[: len(old_climate) - 1, ["rainfall_mm", "avg_temp_c", "humidity_pct"]] = old_climate[["rainfall_mm", "avg_temp_c", "humidity_pct"]].to_numpy()
    new_climate.to_csv(workspace / "inputs/canonical/climate_data.csv", index=False)
    validation = {"schemaVersion": "engine-validation-1.0", "workflowMode": "engine_assessment", "status": "ready",
                  "files": {"canonical": {"dengueSha256": _sha(workspace / "inputs/canonical/dengue_cases.csv"),
                                          "climateSha256": _sha(workspace / "inputs/canonical/climate_data.csv")}}}
    (workspace / "metadata/validation.json").write_text(json.dumps(validation), encoding="utf-8")
    report = forecast_job.run_monitor(root, decision["forecastId"], newer_job["workspaceId"],
                                      _sha(workspace / "metadata/validation.json"), str(uuid.uuid4()))
    assert report["outcome"]["status"] == "scored" and report["outcome"]["absoluteError"] >= 0
    assert report["revisions"]["revisedPeriods"] == 1 and report["revisions"]["maxAbsoluteRevision"] == 5
    assert {v["variable"] for v in report["drift"]["variables"]} == {"target", "rainfall_mm", "avg_temp_c", "humidity_pct"}
    assert report["drift"]["interpretation"] == "descriptive_only_thresholds_not_validated"


# --- the forecast decision policy is schema-validated and every field is enforced ------------------------

def test_the_decision_policy_matches_its_governed_schema_and_unsupported_values_are_refused():
    from engine.contract import ContractError, validate_document
    policy = _policy()
    validate_document("forecast_decision_policy", policy, "schema_version", "Forecast decision policy")
    for field, value in (("forecasts_per_decision", 2), ("automatic_adoption", True), ("interval_method", "gaussian"),
                         ("allowed_decisions", ["adopt_automatically"])):
        with pytest.raises(ContractError, match="schema violation"):
            validate_document("forecast_decision_policy", {**policy, field: value}, "schema_version", "Forecast decision policy")


def test_an_unacknowledged_alternative_is_refused(tmp_path):
    root, job, commit = _committed_assessment(tmp_path)
    decision = _decide(root, job, commit, commit["technicalWinner"])
    path = root / "engine-decisions" / job["engineAssessmentId"]
    decision.update(decision="approve_alternative", acknowledgeAlternative=False)
    raw = (json.dumps(decision, indent=2) + "\n").encode()
    (path / "decision.json").write_bytes(raw)
    (path / "commit.json").write_text(json.dumps({"decisionSha256": hashlib.sha256(raw).hexdigest()}), encoding="utf-8")
    assert _policy()["alternative_requires_acknowledgement"] is True
    with pytest.raises(ValueError, match="outside the forecast decision policy"):
        forecast_job.run_forecast(root, job["engineAssessmentId"])


def test_an_assessment_outside_the_policy_data_scope_is_refused(tmp_path, monkeypatch):
    root, job, commit = _committed_assessment(tmp_path)
    _decide(root, job, commit, commit["technicalWinner"])
    policy = _policy()
    scoped = {**policy, "data_scope": {**policy["data_scope"], "geography_id": "SOMEWHERE-ELSE"}}
    monkeypatch.setattr(forecast_job, "_forecast_policy", lambda: scoped)
    with pytest.raises(ValueError, match="data scope"):
        forecast_job.run_forecast(root, job["engineAssessmentId"])


def test_the_interval_method_is_read_from_the_policy_and_unknown_methods_fail_closed():
    from engine.forecast import INTERVAL_METHODS, make_forecast
    assert _policy()["interval_method"] in INTERVAL_METHODS
    with pytest.raises(ValueError, match="Unsupported interval method"):
        make_forecast(None, None, None, [], [], interval_method="gaussian")  # refused before any computation
