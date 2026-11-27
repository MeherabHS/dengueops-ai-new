import hashlib
import json
import unittest
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]


class DecisionPolicyTests(unittest.TestCase):
    def test_active_phase_two_policy_hash_scope_and_prohibitions(self):
        policy = json.loads((ROOT / "config/deployments/dhaka_south/decision_policy.json").read_text())
        schema = json.loads((ROOT / "config/runtime_decision_policy.schema.json").read_text())
        Draft202012Validator(schema).validate(policy)
        expected = policy.pop("policySha256")
        digest = hashlib.sha256(json.dumps(policy, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
        self.assertEqual(digest, expected)
        self.assertEqual((policy["schemaVersion"], policy["policyVersion"]), ("2.0", "p2-v3"))
        self.assertEqual(policy["allowedAssessmentPolicyVersion"], "p2-v3")
        self.assertEqual(policy["allowedDecisions"], ["approve_technical_winner", "approve_eligible_non_winner"])
        self.assertEqual(policy["allowedCandidateStatuses"], ["technical_winner", "eligible_non_winner"])
        self.assertEqual(policy["decisionScope"], "one_run")
        self.assertFalse(policy["deploymentWideAdoptionAllowed"])

    def test_archived_p2_v1_decision_policy_remains_valid(self):
        path = ROOT / "config/deployments/dhaka_south/decision_policy_p2-v1.json"
        raw = path.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), "6ebde8d161c67ad1a4b31d79363d06093266ff48813c3771dfa3dc7da11723f1")
        policy = json.loads(raw)
        self.assertEqual((policy["schemaVersion"], policy["policyVersion"]), ("2.0", "p2-v1"))

    def test_archived_phase_one_policy_bytes_and_canonical_identity_are_unchanged(self):
        path = ROOT / "config/deployments/dhaka_south/decision_policy_p1.4d-3-e-v1.json"
        raw = path.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), "b481ca775fd1c1927d87fa2e463bf93d199ffbe5e7977346b665a2363b64f875")
        policy = json.loads(raw)
        self.assertEqual((policy["policyId"], policy["policyVersion"], policy["policySha256"]),
                         ("RUNTIME.INTERNAL_ONE_RUN_MODEL_DECISION", "p1.4d-3-e-v1",
                          "8fece340b85951d3bee8b037c4ac79ae82636ee371a934e9371bcb4a633491a4"))
        Draft202012Validator(json.loads((ROOT / "config/runtime_decision_policy.schema.json").read_text())).validate(policy)

    def test_loader_routes_only_immutable_phase_one_and_phase_two_identities(self):
        # Routing moved to the hashed policy manifest (Phase 2): the loader may only
        # resolve a decision policy through an exact manifest assessment binding.
        source = (ROOT / "lib/runtime/decision-policy.ts").read_text()
        self.assertIn('policyFamily(repositoryRoot, "decision_policy")', source)
        self.assertIn("assessment.policySha256 === assessmentFamily.versions[bound.version].canonical_sha256", source)
        self.assertIn("decision_policy_mismatch", source)
        self.assertNotIn("fallback", source.lower())
        manifest = json.loads((ROOT / "config/policy_manifest.json").read_text(encoding="utf-8"))
        decisions = manifest["families"]["decision_policy"]["versions"]
        assessments = manifest["families"]["assessment_policy"]["versions"]
        self.assertEqual(decisions["p1.4d-3-e-v1"]["file"], "config/deployments/dhaka_south/decision_policy_p1.4d-3-e-v1.json")
        self.assertEqual(decisions["p1.4d-3-e-v1"]["assessment_binding"], {"version": "p1.4d-1-v1", "schema_version": "1.0"})
        self.assertEqual(assessments["p1.4d-1-v1"]["canonical_sha256"], "dbf9d4cc4713bbb9d114b2dab916d0f20b3004ac14b37ca663c3caecefcea0af")
        self.assertEqual(decisions["p2-v1"]["assessment_binding"], {"version": "p2-v1", "schema_version": "2.0"})
        self.assertEqual(assessments["p2-v1"]["canonical_sha256"], "04c620ebe42526a74f1fe7054e3281df36bb587b363c027a3a675a86ee70efff")
        self.assertEqual(decisions["p2-v3"]["file"], "config/deployments/dhaka_south/decision_policy.json")
        bindings = [entry["assessment_binding"]["version"] for entry in decisions.values()]
        self.assertEqual(len(bindings), len(set(bindings)), "each assessment version must route to exactly one decision policy")


if __name__ == "__main__":
    unittest.main()
