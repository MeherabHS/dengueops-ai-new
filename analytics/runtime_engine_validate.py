"""Contract-driven upload validation for the forecasting engine.

Every rule comes from the current governed dataset contract (dc-v2 or later): which columns to read, the
calendar and its period labels (weeks 1-53), row filters, the place, value ranges, and how much history the
engine needs (enough rolling-origin test periods for the contract's evaluation settings). The legacy validator
(runtime_validate.py) is unchanged and still serves the archived workflows.

Writes normalized canonical copies of the uploads and a schema-validated validation record. Fail-closed:
the contract and the record schema are verified against the policy manifest before anything is read.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import jsonschema

from policy_manifest import engine_contract_entry, load_policy_manifest
from runtime_context import ROOT, require_within

from engine.automl import load_search_policy, nested_plan
from engine.candidates import load_registry
from engine.contract import ContractError, dataset_sha256, governed_schema, load_contract, read_mapped_dataset
from engine.features import fold_plan
from engine.settings import evaluation

RECORD_SCHEMA_VERSION = "engine-validation-1.0"


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _issue(code: str, category: str, message: str, severity: str = "error", field: str | None = None) -> dict[str, Any]:
    return {"code": code, "category": category, "severity": severity, "message": message, **({"field": field} if field else {})}


def _normalize(raw: bytes) -> bytes:
    """UTF-8 without BOM, LF line endings. Content is otherwise kept byte for byte."""
    text = raw.decode("utf-8-sig")
    return text.replace("\r\n", "\n").replace("\r", "\n").encode("utf-8")


def _current_contract(contract_id: str):
    manifest = load_policy_manifest()
    if contract_id not in manifest["engine"]["runtime_contracts"]:
        raise ContractError("The dataset contract is not enabled for runtime uploads.")
    entry = engine_contract_entry(contract_id)
    path = ROOT / entry["file"]
    if hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest() != entry["document_sha256"]:
        raise ContractError("The dataset contract failed fingerprint verification.")
    contract = load_contract(path)
    if contract.sha256 != entry["contract_sha256"] or contract.schema_version == "1.0":
        raise ContractError("Upload validation needs a governed contract that declares its inputs (schema 2.0 or later).")
    return contract


def validate(args: argparse.Namespace) -> dict[str, Any]:
    workspace = Path(args.workspace_root).resolve()
    contract = _current_contract(args.contract_id)
    files = contract.document["input"]["files"]
    needs_climate = "climate" in files
    issues: list[dict[str, Any]] = []

    original: dict[str, bytes] = {}
    canonical: dict[str, bytes] = {}
    for role, given in (("dengue", args.dengue_input), ("climate", args.climate_input)):
        if given is None:
            original[role] = canonical[role] = b""
            continue
        source = require_within(workspace, given, f"{role} input")
        original[role] = source.read_bytes()
        try:
            if b"\x00" in original[role]:
                raise UnicodeDecodeError("utf-8", original[role], 0, 1, "NUL byte")
            canonical[role] = _normalize(original[role])
        except UnicodeDecodeError:
            issues.append(_issue(f"{role}_not_utf8_text", "file", f"The {role} file must be UTF-8 text without NUL bytes."))
            canonical[role] = b""
    if needs_climate and not original["climate"]:
        issues.append(_issue("climate_missing", "file", "This contract needs a climate file."))

    outputs = {"dengue": require_within(workspace, args.canonical_dengue_output, "canonical dengue output"),
               "climate": require_within(workspace, args.canonical_climate_output, "canonical climate output")}
    for role, path in outputs.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(canonical[role])

    frame = None
    if not issues:
        sources = {"dengue": outputs["dengue"], **({"climate": outputs["climate"]} if needs_climate else {})}
        frame, found = read_mapped_dataset(contract, sources)
        issues += [_issue(i["code"], "contract", i["message"], field=i.get("field")) for i in found]

    minimum_folds, _ = evaluation(contract)
    test_periods = 0
    tuning_possible = False
    if frame is not None:
        test_periods = len(fold_plan(frame, contract))
        if test_periods < minimum_folds:
            issues.append(_issue("insufficient_history", "eligibility",
                                 f"The engine needs at least {minimum_folds} test {contract.frequency.replace('ly', '')}s; "
                                 f"this upload gives {test_periods}. Add earlier data."))
        else:
            registry, candidates = load_registry(ROOT / engine_registry_file())
            policy = load_search_policy(ROOT / engine_search_file(), registry, candidates)
            try:
                nested_plan(fold_plan(frame, contract), policy["nested"])
                tuning_possible = True
            except ValueError:
                issues.append(_issue("tuning_search_skipped", "eligibility",
                                     "There is enough history to compare models but not to run the tuning search; "
                                     "default settings will be compared.", severity="warning"))

    errors = sum(i["severity"] == "error" for i in issues)
    status = "invalid" if errors or frame is None else "ready"
    dataset = dataset_sha256(frame) if frame is not None else _sha(canonical["dengue"] + b"\0" + canonical["climate"])
    record: dict[str, Any] = {
        "schemaVersion": RECORD_SCHEMA_VERSION,
        "workspaceId": args.workspace_id,
        "datasetId": _sha(f"{contract.sha256}:{dataset}".encode("utf-8")),
        "deploymentId": args.deployment_id,
        "workflowMode": "engine_assessment",
        "status": status,
        "createdAt": args.created_at,
        "updatedAt": _now(),
        "contract": {"id": contract.document["contract_id"], "version": contract.document["contract_version"],
                     "sha256": contract.sha256},
        "files": {"original": {"dengueSha256": _sha(original["dengue"]), "climateSha256": _sha(original["climate"])},
                  "canonical": {"dengueSha256": _sha(canonical["dengue"]), "climateSha256": _sha(canonical["climate"])}},
        "counts": {"caseRows": 0 if frame is None else int(len(frame)),
                   "climateRows": 0 if frame is None or not needs_climate else int(len(frame)),
                   "overlapWeeks": 0 if frame is None else int(len(frame)),
                   "labelledRows": max(0, (0 if frame is None else len(frame)) - contract.horizon),
                   "testPeriods": int(test_periods)},
        "eligibility": {"engineAssessment": {"eligible": status == "ready", "testPeriods": int(test_periods),
                                             "minimumTestPeriods": minimum_folds, "tuningSearchPossible": tuning_possible}},
        "issues": issues,
    }
    if frame is not None:
        record["acceptedPeriod"] = {"start": frame["period_start"].iloc[0].strftime("%Y-%m-%d"),
                                    "end": frame["period_start"].iloc[-1].strftime("%Y-%m-%d")}
    jsonschema.Draft202012Validator(governed_schema("engine_validation", "1.0"),
                                    format_checker=jsonschema.FormatChecker()).validate(record)
    output = require_within(workspace, args.validation_output, "validation output")
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".tmp")
    temporary.write_bytes((json.dumps(record, indent=2, ensure_ascii=False) + "\n").encode("utf-8"))
    temporary.replace(output)
    return record


def engine_registry_file() -> str:
    from policy_manifest import engine_registry_entry
    return engine_registry_entry()["file"]


def engine_search_file() -> str:
    from policy_manifest import engine_search_policy_entry
    return engine_search_policy_entry()["file"]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace-root", required=True)
    parser.add_argument("--workspace-id", required=True)
    parser.add_argument("--created-at", required=True)
    parser.add_argument("--contract-id", required=True)
    parser.add_argument("--deployment-id", required=True)
    parser.add_argument("--dengue-input", required=True)
    parser.add_argument("--climate-input")
    parser.add_argument("--canonical-dengue-output", required=True)
    parser.add_argument("--canonical-climate-output", required=True)
    parser.add_argument("--validation-output", required=True)
    record = validate(parser.parse_args(argv))
    print(json.dumps({"status": record["status"], "issues": len(record["issues"])}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
