import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "analytics"))

from runtime_assessment_policy import load_and_validate_assessment_policy, canonical_policy_sha256
from runtime_portfolio_benchmark import RuntimePortfolioBenchmarkError, verify_source_assessment
from runtime_worker import run_once, dispatch_downstream
from evidence_registry import validate_evidence_registry
from runtime_governed_monitoring import RuntimeGovernedMonitoringError, _verified_assessment, _latest_reassessment
from tests.assessment_scope_fixtures import division_upload, replace_row
from tests.test_runtime_assessment_commit import build_ready_assessment_runtime
from tests.test_runtime_input_validation import run_validation


class AssessmentP2V4Tests(unittest.TestCase):
    def test_scope_evidence_uses_existing_format_without_changing_profile_bindings(self):
        import hashlib
        registry = json.loads((ROOT / "config/deployments/dhaka_south/assessment_scope_evidence.json").read_text())
        validate_evidence_registry(registry)
        record = registry["evidence"][0]
        self.assertEqual(record["formula_ids_supported"], [])
        self.assertEqual(record["verification_status"], "unverified")
        self.assertIn("decisions/forecasting not enabled", record["findings_summary"])
        self.assertEqual(record["content_sha256"], hashlib.sha256((ROOT / record["document_location"]).read_bytes()).hexdigest())
        profile = json.loads((ROOT / "config/deployments/dhaka_south/profile.json").read_text())
        self.assertEqual(profile["evidence_registry_sha256"], hashlib.sha256((ROOT / "config/evidence_registry.json").read_bytes()).hexdigest())

    def test_current_scope_and_archive_preserve_rules_and_identities(self):
        current, digest = load_and_validate_assessment_policy("dhaka_south")
        archived, archived_digest = load_and_validate_assessment_policy("dhaka_south", "p2-v3")
        self.assertEqual(current["policy_version"], "p2-v4")
        self.assertEqual(load_and_validate_assessment_policy("dhaka_south", "p2-v4"), (current, digest))
        self.assertEqual(archived_digest, "16856b96ea22f378fd619e0485ce3448c7d676250b9025625d2551724f05f1e7")
        self.assertEqual(digest, canonical_policy_sha256(current))
        for key in ("fold_policy", "candidate_registry", "candidate_eligibility_policy", "comparison_policy",
                    "recommendation_policy", "input_contract", "feature_contract", "approval_requirement", "decision_compatibility"):
            self.assertEqual(current[key], archived[key], key)
        self.assertEqual(current["geography_scope"]["id"], "BGD-DHAKA-DIVISION")
        for key in ("limitations", "prohibited_claims"):
            self.assertGreaterEqual(len(current[key]), 5)

    def test_active_policy_accepts_division_with_primary_and_secondary_sources(self):
        with tempfile.TemporaryDirectory() as directory:
            process, result = run_validation(Path(directory), *division_upload(), policy_version=None)
        self.assertEqual(process.returncode, 0, process.stdout + process.stderr)
        self.assertTrue(result["eligibility"]["assessDataset"]["eligible"])
        self.assertEqual(result["eligibility"]["assessDataset"]["policyVersion"], "p2-v4")
        self.assertFalse(result["eligibility"]["assessDataset"]["approvalEnabled"])
        self.assertFalse(result["eligibility"]["quickForecast"]["eligible"])
        self.assertEqual(result["datasetIdentity"]["geography"]["geography_id"], "BGD-DHAKA-DIVISION")

    def test_active_policy_rejects_each_disallowed_row_and_aggregation(self):
        for domain in (0, 1):
            for field, value in (("is_approximated", "true"), ("source_type", "synthetic_benchmark"),
                                 ("source_type", "unknown"), ("source_type", "")):
                with self.subTest(domain=domain, field=field, value=value), tempfile.TemporaryDirectory() as directory:
                    upload = list(division_upload())
                    upload[domain] = replace_row(upload[domain], field, value)
                    process, result = run_validation(Path(directory), *upload, policy_version=None)
                    self.assertEqual(process.returncode, 0, process.stdout + process.stderr)
                    self.assertFalse(result["eligibility"]["assessDataset"]["eligible"])
                    self.assertIn("source_scope_mismatch", result["eligibility"]["assessDataset"]["reasonCodes"])
        with tempfile.TemporaryDirectory() as directory:
            cases, climate = division_upload()
            process, result = run_validation(Path(directory), cases,
                replace_row(climate, "aggregation_method", "simulated_weekly_benchmark"), policy_version=None)
            self.assertEqual(process.returncode, 0, process.stdout + process.stderr)
            self.assertFalse(result["eligibility"]["assessDataset"]["eligible"])

    def test_p2_v4_rejects_dhaka_south_and_p2_v3_still_accepts_synthetic(self):
        cases = (ROOT / "data/dengue_cases.csv").read_bytes()
        climate = (ROOT / "data/climate_data.csv").read_bytes()
        for version, expected in ((None, False), ("p2-v3", True)):
            with self.subTest(version=version), tempfile.TemporaryDirectory() as directory:
                process, result = run_validation(Path(directory), cases, climate, policy_version=version)
                self.assertEqual(process.returncode, 0, process.stdout + process.stderr)
                self.assertEqual(result["eligibility"]["assessDataset"]["eligible"], expected)
                if not expected:
                    self.assertIn("geography_mismatch", result["eligibility"]["assessDataset"]["reasonCodes"])
        cases, climate = division_upload()
        for version in (None, "p2-v3"):
            # Valid real sources with city geography isolate the geography guard.
            city_upload = [data.replace(b"division,BGD-DHAKA-DIVISION,Dhaka Division", b"city,BGD-DHAKA-SOUTH,Dhaka South") for data in (cases, climate)]
            with self.subTest(city_scope=version), tempfile.TemporaryDirectory() as directory:
                _, result = run_validation(Path(directory), *city_upload, policy_version=version)
                self.assertFalse(result["eligibility"]["assessDataset"]["eligible"])

    def test_worker_commits_phase_two_evidence_without_downstream_authority(self):
        with tempfile.TemporaryDirectory() as directory:
            cases, climate = division_upload()
            runtime, _, pending, job = build_ready_assessment_runtime(Path(directory),
                assessment_policy_version="p2-v4", dengue_bytes=cases, climate_bytes=climate)
            self.assertTrue(run_once(runtime, "p2-v4-test-worker"))
            failed = runtime / "jobs/failed" / pending.name
            self.assertTrue((runtime / "jobs/completed" / pending.name).exists(), failed.read_text() if failed.exists() else "")
            package = runtime / "assessments" / job["assessmentId"]
            summary = json.loads((package / "artifacts/assessment_summary.json").read_text())
            rolling = json.loads((package / "artifacts/rolling_validation.json").read_text())
            self.assertEqual(rolling["assessmentPolicy"]["policyVersion"], "p2-v4")
            self.assertEqual(len(rolling["candidateIds"]), 11)
            self.assertEqual(rolling["plannedFoldCount"], 67)
            self.assertEqual(rolling["foldPolicy"]["targetPurgeRows"], 2)
            self.assertFalse(summary["approvalEnabled"])
            self.assertIn("Real retrospective DGHS", " ".join(summary["limitations"]))
            self.assertNotIn("synthetic-benchmark-compatible", " ".join(summary["limitations"]))
            self.assertEqual(summary["decisionCompatibilityStatus"], "phase2_decision_policy_not_yet_available")
            self.assertEqual(list((runtime / "deployments").rglob("latest*.json")), [])
            with patch("runtime_portfolio_benchmark._reject_temporary"):
                with self.assertRaisesRegex(RuntimePortfolioBenchmarkError, "policy authority mismatch"):
                    verify_source_assessment(package)
            self.assertEqual(dispatch_downstream(runtime, job), {})
            with self.assertRaisesRegex(RuntimeGovernedMonitoringError, "outside synthetic monitoring authority"):
                _verified_assessment(runtime, job["assessmentId"])
            self.assertIsNone(_latest_reassessment(runtime, {
                "commit": {"assessmentId": "00000000-0000-4000-8000-000000000000", "committedAt": "1970-01-01T00:00:00Z"}
            }))


if __name__ == "__main__":
    unittest.main()
