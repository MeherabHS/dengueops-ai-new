"""Phase S: every formula and engine method has an explicit, honest scientific-basis classification.

Owner rule (2026-11-27): only established or validated methods; nothing is invented. These checks make
that rule executable: a formula or method cannot be added without a classification, and anything
without a validated basis is barred from scientific claims.
"""

from __future__ import annotations

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BASIS = json.loads((ROOT / "config" / "scientific_basis_registry.json").read_text(encoding="utf-8"))
FORMULAS = json.loads((ROOT / "config" / "formulas.json").read_text(encoding="utf-8"))["formulas"]
ENTRIES = {entry["id"]: entry for entry in BASIS["entries"]}


class ScientificBasisRegistryTests(unittest.TestCase):
    def test_entries_are_unique_and_well_formed(self):
        self.assertEqual(len(ENTRIES), len(BASIS["entries"]), "duplicate basis ids")
        classes = set(BASIS["evidenceClasses"])
        for entry in BASIS["entries"]:
            self.assertIn(entry["evidenceClass"], classes, entry["id"])
            self.assertIn(entry["kind"], {"formula", "method"}, entry["id"])
            self.assertTrue(entry["basis"].strip(), entry["id"])
            self.assertIn(entry["verification"], {"not_required", "not_applicable", "web_summary_only", "full_text_verified"}, entry["id"])

    def test_every_formula_in_the_registry_is_classified(self):
        formula_ids = {formula["formula_id"] for formula in FORMULAS}
        classified = {entry_id for entry_id, entry in ENTRIES.items() if entry["kind"] == "formula"}
        self.assertEqual(formula_ids - classified, set(), "formulas without a scientific-basis classification")
        self.assertEqual(classified - formula_ids, set(), "basis entries for formulas that do not exist")

    def test_claims_are_allowed_only_with_a_validated_basis(self):
        for entry in BASIS["entries"]:
            validated = entry["evidenceClass"] in {"standard_method", "peer_reviewed"}
            self.assertEqual(entry["scientificClaimsAllowed"], validated, entry["id"])
            if entry["evidenceClass"] == "peer_reviewed":
                self.assertTrue(entry["sources"], f"{entry['id']} is peer_reviewed but cites nothing")

    def test_formula_registry_missing_evidence_is_never_upgraded_silently(self):
        # A formula whose own registry status is 'missing' may only be upgraded here when a source is cited.
        for formula in FORMULAS:
            entry = ENTRIES[formula["formula_id"]]
            if formula.get("evidence_status") == "missing" and entry["scientificClaimsAllowed"]:
                self.assertTrue(entry["sources"], f"{formula['formula_id']} upgraded from 'missing' without a source")

    def test_institutionally_gated_formulas_stay_out_of_scientific_claims(self):
        for formula in FORMULAS:
            if formula.get("institutional_approval_required") and formula.get("approval_status") != "approved":
                self.assertFalse(ENTRIES[formula["formula_id"]]["scientificClaimsAllowed"], formula["formula_id"])

    def test_web_summary_sources_are_flagged_for_full_text_verification(self):
        for entry in BASIS["entries"]:
            if entry["sources"] and entry["verification"] != "full_text_verified":
                self.assertEqual(entry["verification"], "web_summary_only", entry["id"])


if __name__ == "__main__":
    unittest.main()
