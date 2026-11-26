"""Label availability follows the existing two-week policy, not optional metadata."""
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "analytics"))

from feature_engineering import (
    FEATURE_COLUMNS, _construct_feature_frame, _round_feature_frame,
    build_features, build_inference_features,
)
from runtime_assessment import build_common_fold_plan
from runtime_assessment_policy import load_and_validate_assessment_policy
from runtime_worker import run_once
from provenance import add_feature_provenance, load_compact_provenance, provenance_from_feature_frame
from tests.assessment_scope_fixtures import division_upload
from tests.test_runtime_assessment_commit import build_ready_assessment_runtime


def reject_nonfinite(value):
    raise AssertionError(f"Non-standard JSON number: {value}")


class FeatureLabelEligibilityTests(unittest.TestCase):
    def setUp(self):
        self.cases = ROOT / "data/dengue_cases.csv"
        self.climate = ROOT / "data/climate_data.csv"
        frame, _ = _construct_feature_frame(self.cases, self.climate)
        self.complete = frame.dropna().iloc[:3].reset_index(drop=True)

    def build_mock_frame(self, frame):
        with patch("feature_engineering._construct_feature_frame", return_value=(frame, len(frame))):
            return build_features(self.cases, self.climate, output_path=None)[0]

    def test_missing_deaths_and_other_base_values_do_not_remove_labels(self):
        frame = self.complete.copy()
        frame.loc[0, "deaths"] = np.nan
        frame.loc[1, "rainfall_mm"] = np.nan
        result = self.build_mock_frame(frame)
        self.assertEqual(len(result), 3)
        self.assertTrue(pd.isna(result.loc[0, "deaths"]))
        self.assertTrue(pd.isna(result.loc[1, "rainfall_mm"]))

    def test_auxiliary_one_week_target_is_not_an_eligibility_condition(self):
        frame = self.complete.copy()
        frame.loc[0, "target_cases_next_1w"] = np.nan
        result = self.build_mock_frame(frame)
        self.assertEqual(len(result), 3)
        self.assertTrue(pd.isna(result.loc[0, "target_cases_next_1w"]))

    def test_every_required_feature_and_two_week_target_excludes_missing_rows(self):
        for column in FEATURE_COLUMNS + ["target_cases_next_2w"]:
            with self.subTest(column=column):
                frame = self.complete.copy()
                frame.loc[0, column] = np.nan
                result = self.build_mock_frame(frame)
                self.assertEqual(len(result), 2)
                self.assertEqual(result.epi_week.tolist(), frame.epi_week.iloc[1:].tolist())

    def test_inference_requires_features_without_deaths_or_future_targets(self):
        frame = self.complete.copy()
        frame["deaths"] = np.nan
        frame["target_cases_next_1w"] = np.nan
        frame["target_cases_next_2w"] = np.nan
        frame.loc[0, FEATURE_COLUMNS[0]] = np.nan
        with patch("feature_engineering._construct_feature_frame", return_value=(frame, len(frame))):
            result = build_inference_features(self.cases, self.climate)
        self.assertEqual(len(result), 2)
        self.assertTrue(result.deaths.isna().all())

    def test_complete_synthetic_frame_is_identical_to_previous_blanket_filter(self):
        frame, raw_count = _construct_feature_frame(self.cases, self.climate)
        expected = _round_feature_frame(frame.dropna().reset_index(drop=True))
        expected = add_feature_provenance(expected, load_compact_provenance())
        actual, actual_raw_count = build_features(self.cases, self.climate, output_path=None)
        self.assertEqual(actual_raw_count, raw_count)
        pd.testing.assert_frame_equal(actual, expected, check_exact=True)

    def test_nullable_deaths_do_not_leak_into_provenance_cards_or_dashboard_json(self):
        from deployment_profiles import load_deployment_profile
        from forecast_model import build_model_card
        from dashboard_exporter import build_chart_data, build_dashboard_summary

        def artifact(name):
            return json.loads((ROOT / "data" / f"{name}.json").read_text())

        training, _ = build_features(self.cases, self.climate, output_path=None)
        training["deaths"] = np.nan
        provenance = provenance_from_feature_frame(training)
        self.assertEqual(provenance, load_compact_provenance())
        validation = artifact("validation_metrics")
        rolling = artifact("rolling_validation")
        comparison = artifact("candidate_model_comparison")
        selected = artifact("selected_model_explainability")
        digest = "a" * 64  # Serialization test only; no publication or authorization.
        card = build_model_card(
            load_deployment_profile("dhaka_south"), provenance, validation, training,
            artifact("model_explainability"), digest, rolling, digest, comparison, digest,
            selected, digest, digest, artifact("forecast_uncertainty"), digest,
        )
        forecast, directives = artifact("forecast_output"), artifact("directives")
        summary = build_dashboard_summary(forecast, validation, directives, card,
                                          candidate_comparison=comparison)
        cases, climate = pd.read_csv(self.cases), pd.read_csv(self.climate)
        before = build_chart_data(forecast, validation, directives, cases, climate)
        cases["deaths"] = np.nan
        after = build_chart_data(forecast, validation, directives, cases, climate)
        self.assertEqual(before["case_trend"], after["case_trend"])
        for value in (provenance, card, summary, after):
            serialized = json.dumps(value, allow_nan=False)
            self.assertNotIn('"deaths":', serialized)
        self.assertTrue(training.deaths.isna().all())

    def test_division_missing_deaths_validation_execution_and_json_agree(self):
        # Generated contract values, not empirical DGHS performance evidence.
        cases, climate = division_upload(249, missing_compilation_deaths=True)
        self.assertEqual(pd.read_csv(io.BytesIO(cases)).deaths.isna().sum(), 104)
        with tempfile.TemporaryDirectory() as directory:
            runtime, workspace, pending, job = build_ready_assessment_runtime(
                Path(directory), assessment_policy_version="p2-v4",
                dengue_bytes=cases, climate_bytes=climate,
            )
            validation = json.loads((workspace / "metadata/validation.json").read_text())
            frame, _ = build_features(workspace / "inputs/canonical/dengue_cases.csv",
                                      workspace / "inputs/canonical/climate_data.csv", output_path=None)
            self.assertEqual(validation["counts"]["labelledRows"], 242)
            self.assertEqual(len(frame), validation["counts"]["labelledRows"])
            policy, _ = load_and_validate_assessment_policy("dhaka_south", "p2-v4")
            plan, _ = build_common_fold_plan(frame, policy)
            self.assertEqual(len(plan), 68)
            self.assertEqual(frame.deaths.isna().sum(), 99)
            self.assertTrue(run_once(runtime, "missing-deaths-regression-worker"))
            failed = runtime / "jobs/failed" / pending.name
            self.assertTrue((runtime / "jobs/completed" / pending.name).exists(),
                            failed.read_text() if failed.exists() else "Missing completed job")
            package = runtime / "assessments" / job["assessmentId"]
            published = pd.read_csv(package / "artifacts/model_features.csv")
            pd.testing.assert_frame_equal(frame, published, check_dtype=False)
            self.assertEqual(published.deaths.isna().sum(), 99)
            for path in package.rglob("*.json"):
                json.loads(path.read_text(), parse_constant=reject_nonfinite)
            rolling = json.loads((package / "artifacts/rolling_validation.json").read_text())
            summary = json.loads((package / "artifacts/assessment_summary.json").read_text())
            self.assertEqual(rolling["labelledRows"], len(frame))
            self.assertEqual(summary["labelledRows"], len(frame))
            self.assertEqual(rolling["plannedFoldCount"], 68)
            self.assertEqual(len(rolling["folds"]), 68)
            self.assertEqual(rolling["selectedValidationEndIndex"], len(frame) - 1)


if __name__ == "__main__":
    unittest.main()
