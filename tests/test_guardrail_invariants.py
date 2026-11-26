"""Executable checks for the owner-approved guardrails (docs/MASTER_PLAN_V2.md, section 2).

These are architecture and integrity contracts over the repository itself. They are deliberately
fast so they can run on every commit, and each one fails as soon as a change would let a feature
bypass the governance chain:

1. Nothing gets adopted automatically: exactly one module may write the model-assignment pointer,
   and the set of modules that touch it at all is an explicit, reviewed allowlist.
2. Every governed document is fingerprinted: frozen policy/registry bytes must still exist.
3. The synthetic workflow stays byte-identical: existing versions are never edited, only added to.
4. No feature uses data it does not have: no vector-classification surface exists until a labelled
   dataset snapshot has been committed.

Behavioural coverage of the same guarantees (for example, that assessment, Quick Forecast and
monitoring leave the pointer untouched at run time) lives in the per-workflow test modules.
"""

from __future__ import annotations

import hashlib
import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "tests" / "governance" / "frozen_governed_documents.json"

POINTER_REFERENCE = re.compile(r"model-assignment[\"'/]|modelAssignmentPaths|\"model-assignment\"")

# The only module allowed to publish deployments/<id>/model-assignment/latest.json. It is reached
# solely through the Super User lifecycle route after a human decision.
POINTER_WRITER = "analytics/runtime_model_lifecycle_commit.py"

# Modules allowed to reference the pointer without writing it. Adding a module here is a reviewed
# governance change: explain in the commit why it needs the active assignment.
POINTER_READERS = {
    "analytics/runtime_active_model.py",
    "analytics/runtime_governed_monitoring.py",
    "analytics/runtime_model_lifecycle_source.py",
    "app/api/runtime/model-assignments/route.ts",
    "lib/runtime/active-model.ts",
    "lib/runtime/governed-monitoring-reader.ts",
    "lib/runtime/paths.ts",
}

WRITE_PRIMITIVES = re.compile(
    r"\b(atomic_json|write_text|write_bytes|os\.replace|os\.rename|shutil\.(?:move|copy\w*)"
    r"|writeFile|writeJsonAtomic|rename|copyFile)\s*\("
)

SOURCE_GLOBS = ("analytics/*.py", "lib/**/*.ts", "lib/**/*.tsx", "app/**/*.ts", "app/**/*.tsx", "scripts/*.mjs")


def _sources() -> list[Path]:
    files: set[Path] = set()
    for pattern in SOURCE_GLOBS:
        files.update(path for path in ROOT.glob(pattern) if path.is_file())
    return sorted(files)


def _normalized_sha256(path: Path) -> str:
    """SHA-256 of the file with CRLF normalized to LF, as git stores it and as
    lib/runtime/assessment-policy.ts verifies it, so the check is checkout-independent."""
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def _rel(path: Path) -> str:
    return path.relative_to(ROOT).as_posix()


class GuardrailInvariantTests(unittest.TestCase):
    def test_guardrail1_assignment_pointer_has_one_writer_and_reviewed_readers(self):
        referencing = {_rel(path) for path in _sources() if POINTER_REFERENCE.search(path.read_text(encoding="utf-8"))}
        unexpected = referencing - POINTER_READERS - {POINTER_WRITER}
        self.assertEqual(
            unexpected,
            set(),
            "New module(s) reference the model-assignment pointer. Only the lifecycle commit may write it; "
            "add a read-only module to POINTER_READERS with a reviewed justification.",
        )
        self.assertIn(POINTER_WRITER, referencing, "The governed lifecycle writer no longer references the pointer.")

    def test_guardrail1_readers_never_write_next_to_a_pointer_reference(self):
        offenders = []
        for rel in sorted(POINTER_READERS):
            path = ROOT / rel
            if not path.exists():
                continue
            for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
                if POINTER_REFERENCE.search(line) and WRITE_PRIMITIVES.search(line):
                    offenders.append(f"{rel}:{number}")
        self.assertEqual(offenders, [], "A pointer reader writes on the same line as a pointer reference.")

    def test_guardrail2_and_3_frozen_governed_documents_are_byte_identical(self):
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        present: dict[str, str] = {}
        for path in sorted((ROOT / "config").rglob("*.json")):
            present.setdefault(_normalized_sha256(path), _rel(path))
        missing = [
            f"{document['path']} ({document['sha256'][:12]})"
            for document in manifest["documents"]
            if document["sha256"] not in present
        ]
        self.assertEqual(
            missing,
            [],
            "Frozen governed documents were edited or deleted. Add a new version instead; an archived "
            "copy must keep the original bytes.",
        )

    def test_guardrail3_frozen_manifest_covers_every_existing_policy_version(self):
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        frozen = {document["path"] for document in manifest["documents"]}
        self.assertGreaterEqual(len(frozen), 30)
        for required in (
            "config/candidate_models.json",
            "config/deployments/dhaka_south/assessment_policy_p2-v3.json",
            "config/deployments/dhaka_south/decision_policy.json",
            "config/deployments/dhaka_south/model_lifecycle_policy.json",
            "config/deployments/dhaka_south/quick_forecast_policy.json",
            "config/deployments/dhaka_south/profile.json",
        ):
            self.assertIn(required, frozen)

    def test_guardrail4_no_vector_classification_without_a_labelled_dataset_snapshot(self):
        snapshots = list((ROOT / "config").rglob("vector_labelled_dataset_snapshot*.json"))
        classification_surface = [
            _rel(path)
            for path in _sources()
            if re.search(r"classif", _rel(path), re.IGNORECASE)
            and ("vector" in _rel(path).lower() or "mosquito" in _rel(path).lower() or "aedes" in _rel(path).lower())
        ]
        if not snapshots:
            self.assertEqual(
                classification_surface,
                [],
                "Vector classification code exists but no committed, labelled dataset snapshot does.",
            )


if __name__ == "__main__":
    unittest.main()
