"""Strict loading for current governed descriptive degradation evidence."""
from __future__ import annotations

import hashlib
import json
from typing import Any, Mapping

from jsonschema import Draft202012Validator, FormatChecker

from runtime_context import ROOT
from policy_manifest import policy_sha256

POLICY_ID = "RUNTIME.MODEL_DEGRADATION.EVIDENCE"
POLICY_VERSION = "p2-v3"
POLICY_SHA = policy_sha256("model_degradation_evidence_policy", "p2-v3")
MONITORING_SHA = policy_sha256("forecast_outcome_policy", "p2-v3")
PREVIOUS_POLICY_SHA = policy_sha256("model_degradation_evidence_policy", "p2-v2")
PREVIOUS_MONITORING_SHA = policy_sha256("forecast_outcome_policy", "p2-v2")
HISTORICAL_POLICY_SHA = policy_sha256("model_degradation_evidence_policy", "p2-v1")
HISTORICAL_MONITORING_SHA = policy_sha256("forecast_outcome_policy", "p2-v1")


class ModelDegradationPolicyError(ValueError):
    pass


def canonical_policy_sha256(value: Mapping[str, Any]) -> str:
    content = dict(value); content.pop("policy_sha256", None)
    return hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()).hexdigest()


def load_and_validate_model_degradation_policy(deployment_id: str = "dhaka_south", schema_version: str = "2.0", policy_version: str = POLICY_VERSION, policy_sha256: str | None = None) -> tuple[dict[str, Any], str]:
    current=(deployment_id,schema_version,policy_version)==("dhaka_south","2.0",POLICY_VERSION)
    previous=(deployment_id,schema_version,policy_version)==("dhaka_south","2.0","p2-v2")
    historical=(deployment_id,schema_version,policy_version)==("dhaka_south","1.0","p2-v1")
    if not current and not previous and not historical:
        raise ModelDegradationPolicyError("Unknown model-degradation policy identity.")
    path = ROOT / "config/deployments/dhaka_south" / ("model_degradation_evidence_policy.json" if current else "model_degradation_evidence_policy_p2-v2.json" if previous else "model_degradation_evidence_policy_p2-v1.json")
    schema_path = ROOT / "config/runtime_model_degradation_evidence_policy.schema.json"
    try:
        policy = json.loads(path.read_text(encoding="utf-8")); schema = json.loads(schema_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise ModelDegradationPolicyError("Model-degradation policy cannot be read.") from exc
    errors = sorted(Draft202012Validator(schema, format_checker=FormatChecker()).iter_errors(policy), key=lambda error:list(error.path))
    digest = canonical_policy_sha256(policy)
    expected_policy_sha=POLICY_SHA if current else PREVIOUS_POLICY_SHA if previous else HISTORICAL_POLICY_SHA
    expected_monitoring = {"policy_id":"RUNTIME.FORECAST_OUTCOME.MONITORING","policy_version":POLICY_VERSION,"policy_sha256":MONITORING_SHA,"schema_version":"2.1"} if current else {"policy_id":"RUNTIME.FORECAST_OUTCOME.MONITORING","policy_version":"p2-v2","policy_sha256":PREVIOUS_MONITORING_SHA,"schema_version":"2.1"} if previous else {"policy_id":"RUNTIME.FORECAST_OUTCOME.MONITORING","policy_version":"p2-v1","policy_sha256":HISTORICAL_MONITORING_SHA}
    if errors or digest != expected_policy_sha or policy.get("policy_sha256") != expected_policy_sha or policy_sha256 not in (None, expected_policy_sha):
        raise ModelDegradationPolicyError("Model-degradation policy schema or hash is invalid.")
    expected_identity=("2.0",POLICY_ID,POLICY_VERSION,"active",deployment_id) if current else ("2.0",POLICY_ID,"p2-v2","active",deployment_id) if previous else ("1.0",POLICY_ID,"p2-v1","active",deployment_id)
    if (policy.get("schema_version"), policy.get("policy_id"), policy.get("policy_version"), policy.get("policy_status"), policy.get("deployment_id")) != expected_identity:
        raise ModelDegradationPolicyError("Model-degradation policy identity is invalid.")
    if policy.get("accepted_monitoring_policy") != expected_monitoring or policy.get("degradationThresholdStatus") != "not_governed" or policy.get("degradationThresholds") is not None:
        raise ModelDegradationPolicyError("Model-degradation governance boundary is invalid.")
    window = policy.get("monitoring_window", {})
    if window.get("windowOutcomeCount") is not None or window.get("windowSampleGovernanceStatus") != "not_governed" or policy.get("materialWorseningClassificationAllowed") is not False or policy.get("lifecycleRecommendationAllowed") is not False or policy.get("statisticalSufficiencyStatus") != "not_governed" or (current and policy.get("lifecycleActionProduced") is not False):
        raise ModelDegradationPolicyError("Classification, numerical windows, and lifecycle actions are not governed.")
    if (current or previous) and policy.get("accepted_source_families") != ["quick_forecast_p1","quick_forecast_p2","approved_forecast_p1","approved_forecast_p2"]:
        raise ModelDegradationPolicyError("Current monitoring source-family contract is invalid.")
    return policy, digest
