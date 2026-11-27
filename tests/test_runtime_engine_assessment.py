"""Governed engine-assessment runtime job (Phase 2.5 integration)."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import uuid
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analytics"))

import runtime_engine_assessment as job_script  # noqa: E402
import runtime_worker  # noqa: E402
from policy_manifest import engine_contract_entry, engine_registry_entry, engine_search_policy_entry  # noqa: E402


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _runtime(tmp_path: Path, rows: int = 132) -> tuple[Path, dict, Path]:
    root = tmp_path / "runtime"
    workspace_id, assessment_id, job_id = str(uuid.uuid4()), str(uuid.uuid4()), str(uuid.uuid4())
    workspace = root / "workspaces" / workspace_id
    (workspace / "inputs" / "canonical").mkdir(parents=True)
    (workspace / "metadata").mkdir(parents=True)
    rng = np.random.default_rng(11)
    dates = pd.date_range("2022-01-03", periods=rows, freq="7D")
    iso = dates.isocalendar()
    t = np.arange(rows)
    mean = np.exp(5 + 1.5 * np.sin(2 * np.pi * t / 52))
    base = {"epi_year": iso.year.to_numpy(), "epi_week": iso.week.to_numpy(), "date_start": dates.strftime("%Y-%m-%d"),
            "geography_level": "division", "geography_id": "BGD-DHAKA-DIVISION", "geography_name": "Dhaka Division"}
    pd.DataFrame({**base, "cases": rng.negative_binomial(8, 8 / (8 + mean))}).to_csv(
        workspace / "inputs/canonical/dengue_cases.csv", index=False)
    pd.DataFrame({**base, "rainfall_mm": rng.gamma(2, 20, rows).round(2), "avg_temp_c": (27 + 3 * np.sin(t / 8)).round(2),
                  "humidity_pct": (75 + 5 * np.cos(t / 8)).round(2)}).to_csv(workspace / "inputs/canonical/climate_data.csv", index=False)
    contract, registry = engine_contract_entry("dhaka_division_dghs_weekly"), engine_registry_entry("e1")
    validation = {"schemaVersion": "engine-validation-1.0", "workflowMode": "engine_assessment", "status": "ready",
                  "contract": {"id": "dhaka_division_dghs_weekly", "version": contract["version"], "sha256": contract["contract_sha256"]},
                  "files": {"canonical": {"dengueSha256": _sha(workspace / "inputs/canonical/dengue_cases.csv"),
                                          "climateSha256": _sha(workspace / "inputs/canonical/climate_data.csv")}}}
    (workspace / "metadata/validation.json").write_text(json.dumps(validation), encoding="utf-8")
    now = "2026-11-27T00:00:00Z"
    job = {"schemaVersion": "1.0", "jobKind": "engine_assessment", "jobId": job_id, "engineAssessmentId": assessment_id,
           "workspaceId": workspace_id, "datasetId": "0" * 64, "deploymentId": "dhaka_south", "workflowMode": "engine_assessment",
           "validationRecordSha256": _sha(workspace / "metadata/validation.json"), "contractId": "dhaka_division_dghs_weekly",
           "contractSha256": contract["contract_sha256"], "registryVersion": "e1", "registrySha256": registry["registry_sha256"],
           "searchPolicyVersion": "a1", "searchPolicySha256": engine_search_policy_entry("a1")["search_policy_sha256"],
           "status": "running", "progress": "preparing_engine_assessment", "createdAt": now, "claimedAt": now, "startedAt": now,
           "updatedAt": now, "completedAt": None, "heartbeatAt": now, "workerId": "test", "processId": None,
           "timeoutSeconds": 1800, "retryCount": 0, "error": None, "committedEngineAssessmentId": None}
    schema = json.loads((ROOT / "config/runtime_job.schema.json").read_text(encoding="utf-8"))
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(job)
    (root / "jobs" / "running").mkdir(parents=True)
    job_path = root / "jobs" / "running" / f"{job_id}.json"
    job_path.write_text(json.dumps(job), encoding="utf-8")
    (root / "engine-assessment-staging" / assessment_id / "logs").mkdir(parents=True)
    return root, job, job_path


def _args(root: Path, job: dict, job_path: Path) -> argparse.Namespace:
    return argparse.Namespace(runtime_root=root, job_record=job_path, workspace=root / "workspaces" / job["workspaceId"],
                              staging=root / "engine-assessment-staging" / job["engineAssessmentId"])


def test_engine_job_commits_verifiable_evidence(tmp_path):
    root, job, job_path = _runtime(tmp_path)
    commit = job_script.execute(_args(root, job, job_path))
    committed = root / "engine-assessments" / job["engineAssessmentId"]
    evidence = json.loads((committed / "artifacts/evidence.json").read_text(encoding="utf-8"))
    assert commit["evidenceSha256"] == evidence["evidenceSha256"]
    assert commit["adoption"] == "proposal_only_requires_human_decision"
    automl = json.loads((committed / "artifacts/automl.json").read_text(encoding="utf-8"))
    assert commit["automlStatus"] == "skipped" and automl["status"] == "skipped", "132 weekly rows are too few for the a1 nested plan"
    assert evidence["significance"]["comparisons"]
    assert not (root / "engine-assessment-staging" / job["engineAssessmentId"]).exists()
    assert runtime_worker.verify_committed_job_authority(root, job) == committed
    assert runtime_worker._completion(job)["committedEngineAssessmentId"] == job["engineAssessmentId"]


def test_engine_job_refuses_inputs_changed_after_validation(tmp_path):
    root, job, job_path = _runtime(tmp_path)
    dengue = root / "workspaces" / job["workspaceId"] / "inputs/canonical/dengue_cases.csv"
    dengue.write_text(dengue.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Canonical inputs changed"):
        job_script.execute(_args(root, job, job_path))
    assert not (root / "engine-assessments" / job["engineAssessmentId"]).exists()


def test_engine_job_refuses_a_search_policy_identity_mismatch(tmp_path):
    root, job, job_path = _runtime(tmp_path)
    job["searchPolicySha256"] = "e" * 64
    job_path.write_text(json.dumps(job), encoding="utf-8")
    with pytest.raises(ValueError, match="contract or registry"):
        job_script.execute(_args(root, job, job_path))


def test_engine_job_refuses_a_contract_identity_mismatch(tmp_path):
    root, job, job_path = _runtime(tmp_path)
    job["contractSha256"] = "f" * 64
    job_path.write_text(json.dumps(job), encoding="utf-8")
    with pytest.raises(ValueError, match="contract or registry"):
        job_script.execute(_args(root, job, job_path))


def test_worker_accepts_engine_job_records(tmp_path):
    root, job, job_path = _runtime(tmp_path)
    assert runtime_worker.load_job(job_path)["jobKind"] == "engine_assessment"
    assert runtime_worker.COLLECTIONS["engine_assessment"] == ("engine-assessments", "engineAssessmentId")


def test_engine_job_refuses_an_upload_not_validated_against_its_contract(tmp_path):
    root, job, job_path = _runtime(tmp_path)
    validation_path = root / "workspaces" / job["workspaceId"] / "metadata" / "validation.json"
    record = json.loads(validation_path.read_text(encoding="utf-8"))
    record["contract"]["sha256"] = "e" * 64
    validation_path.write_text(json.dumps(record), encoding="utf-8")
    job["validationRecordSha256"] = _sha(validation_path)
    job_path.write_text(json.dumps(job), encoding="utf-8")
    with pytest.raises(ValueError, match="not validated against this dataset contract"):
        job_script.execute(_args(root, job, job_path))
