"""config/policy_manifest.json is the single source of governed policy identities."""
from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

import pytest

from analytics import policy_manifest as pm
from analytics.runtime_assessment_policy import canonical_policy_sha256

ROOT = Path(__file__).resolve().parent.parent


def _normalized(path: Path) -> str:
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def test_manifest_pin_is_identical_in_python_and_typescript():
    ts = (ROOT / "lib" / "runtime" / "policy-manifest.ts").read_text(encoding="utf-8")
    match = re.search(r'POLICY_MANIFEST_SHA256 = "([0-9a-f]{64})"', ts)
    assert match, "TypeScript manifest pin not found"
    assert match.group(1) == pm.MANIFEST_SHA256 == _normalized(pm.MANIFEST_PATH)


def test_every_manifest_entry_matches_its_governed_document():
    manifest = pm.load_policy_manifest()
    for family_name, family in manifest["families"].items():
        assert family["current_version"] in family["versions"], family_name
        assert (ROOT / family["schema"]).is_file(), family_name
        for version, entry in family["versions"].items():
            keys = entry.get("document_keys", family.get("document_keys"))
            path = ROOT / entry["file"]
            document = json.loads(path.read_text(encoding="utf-8"))
            assert document[keys["version"]] == version, (family_name, version)
            assert document[keys["sha256"]] == entry["canonical_sha256"], (family_name, version)
            unhashed = {key: value for key, value in document.items() if key != keys["sha256"]}
            assert canonical_policy_sha256(unhashed) == entry["canonical_sha256"], (family_name, version)
            assert _normalized(path) == entry["document_sha256"], (family_name, version)
            registry = entry.get("candidate_registry_file")
            if registry is not None:
                assert (ROOT / registry).is_file(), (family_name, version)
                if "candidate_registry_sha256" in entry:
                    assert hashlib.sha256((ROOT / registry).read_bytes()).hexdigest() == entry["candidate_registry_sha256"]
            binding = entry.get("assessment_binding")
            if binding is not None:
                bound = manifest["families"]["assessment_policy"]["versions"][binding["version"]]
                assert document["allowedAssessmentPolicySha256"] == bound["canonical_sha256"], (family_name, version)


def test_candidate_registries_match_their_bytes():
    manifest = pm.load_policy_manifest()
    for version, entry in manifest["candidate_registries"].items():
        raw = (ROOT / entry["file"]).read_bytes()
        registry = json.loads(raw.decode("utf-8"))
        assert hashlib.sha256(raw).hexdigest() == entry["raw_sha256"], version
        assert registry["candidate_registry_version"] == entry["registry_version"] == version
        assert registry["feature_order_sha256"] == entry["feature_order_sha256"], version


def test_resolver_fails_closed_on_unknown_identity():
    with pytest.raises(pm.PolicyManifestError):
        pm.policy_entry("assessment_policy", "p9-v9")
    with pytest.raises(pm.PolicyManifestError):
        pm.policy_family("no_such_family")
    with pytest.raises(pm.PolicyManifestError):
        pm.policy_trait("assessment_policy", None, "undeclared_trait")


def test_altered_manifest_is_refused(tmp_path, monkeypatch):
    altered = tmp_path / "policy_manifest.json"
    altered.write_bytes(pm.MANIFEST_PATH.read_bytes().replace(b'"p2-v4"', b'"p2-v3"', 1))
    monkeypatch.setattr(pm, "MANIFEST_PATH", altered)
    pm.load_policy_manifest.cache_clear()
    try:
        with pytest.raises(pm.PolicyManifestError):
            pm.load_policy_manifest()
    finally:
        monkeypatch.undo()
        pm.load_policy_manifest.cache_clear()


def test_engine_documents_match_the_manifest():
    engine = pm.load_policy_manifest()["engine"]
    for kind, versions in engine["schemas"].items():
        for version, entry in versions.items():
            assert _normalized(ROOT / entry["file"]) == entry["document_sha256"], (kind, version)
            schema = json.loads((ROOT / entry["file"]).read_text(encoding="utf-8"))
            assert schema["$id"].endswith(f"/{version}"), (kind, version)
    for contract_id, record in engine["contracts"].items():
        assert record["current_version"] in record["versions"]
        for version, entry in record["versions"].items():
            document = json.loads((ROOT / entry["file"]).read_text(encoding="utf-8"))
            assert document["contract_id"] == contract_id and document["contract_version"] == version
            assert document["contract_sha256"] == entry["contract_sha256"]
            assert _normalized(ROOT / entry["file"]) == entry["document_sha256"]
            assert document["contract_schema_version"] in engine["schemas"]["contract"]
    for version, entry in engine["registries"].items():
        document = json.loads((ROOT / entry["file"]).read_text(encoding="utf-8"))
        assert document["registry_version"] == version and document["registry_sha256"] == entry["registry_sha256"]
        assert _normalized(ROOT / entry["file"]) == entry["document_sha256"]
    assert set(engine["runtime_contracts"]) <= set(engine["contracts"])


def test_engine_search_policies_match_the_manifest():
    engine = pm.load_policy_manifest()["engine"]
    assert engine["current_search_policy"] in engine["search_policies"]
    for version, entry in engine["search_policies"].items():
        document = json.loads((ROOT / entry["file"]).read_text(encoding="utf-8"))
        assert document["search_policy_version"] == version
        assert document["search_policy_sha256"] == entry["search_policy_sha256"]
        assert document["registry_version"] == entry["registry_version"] in engine["registries"]
        assert _normalized(ROOT / entry["file"]) == entry["document_sha256"]


def test_engine_contract_versions_resolve_by_version_and_fingerprint():
    current = pm.engine_contract_entry("dhaka_division_dghs_weekly")
    assert current["version"] == pm.load_policy_manifest()["engine"]["contracts"]["dhaka_division_dghs_weekly"]["current_version"]
    v1 = pm.engine_contract_entry("dhaka_division_dghs_weekly", version="dc-v1")
    assert pm.engine_contract_entry("dhaka_division_dghs_weekly", sha256=v1["contract_sha256"])["version"] == "dc-v1"
    with pytest.raises(pm.PolicyManifestError):
        pm.engine_contract_entry("dhaka_division_dghs_weekly", sha256="0" * 64)
    with pytest.raises(pm.PolicyManifestError):
        pm.engine_schema_entry("contract", "9.9")
