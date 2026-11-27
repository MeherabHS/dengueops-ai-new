"""Governed runtime job: run the forecasting engine on a validated upload and commit the evidence.

Fail-closed: the validation record, canonical inputs, dataset contract and engine registry are all
verified against their recorded or manifest-pinned hashes before the engine runs. The evidence is
written to staging and moved into runtime/engine-assessments/<id> in one rename. It is a proposal
for human review; nothing is adopted.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from policy_manifest import engine_contract_entry, engine_registry_entry, engine_search_policy_entry, load_policy_manifest
from runtime_commit import atomic_json, patch_running_job
from runtime_context import ROOT, require_absolute_directory, require_within

from engine.assess import assess
from engine.automl import load_search_policy, nested_plan, run_automl
from engine.features import fold_plan
from engine.candidates import load_registry
from engine.contract import load_contract, load_dataset

COMMIT_SCHEMA_VERSION = "engine-assessment-commit-1.0"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _sha_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _normalized_sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def _json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"{path.name} must be a JSON object.")
    return value


def verify_inputs(job: dict[str, Any], workspace: Path) -> tuple[Path, Path]:
    validation_path = workspace / "metadata" / "validation.json"
    if _sha_file(validation_path) != job["validationRecordSha256"]:
        raise ValueError("The validation record changed after the engine assessment was requested.")
    validation = _json(validation_path)
    if (validation.get("schemaVersion") != "engine-validation-1.0" or validation.get("status") != "ready"
            or validation.get("contract", {}).get("sha256") != job["contractSha256"]):
        raise ValueError("The upload was not validated against this dataset contract.")
    dengue = workspace / "inputs" / "canonical" / "dengue_cases.csv"
    climate = workspace / "inputs" / "canonical" / "climate_data.csv"
    canonical = validation.get("files", {}).get("canonical", {})
    if _sha_file(dengue) != canonical.get("dengueSha256") or _sha_file(climate) != canonical.get("climateSha256"):
        raise ValueError("Canonical inputs changed after validation.")
    return dengue, climate


def verify_authority(job: dict[str, Any]) -> tuple[Path, Path, Path]:
    try:
        contract_entry = engine_contract_entry(job["contractId"], sha256=job["contractSha256"])
    except ValueError as exc:
        raise ValueError("The engine contract or registry identity failed verification.") from exc
    if job["contractId"] not in load_policy_manifest()["engine"]["runtime_contracts"]:
        raise ValueError("The dataset contract is not enabled for runtime uploads.")
    registry_entry = engine_registry_entry(job["registryVersion"])
    search_entry = engine_search_policy_entry(job["searchPolicyVersion"])
    contract_path, registry_path = ROOT / contract_entry["file"], ROOT / registry_entry["file"]
    search_path = ROOT / search_entry["file"]
    if (_normalized_sha(search_path) != search_entry["document_sha256"]
            or search_entry["search_policy_sha256"] != job["searchPolicySha256"]
            or search_entry["registry_version"] != job["registryVersion"]
            or _normalized_sha(contract_path) != contract_entry["document_sha256"]
            or contract_entry["contract_sha256"] != job["contractSha256"]
            or _normalized_sha(registry_path) != registry_entry["document_sha256"]
            or registry_entry["registry_sha256"] != job["registrySha256"]):
        raise ValueError("The engine contract or registry identity failed verification.")
    return contract_path, registry_path, search_path


def execute(args: argparse.Namespace) -> dict[str, Any]:
    root = require_absolute_directory(args.runtime_root, "runtime root")
    job_path = require_within(root, args.job_record, "job record")
    workspace = require_within(root, args.workspace, "workspace")
    staging = require_within(root, args.staging, "staging")
    job = _json(job_path)
    if (job.get("jobKind") != "engine_assessment" or job.get("status") != "running"
            or job.get("workflowMode") != "engine_assessment"
            or staging.parent != (root / "engine-assessment-staging").resolve()
            or workspace.parent != (root / "workspaces").resolve()):
        raise ValueError("The engine assessment job or paths are invalid.")
    destination = require_within(root, root / "engine-assessments" / job["engineAssessmentId"], "engine assessment")
    if destination.exists():
        raise ValueError("The engine assessment is already committed.")

    def progress(step: str) -> None:
        patch_running_job(job_path, {"progress": step, "updatedAt": _now()}, expected_job_id=str(job["jobId"]))

    progress("verifying_engine_inputs")
    contract_path, registry_path, search_path = verify_authority(job)
    dengue, climate = verify_inputs(job, workspace)
    contract = load_contract(contract_path)
    registry, candidates = load_registry(registry_path)
    search_policy = load_search_policy(search_path, registry, candidates)
    frame = load_dataset(contract, {"dengue": dengue, "climate": climate})

    progress("running_engine_candidates")
    evidence = assess(frame, contract, registry, candidates)

    progress("running_governed_automl_search")
    try:
        nested_plan(fold_plan(frame, contract), search_policy["nested"])
        automl = run_automl(frame, contract, registry, candidates, search_policy, workers=max(1, min(6, os.cpu_count() or 1)))
    except ValueError as exc:
        automl = {"evidenceSchemaVersion": "engine-automl-evidence-1.0", "status": "skipped", "reason": str(exc),
                  "searchPolicy": {"version": search_policy["search_policy_version"], "sha256": search_policy["search_policy_sha256"]}}

    progress("committing_engine_evidence")
    artifacts = staging / "artifacts"
    artifacts.mkdir(parents=True, exist_ok=True)
    evidence_path = artifacts / "evidence.json"
    evidence_path.write_bytes((json.dumps(evidence, indent=1, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8"))
    automl_path = artifacts / "automl.json"
    automl_path.write_bytes((json.dumps(automl, indent=1, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8"))
    commit = {
        "schemaVersion": COMMIT_SCHEMA_VERSION,
        "engineAssessmentId": job["engineAssessmentId"],
        "jobId": job["jobId"],
        "status": "committed",
        "workspaceId": job["workspaceId"],
        "validationRecordSha256": job["validationRecordSha256"],
        "datasetSha256": evidence["dataset"]["sha256"],
        "contract": evidence["contract"],
        "registry": evidence["registry"],
        "evidenceSha256": evidence["evidenceSha256"],
        "technicalWinner": evidence["recommendation"].get("technicalWinner"),
        "searchPolicy": {"version": search_policy["search_policy_version"], "sha256": search_policy["search_policy_sha256"]},
        "automlStatus": automl.get("status", "complete"),
        "automlEvidenceSha256": automl.get("evidenceSha256"),
        "proposedVariant": automl.get("proposal", {}).get("proposedVariant"),
        "artifactHashes": {"evidence.json": _sha_file(evidence_path), "automl.json": _sha_file(automl_path)},
        "adoption": "proposal_only_requires_human_decision",
        "committedAt": _now(),
    }
    atomic_json(staging / "metadata" / "commit.json", commit)
    destination.parent.mkdir(parents=True, exist_ok=True)
    os.replace(staging, destination)
    return commit


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runtime-root", required=True, type=Path)
    parser.add_argument("--job-record", required=True, type=Path)
    parser.add_argument("--workspace", required=True, type=Path)
    parser.add_argument("--staging", required=True, type=Path)
    args = parser.parse_args(argv)
    commit = execute(args)
    print(json.dumps({"engineAssessmentId": commit["engineAssessmentId"], "evidenceSha256": commit["evidenceSha256"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
