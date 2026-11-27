"""Phase 4 runtime: forecast from a recorded human decision, and monitor committed forecasts.

  forecast --runtime-root R --engine-assessment-id A
  monitor  --runtime-root R --forecast-id F --workspace-id W --validation-record-sha256 S --monitor-id M

Fail-closed: the decision, its policy, the engine assessment commit and artifacts, the validated
uploads, and the engine contract and registry are all verified against recorded or manifest-pinned
hashes before anything is fitted or scored. Outputs are committed by a single directory rename.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from policy_manifest import load_policy_manifest
from runtime_commit import atomic_json
from runtime_context import ROOT, require_absolute_directory, require_within
from runtime_engine_assessment import verify_authority

from engine.candidates import load_registry
from engine.contract import canonical_sha256, load_contract, load_dataset, validate_document
from engine.forecast import make_forecast, monitor_forecast, resolve_variant, sealed

FORECAST_SCHEMA = "engine-forecast-1.0"
MONITOR_SCHEMA = "engine-forecast-monitoring-1.0"
LIMITATIONS = [
    "Research forecast from real retrospective surveillance data (source named in the dataset contract); not clinical or operational guidance.",
    "Intervals are empirical (earlier out-of-sample errors) and were under-covering in retrospective evaluation.",
    "Retrospective data may later be revised; monitoring reports revisions to overlapping weeks.",
    "No bed-demand or supply directive is derived from this forecast (no validated method).",
]


def _now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"{path.name} must be an object.")
    return value


def _write(path: Path, value: Any) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((json.dumps(value, indent=1, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8"))
    return _sha(path)


def _forecast_policy() -> dict[str, Any]:
    engine = load_policy_manifest()["engine"]
    entry = engine["forecast_decision_policies"][engine["current_forecast_decision_policy"]]
    path = ROOT / entry["file"]
    if hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest() != entry["document_sha256"]:
        raise ValueError("The forecast decision policy failed verification.")
    policy = _json(path)
    validate_document("forecast_decision_policy", policy, "schema_version", "Forecast decision policy")
    if canonical_sha256(policy, "policy_sha256") != policy["policy_sha256"] or policy["policy_sha256"] != entry["policy_sha256"]:
        raise ValueError("The forecast decision policy hash is invalid.")
    if policy["automatic_adoption"] is not False or policy["forecasts_per_decision"] != 1:
        raise ValueError("The forecast decision policy permits behaviour this runtime does not implement.")
    return policy


def _verified_assessment(root: Path, engine_assessment_id: str) -> tuple[dict, dict, dict]:
    directory = require_within(root, root / "engine-assessments" / engine_assessment_id, "engine assessment")
    commit = _json(directory / "metadata" / "commit.json")
    hashes = commit.get("artifactHashes", {})
    if (commit.get("status") != "committed" or commit.get("engineAssessmentId") != engine_assessment_id
            or set(hashes) != {"evidence.json", "automl.json"}
            or any(_sha(directory / "artifacts" / name) != digest for name, digest in hashes.items())):
        raise ValueError("The engine assessment failed integrity verification.")
    return commit, _json(directory / "artifacts" / "evidence.json"), _json(directory / "artifacts" / "automl.json")


def _verified_workspace(root: Path, workspace_id: str, validation_sha: str) -> tuple[Path, Path]:
    workspace = require_within(root, root / "workspaces" / str(uuid.UUID(workspace_id)), "workspace")
    validation_path = workspace / "metadata" / "validation.json"
    if _sha(validation_path) != validation_sha:
        raise ValueError("The validation record does not match.")
    canonical = _json(validation_path).get("files", {}).get("canonical", {})
    dengue, climate = workspace / "inputs/canonical/dengue_cases.csv", workspace / "inputs/canonical/climate_data.csv"
    if _sha(dengue) != canonical.get("dengueSha256") or _sha(climate) != canonical.get("climateSha256"):
        raise ValueError("Canonical inputs changed after validation.")
    return dengue, climate


def _authority(commit: dict[str, Any]):
    job_like = {"contractId": commit["contract"]["id"], "contractSha256": commit["contract"]["sha256"],
                "registryVersion": commit["registry"]["version"], "registrySha256": commit["registry"]["sha256"],
                "searchPolicyVersion": commit["searchPolicy"]["version"], "searchPolicySha256": commit["searchPolicy"]["sha256"]}
    contract_path, registry_path, _ = verify_authority(job_like)
    return load_contract(contract_path), *load_registry(registry_path)


def _training_frame(root: Path, commit: dict[str, Any], contract):
    dengue, climate = _verified_workspace(root, commit["workspaceId"], commit["validationRecordSha256"])
    frame = load_dataset(contract, {"dengue": dengue, "climate": climate})
    return frame


def run_forecast(root: Path, engine_assessment_id: str) -> dict[str, Any]:
    decision_dir = require_within(root, root / "engine-decisions" / str(uuid.UUID(engine_assessment_id)), "decision")
    decision_bytes = (decision_dir / "decision.json").read_bytes()
    decision_commit = _json(decision_dir / "commit.json")
    if hashlib.sha256(decision_bytes).hexdigest() != decision_commit.get("decisionSha256"):
        raise ValueError("The decision record failed integrity verification.")
    decision = json.loads(decision_bytes.decode("utf-8"))
    policy = _forecast_policy()
    if (decision.get("engineAssessmentId") != engine_assessment_id or decision.get("decision") not in policy["allowed_decisions"]
            or decision.get("policy", {}).get("sha256") != policy["policy_sha256"] or decision.get("forecastAuthorized") is not True
            or len(str(decision.get("reason", "")).strip()) < policy["reason_min_length"]
            or (decision.get("decision") == "approve_alternative" and policy["alternative_requires_acknowledgement"]
                and decision.get("acknowledgeAlternative") is not True)):
        raise ValueError("The decision is outside the forecast decision policy.")
    forecast_id = str(uuid.UUID(decision["forecastId"]))
    destination = require_within(root, root / "engine-forecasts" / forecast_id, "forecast")
    if destination.exists():
        return _json(destination / "commit.json")
    commit, evidence, automl = _verified_assessment(root, engine_assessment_id)
    if (decision["assessment"]["evidenceSha256"] != commit["evidenceSha256"]
            or decision["assessment"]["automlEvidenceSha256"] != commit.get("automlEvidenceSha256")):
        raise ValueError("The decision is bound to different engine evidence.")
    contract, registry, candidates = _authority(commit)
    if contract.document["geography"]["id"] != policy["data_scope"]["geography_id"]:
        raise ValueError("The assessment's place is outside the forecast decision policy's data scope.")
    frame = _training_frame(root, commit, contract)
    candidate, predictions, actuals, source = resolve_variant(decision["variantId"], automl, evidence, candidates)
    result = make_forecast(frame, contract, candidate, predictions, actuals, policy["interval_method"])
    forecast = sealed({
        "schemaVersion": FORECAST_SCHEMA, "forecastId": forecast_id, "decisionId": decision["decisionId"],
        "engineAssessmentId": engine_assessment_id, "variantId": decision["variantId"], "decision": decision["decision"],
        "modelId": candidate.model_id, "parametersSha256": canonical_sha256(dict(candidate.parameters)), "intervalSource": source,
        "contract": commit["contract"], "registry": commit["registry"], "searchPolicy": commit["searchPolicy"],
        "decisionPolicy": {"version": policy["policy_version"], "sha256": policy["policy_sha256"]},
        "assessmentEvidence": decision["assessment"], **result,
        "scope": "one_forecast_per_human_decision", "limitations": LIMITATIONS,
    }, "forecastSha256")
    staging = require_within(root, root / "engine-forecast-staging" / forecast_id, "forecast staging")
    artifact = _write(staging / "forecast.json", forecast)
    out = {"schemaVersion": "engine-forecast-commit-1.0", "forecastId": forecast_id, "decisionId": decision["decisionId"],
           "engineAssessmentId": engine_assessment_id, "forecastSha256": forecast["forecastSha256"], "status": "committed",
           "artifactHashes": {"forecast.json": artifact}, "committedAt": _now()}
    atomic_json(staging / "commit.json", out)
    destination.parent.mkdir(parents=True, exist_ok=True)
    os.replace(staging, destination)
    return out


def run_monitor(root: Path, forecast_id: str, workspace_id: str, validation_sha: str, monitor_id: str) -> dict[str, Any]:
    directory = require_within(root, root / "engine-forecasts" / str(uuid.UUID(forecast_id)), "forecast")
    commit = _json(directory / "commit.json")
    if commit.get("artifactHashes", {}).get("forecast.json") != _sha(directory / "forecast.json"):
        raise ValueError("The forecast failed integrity verification.")
    forecast = _json(directory / "forecast.json")
    if canonical_sha256(forecast, "forecastSha256") != forecast["forecastSha256"]:
        raise ValueError("The forecast content hash is invalid.")
    assessment_commit, _, _ = _verified_assessment(root, forecast["engineAssessmentId"])
    contract, _, _ = _authority(assessment_commit)
    training = _training_frame(root, assessment_commit, contract)
    dengue, climate = _verified_workspace(root, workspace_id, validation_sha)
    newer = load_dataset(contract, {"dengue": dengue, "climate": climate})
    policy = _forecast_policy()
    report = sealed({"schemaVersion": MONITOR_SCHEMA, "monitorId": str(uuid.UUID(monitor_id)), "forecastId": forecast["forecastId"],
                     "forecastSha256": forecast["forecastSha256"], "workspaceId": workspace_id, "validationRecordSha256": validation_sha,
                     "targetPeriod": forecast["targetPeriod"], "pointForecast": forecast["pointForecast"],
                     **monitor_forecast(forecast, training, newer, contract, policy["monitoring"])}, "monitorSha256")
    destination = require_within(root, root / "engine-monitoring" / report["monitorId"], "monitoring")
    if destination.exists():
        raise ValueError("The monitoring record already exists.")
    staging = require_within(root, root / "engine-monitoring-staging" / report["monitorId"], "monitoring staging")
    artifact = _write(staging / "monitoring.json", report)
    atomic_json(staging / "commit.json", {"schemaVersion": "engine-monitoring-commit-1.0", "monitorId": report["monitorId"],
                                          "forecastId": forecast["forecastId"], "monitorSha256": report["monitorSha256"],
                                          "status": "committed", "artifactHashes": {"monitoring.json": artifact}, "committedAt": _now()})
    destination.parent.mkdir(parents=True, exist_ok=True)
    os.replace(staging, destination)
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    f = sub.add_parser("forecast")
    f.add_argument("--runtime-root", required=True, type=Path)
    f.add_argument("--engine-assessment-id", required=True)
    m = sub.add_parser("monitor")
    m.add_argument("--runtime-root", required=True, type=Path)
    for name in ("forecast-id", "workspace-id", "validation-record-sha256", "monitor-id"):
        m.add_argument(f"--{name}", required=True)
    args = parser.parse_args(argv)
    root = require_absolute_directory(args.runtime_root, "runtime root")
    if args.command == "forecast":
        result = run_forecast(root, args.engine_assessment_id)
        print(json.dumps({"forecastId": result["forecastId"], "forecastSha256": result["forecastSha256"]}))
    else:
        result = run_monitor(root, args.forecast_id, args.workspace_id, args.validation_record_sha256, args.monitor_id)
        print(json.dumps({"monitorId": result["monitorId"], "monitorSha256": result["monitorSha256"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
