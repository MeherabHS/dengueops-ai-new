"""Resolver for config/policy_manifest.json, the single source of governed policy identities.

The manifest replaces version literals and hash constants scattered through the code.
Its own normalized SHA-256 is pinned here (and in lib/runtime/policy-manifest.ts), so
editing a policy document together with its manifest entry still fails closed.
"""
from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Mapping

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "config" / "policy_manifest.json"
MANIFEST_SHA256 = "b5dce9e2d2597ba9a43f4a07663280f482d857208abb50bf1aea220b7f56b3e4"


class PolicyManifestError(ValueError):
    """Raised when the manifest is missing, altered, or lacks the requested identity."""


def manifest_document_sha256(raw: bytes) -> str:
    return hashlib.sha256(raw.replace(b"\r\n", b"\n")).hexdigest()


@lru_cache(maxsize=1)
def load_policy_manifest() -> Mapping[str, Any]:
    try:
        raw = MANIFEST_PATH.read_bytes()
        manifest = json.loads(raw.decode("utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise PolicyManifestError("The policy manifest is not valid UTF-8 JSON.") from exc
    if manifest_document_sha256(raw) != MANIFEST_SHA256:
        raise PolicyManifestError("The policy manifest identity failed verification.")
    return manifest


def policy_family(family: str) -> Mapping[str, Any]:
    families = load_policy_manifest().get("families", {})
    if family not in families:
        raise PolicyManifestError(f"Unknown governed policy family: {family}.")
    return families[family]


def policy_versions(family: str) -> tuple[str, ...]:
    return tuple(policy_family(family)["versions"])


def policy_entry(family: str, version: str | None = None) -> Mapping[str, Any]:
    """Return the manifest entry for a version; None resolves to the current version."""
    record = policy_family(family)
    resolved = record["current_version"] if version is None else version
    versions = record["versions"]
    if resolved not in versions:
        raise PolicyManifestError(f"Unsupported {family} version.")
    return {"version": resolved, **versions[resolved]}


def policy_trait(family: str, version: str | None, trait: str) -> Any:
    traits = policy_entry(family, version)["traits"]
    if trait not in traits:
        raise PolicyManifestError(f"Undeclared {family} trait: {trait}.")
    return traits[trait]


def decision_identity(entry_version: str, assessment_policy_id: str, decision_policy_id: str) -> tuple[Any, ...]:
    """The seven-field identity a committed decision must carry for a decision-policy version."""
    entry = policy_entry("decision_policy", entry_version)
    binding = entry["assessment_binding"]
    assessment = policy_entry("assessment_policy", binding["version"])
    return (binding["schema_version"], assessment_policy_id, binding["version"], assessment["canonical_sha256"],
            decision_policy_id, entry_version, entry["canonical_sha256"])


def resolve_forecast_authorizing_decision(
    identity: tuple[Any, ...], assessment_policy_id: str, decision_policy_id: str,
) -> Mapping[str, Any] | None:
    """Return the decision-policy entry whose identity matches exactly and which may authorize a forecast."""
    for version in policy_versions("decision_policy"):
        entry = policy_entry("decision_policy", version)
        if entry["traits"].get("forecast_authorizing") is not True:
            continue
        if identity == decision_identity(version, assessment_policy_id, decision_policy_id):
            return entry
    return None


def policy_identity(family: str, version: str) -> tuple[str, str, str]:
    """(policyId, policyVersion, canonical SHA-256) of a governed policy version."""
    return (policy_family(family)["policy_id"], version, policy_entry(family, version)["canonical_sha256"])


def policy_sha256(family: str, version: str) -> str:
    return policy_entry(family, version)["canonical_sha256"]


def candidate_registry(version: str) -> Mapping[str, Any]:
    registries = load_policy_manifest().get("candidate_registries", {})
    if version not in registries:
        raise PolicyManifestError("Unknown candidate registry version.")
    return registries[version]


def candidate_registry_sha256(version: str) -> str:
    return candidate_registry(version)["raw_sha256"]


def engine_schema_entry(kind: str, version: str) -> Mapping[str, Any]:
    """Schema file and fingerprint for an engine document kind at a schema version."""
    schemas = load_policy_manifest().get("engine", {}).get("schemas", {})
    if kind not in schemas or version not in schemas[kind]:
        raise PolicyManifestError("Unknown engine schema kind or version.")
    return schemas[kind][version]


def engine_contract_entry(contract_id: str, version: str | None = None, sha256: str | None = None) -> Mapping[str, Any]:
    """A governed contract version: the current one, a named version, or the version with a given fingerprint.

    Earlier versions stay listed, so evidence recorded under them remains verifiable."""
    contracts = load_policy_manifest().get("engine", {}).get("contracts", {})
    if contract_id not in contracts:
        raise PolicyManifestError("Unknown engine dataset contract.")
    record = contracts[contract_id]
    versions = record.get("versions", {})
    if sha256 is not None:
        matches = [v for v, entry in versions.items() if entry.get("contract_sha256") == sha256]
        if len(matches) != 1:
            raise PolicyManifestError("No governed version of this contract has that fingerprint.")
        resolved = matches[0]
    else:
        resolved = record.get("current_version") if version is None else version
    if resolved not in versions:
        raise PolicyManifestError("Unknown engine dataset contract version.")
    return {"contract_id": contract_id, "version": resolved, **versions[resolved]}


def engine_registry_entry(version: str | None = None) -> Mapping[str, Any]:
    engine = load_policy_manifest().get("engine", {})
    resolved = engine.get("current_registry") if version is None else version
    if resolved not in engine.get("registries", {}):
        raise PolicyManifestError("Unknown engine registry version.")
    return {"version": resolved, **engine["registries"][resolved]}


def engine_search_policy_entry(version: str | None = None) -> Mapping[str, Any]:
    engine = load_policy_manifest().get("engine", {})
    resolved = engine.get("current_search_policy") if version is None else version
    if resolved not in engine.get("search_policies", {}):
        raise PolicyManifestError("Unknown engine search policy version.")
    return {"version": resolved, **engine["search_policies"][resolved]}
