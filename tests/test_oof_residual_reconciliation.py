"""Keep governed raw calibration residuals separate from published-point errors."""
import copy
import io
import json
import sys
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "analytics"))

import runtime_assessment
from prediction_interval import (
    PredictionIntervalError, _candidate_residuals, build_assessment_calibration,
    load_and_validate_uncertainty_policy,
)
from runtime_assessment_evidence import (
    AssessmentEvidenceError, aggregate_candidate, prediction_evidence, validate_prediction_record,
)
from tests.test_prediction_interval import folds, scientific


class OOFResidualReconciliationTests(unittest.TestCase):
    def negative_fold(self):
        return {
            "foldId": "negative-ridge", "forecastOrigin": "2026-W01",
            "targetPeriod": "2026-W03", "actualTarget": 104.0,
            "predictions": [prediction_evidence("ridge_regression", 104.0, -1.3, 0.0, [],
                output_domain_rule="preserve_raw_and_clip_published_at_zero")],
        }

    def test_negative_output_uses_published_error_and_governed_raw_residual(self):
        policy, _ = load_and_validate_uncertainty_policy()
        self.assertEqual(policy["residual_definition"], "absolute_actual_minus_raw_prediction")
        fold = self.negative_fold()
        prediction = fold["predictions"][0]
        validate_prediction_record("ridge_regression", 104.0, prediction)
        self.assertEqual(prediction["publishedPrediction"], 0.0)
        self.assertTrue(prediction["clippingApplied"])
        self.assertEqual(prediction["absoluteError"], 104.0)
        self.assertEqual(aggregate_candidate([prediction], [104.0])["mae"], 104.0)
        self.assertAlmostEqual(_candidate_residuals([fold], "ridge_regression")[0]["absoluteResidual"], 105.3)

    def test_negative_output_completes_candidate_calibration(self):
        policy, digest = load_and_validate_uncertainty_policy()
        source = folds()
        source[0] = self.negative_fold()
        for fold in source[1:]:
            fold["predictions"] = [prediction_evidence("ridge_regression", fold["actualTarget"],
                                                        fold["actualTarget"] - 1, 0.0, [])]
        evidence = build_assessment_calibration(source, ["ridge_regression"], scientific(), policy, digest)
        result = evidence["candidateCalibrations"][0]
        self.assertEqual(result["status"], "available")
        self.assertEqual(result["sampleCount"], 10)
        self.assertAlmostEqual(result["absoluteResidualQuantile"], 105.3)

    def test_tampered_error_is_rejected_even_if_it_equals_raw_residual(self):
        fold = self.negative_fold()
        fold["predictions"][0]["absoluteError"] = 105.3
        with self.assertRaisesRegex(PredictionIntervalError, "OOF residual does not reconcile"):
            _candidate_residuals([fold], "ridge_regression")

    def test_tampered_clipping_and_nonfinite_publication_are_rejected(self):
        for field, value in (("publishedPrediction", 1.0), ("publishedPrediction", float("nan")),
                             ("clippingApplied", False)):
            with self.subTest(field=field, value=value):
                fold = self.negative_fold()
                fold["predictions"][0][field] = value
                with self.assertRaises(PredictionIntervalError):
                    _candidate_residuals([fold], "ridge_regression")
                with self.assertRaises(AssessmentEvidenceError):
                    validate_prediction_record("ridge_regression", 104.0, fold["predictions"][0])

    def test_nonnegative_residual_records_are_exactly_unchanged(self):
        source = folds()
        expected = [{
            "foldId": fold["foldId"], "forecastOrigin": fold["forecastOrigin"],
            "targetPeriod": fold["targetPeriod"], "actualTarget": fold["actualTarget"],
            "rawPrediction": fold["predictions"][0]["rawPrediction"],
            "absoluteResidual": abs(fold["actualTarget"] - fold["predictions"][0]["rawPrediction"]),
        } for fold in source]
        original = copy.deepcopy(source)
        self.assertEqual(_candidate_residuals(source, "candidate_a"), expected)
        self.assertEqual(source, original)

    def test_failure_keeps_json_contract_then_emits_full_traceback(self):
        stream = io.StringIO()
        args = ["runtime_assessment.py", "--runtime-root", "unused", "--job-record", "unused",
                "--workspace", "unused", "--staging", "unused"]
        with patch.object(sys, "argv", args), patch.object(runtime_assessment, "execute",
                side_effect=PredictionIntervalError("diagnostic failure")), redirect_stderr(stream):
            self.assertEqual(runtime_assessment.main(), 1)
        lines = stream.getvalue().splitlines()
        self.assertEqual(json.loads(lines[0]), {
            "ok": False, "code": "runtime_assessment_failed", "message": "diagnostic failure",
        })
        self.assertEqual(lines[1], "Traceback (most recent call last):")
        self.assertIn("prediction_interval.PredictionIntervalError: diagnostic failure", lines[-1])


if __name__ == "__main__":
    unittest.main()
