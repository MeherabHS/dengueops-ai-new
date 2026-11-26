/st# DengueOps AI — Stabilization Plan (B5 Governance Hardening)

- Base branch: `recovery/b5-governance-hardening` (currently byte-identical to B5 `c2e3c8d`)
- Source of truth for defects: `AUDIT_REPORT_DENGUEOPS_AI.md` (independent read-only audit)
- Audience: coding agents (e.g. Codex 5.6 Sol Medium) executing one work package at a time
- Status of code at time of writing: **nothing fixed yet** — every defect below was re-confirmed live on this branch

This document is a hand-off spec. Each Work Package (WP) is independently landable, has an explicit change surface, an executable acceptance gate, and guardrails. Do not batch WPs; land and prove them in order.

---

## 0. Ground rules (apply to every WP)

1. **Do not un-stash B6.** The three `backup-b6-*` / `broken-b6-recovery` stashes are self-labeled broken. Reintroduce individual fixes deliberately (cherry the *idea*, not the stash).
2. **Run Python tests on Python 3.13 with ML deps**, always with `PYTHONDONTWRITEBYTECODE=1`. The default interpreter on PATH (3.14) has no numpy/pandas and will produce false import failures.
3. **Do not weaken tests to make them pass.** If a test asserts wrong behavior, fix production and rewrite the test to assert *correct* behavior. Never relax an assertion to hide a real defect.
4. **Do not convert behavior tests into source-string tests.** New tests must execute the code path, not `assertIn("...", source)`.
5. **Every fix must reduce, not increase, hardcoded model/formula assumptions.** Read eligibility, family, and hashes from the registry/policy — never hardcode a model id or family. This is a hard requirement because the product is moving toward scientist-curated formulas and model-agnostic AutoML.
6. **Fail closed.** When evidence is missing, inconsistent, or tampered, raise a specific error and refuse to publish. Never fall back silently.
7. One WP == one focused commit (or a small stack). Keep the diff reviewable.
8. After each WP, run its acceptance gate **and** the regression gate (§8) before moving on.

Standard commands (PowerShell):

```powershell
$env:PYTHONDONTWRITEBYTECODE = "1"
$py = "C:\Users\CUBE\AppData\Local\Programs\Python\Python313\python.exe"  # replace via WP1 helper
& $py -m unittest tests.<module> -v
```

---

## WP0 — Restore test executability (unblock CI) [do first]

**Why:** The TypeScript "executable parity" suite cannot run at all (missing deps), and two tests hardcode a machine-specific interpreter. Until this is fixed, no cross-language guarantee can be proven and CI is non-reproducible (audit D5, D6, F7, F9).

**Change surface:**
- `package.json` — add runnable-test deps:
  - `dependencies`: `"server-only"` (imported by `lib/runtime/active-model.ts`).
  - `devDependencies`: `"tsx"` (to execute `.ts`/parity harnesses).
  - `scripts`: add `"test:parity": "node --test tests/runtime_active_model_resolver.test.mjs tests/product_v2_cross_version_routing.test.mjs tests/runtime_lifecycle_contract_parity.test.mjs tests/runtime_phase_b_decision.test.mjs"`.
- `tests/helpers/python-command.mjs` — **new file.** Export a `pythonCommand()` that resolves the interpreter in this order: `process.env.PYTHON` → `python3` → `python`, and verifies numpy/pandas import (spawn `-c "import numpy,pandas"`), throwing a clear error if none qualifies.
- `tests/runtime_lifecycle_contract_parity.test.mjs:6` and `tests/runtime_phase_b_decision.test.mjs:9` — replace the hardcoded literal `const python="C:\\Users\\CUBE\\...python.exe"` with `import {pythonCommand} from "./helpers/python-command.mjs"; const python = pythonCommand();`.

**Guardrails:** Do not change the assertions in those two test files; only swap the interpreter source. Pin exact dep versions in `package-lock.json` via `npm install` (do not hand-edit the lockfile).

**Acceptance gate:**
- `npm install` succeeds; `node -e "require('server-only')"` and `npx tsx --version` both work.
- `npm run test:parity` executes (it may still *fail assertions* — that's WP4's job — but it must no longer error on import or a missing interpreter).
- Grep proves no machine-specific path remains: `git grep -n "C:\\\\Users" -- tests` returns nothing.

---

## WP1 — D1: Quick Forecast missing import (CRITICAL, flagship broken)

**Why:** `runtime_quick_forecast.py` calls `canonical_policy_sha256(policy)` on the p2 path but never imports it. Because `quick_forecast_policy.json.schemaVersion == "2.0"`, that branch always executes → `NameError` → every p2 Quick Forecast errors.

**Evidence (live):**
- Usage: `analytics/runtime_quick_forecast.py:99` — `policy_hash = canonical_policy_sha256(policy)`
- Import that omits it: `analytics/runtime_quick_forecast.py:39` — `from runtime_policy import evaluate_quick_forecast_policy, load_and_validate_quick_forecast_policy`
- Symbol exists: `analytics/runtime_policy.py:54` — `def canonical_policy_sha256(...)`

**Change surface (one line):**
```python
# analytics/runtime_quick_forecast.py:39
from runtime_policy import canonical_policy_sha256, evaluate_quick_forecast_policy, load_and_validate_quick_forecast_policy
```

**Add a real regression test** (not a source-string assert): execute the p2 quick-forecast path end-to-end against a fixture with a committed p2-v2 assignment and assert it produces a `forecast_output.json` and does **not** raise. Put it in `tests/test_product_v2_quick_forecast.py` (extend, don't duplicate a name).

**Acceptance gate:**
- `& $py -m unittest tests.test_product_v2_quick_forecast -v` → 0 errors, 0 failures (previously every p2 subtest ERRORed).
- Grep proves the module namespace now has the symbol: add a one-line test `assert hasattr(runtime_quick_forecast, "canonical_policy_sha256")` **only** as a smoke check, not as the behavioral test.

---

## WP2 — D2/D3: Governance fail-closed in the p2-v2 assignment commit (CRITICAL)

**Why:** The p2-v2 assignment path is the core "governed" guarantee, and it currently (a) assigns *baseline/diagnostic* models and (b) accepts *tampered* forecast evidence. This is the single most damaging finding for product credibility.

**Evidence (live):**
- `verify_p2_v2_evidence_chain` = `analytics/runtime_model_lifecycle_commit.py:310-367`.
- `model_id` extracted at `:331` with **no eligibility check**.
- Tamper check at `:338-341` is conditional on `run_meta.get("forecastOutputSha256")` and never validates the run's own `metadata/commit.json` artifact hashes.
- Eligibility source of truth: `config/candidate_models.json` — each entry has `candidate_class` (`learned_model` | `comparison_baseline`) and `selection_role` (`learned_selectable` | `baseline_only`). `previous_week_naive` is not in the runtime registry at all.

**Change surface (all inside `verify_p2_v2_evidence_chain`, plus record construction):**

1. **Eligibility gate (kills D2).** After resolving `model_id`, load the candidate registry (reuse `model_factory.load_and_validate_candidate_registry`) and compute the eligible set:
   ```python
   eligible = {
       c["model_id"] for c in registry["candidates"]
       if c.get("candidate_class") == "learned_model"
       and c.get("selection_role") == "learned_selectable"
   }
   if model_id not in eligible:
       raise ValueError("model_not_eligible_for_assignment")
   ```
   Also assert the registry sha matches the policy's `candidateRegistrySha256` (fail closed on registry drift).

2. **Derive family/params from the registry, not hardcode (kills the `:461` model assumption).** Look up the chosen candidate by `model_id` and take `model_family`, `parameters_sha256`, `feature_order_sha256`, `preprocessing_identity` from it. Then in `commit_lifecycle_action` replace:
   ```python
   # DELETE (line ~461):
   "modelFamily": "RandomForestRegressor" if model_id == "random_forest" else model_id,
   # REPLACE with the registry value carried through `evidence`:
   "modelFamily": evidence["model_family"],
   ```
   Cross-check that `param_sha` equals the registry's `parameters_sha256` for that model; mismatch → `parameter_identity_mismatch`.

3. **Unconditional tamper verification (kills D3).** Require the run's `metadata/commit.json`; recompute the sha256 of every artifact it references and compare. Do **not** gate on whether `run_meta` happens to carry `forecastOutputSha256`:
   ```python
   commit_path = run_dir / "metadata/commit.json"
   if not commit_path.exists():
       raise ValueError("forecast_run_commit_missing")
   run_commit = json.loads(commit_path.read_text("utf-8"))
   for name, expected in run_commit.get("artifactSha256", {}).items():
       actual = hashlib.sha256((run_dir / "artifacts" / name).read_bytes()).hexdigest()
       if actual != expected:
           raise ValueError("forecast_output_tampered")
   # forecast_output.json MUST be covered:
   if "forecast_output.json" not in run_commit.get("artifactSha256", {}):
       raise ValueError("forecast_output_not_committed")
   ```
   (Adapt the exact field name to whatever the approved-forecast writer emits in `metadata/commit.json`; inspect `analytics/runtime_approved_forecast.py` / `runtime_commit.py` to confirm the artifact-hash map key before coding. If the current commit record does not enumerate artifacts, extend the *writer* to do so rather than weakening this check.)

**Guardrails:** These checks belong in `verify_p2_v2_evidence_chain` so a single choke point enforces them. Do not scatter partial checks. Every new refusal must raise a **specific** error string (used by tests and the API).

**Acceptance gate:**
- `& $py -m unittest tests.test_product_v2_model_lifecycle -v` → the two previously-failing tests pass:
  - `test_baseline_and_diagnostic_and_unauthorized_rejections` (baseline/diagnostic now refused).
  - `test_tampered_forecast_commit_fails_closed` (tampered output now refused).
- Add executable tests for the new refusals: non-registry model id, registry-sha drift, parameter-identity mismatch, missing run commit, forecast not committed.
- The 8-learned-candidate assignment test still passes (model-agnostic preserved).

---

## WP3 — F3: Atomicity + concurrency parity for the p2-v2 commit

**Why:** `commit_lifecycle_action` publishes the pointer with no lock, no compare-and-swap, and no protected-state guard — unlike the rigorous p2-v1 `commit_lifecycle`. Concurrent assigns can race the pointer; prior-linkage trusts whatever pointer exists.

**Evidence (live):**
- `commit_lifecycle_action` = `analytics/runtime_model_lifecycle_commit.py:408-516`; pointer published at `:509` (`atomic_json(pointer_path, new_pointer)`) with no surrounding lock.
- p2-v1 lock pattern to mirror: the `os.open(lock, O_CREAT|O_EXCL)` / `finally: os.close(descriptor); lock.unlink(...)` block used by `commit_lifecycle` (see `:306-307`).
- Dead branch to remove: `:444` — `prior_commit_sha = pointer.get("commitSha256") or pointer.get("assignmentCommitSha256")`; pointers are written with `assignmentCommitSha256` only, so drop the `commitSha256` term.

**Change surface:**
1. Wrap the record→commit→pointer sequence in the same global lock the p2-v1 path uses (`locks/analytics.lock` via `O_CREAT|O_EXCL`, with the same stale-lock/PID-liveness recovery).
2. **Compare-and-swap:** re-read `latest.json` *inside* the lock immediately before publishing. Accept an optional `expected_prior_assignment_id` argument; if the pointer's `assignmentId` no longer equals what was read at the start, raise `assignment_pointer_conflict` and do not publish.
3. Publish the pointer **last**, after record + commit are written and `verify` passed. Keep `atomic_json` (atomic rename) for each write.
4. Remove the dead `commitSha256` term at `:444`; read `assignmentCommitSha256` only.

**Acceptance gate:**
- Existing sequential promotion/rollback tests still pass.
- New concurrency test: two `commit_lifecycle_action` calls with the same `expected_prior_assignment_id` → exactly one succeeds, the other raises `assignment_pointer_conflict`; the pointer is never left half-written.

---

## WP4 — D4: TypeScript p2-v2 resolver parity

**Why:** The TS resolver reads a pointer field the schema forbids and mis-computes `policySha256`, so TS cannot resolve a valid Python-committed p2-v2 assignment. Cross-language integrity is currently unprovable.

**Evidence (live):**
- `lib/runtime/active-model.ts:267` — `if (pointer.commitSha256 !== sha(commitBytes))` (should read `assignmentCommitSha256`; schema requires it and forbids `commitSha256`).
- `lib/runtime/active-model.ts:287` — `policySha256: sha(commitBytes)` (wrong; must be the canonical *policy* hash — compare against `MODEL_LIFECYCLE_POLICY_SHA` as already done at `:112` and `:362`).
- Pointer schema: `config/schemas/runtime_model_assignment_latest.schema.json` (strict `oneOf`, `additionalProperties:false`, requires `assignmentCommitSha256`).

**Change surface:**
1. `:267` → read `pointer.assignmentCommitSha256`.
2. Add pointer schema validation before use (the resolver currently does not validate the pointer against the schema).
3. `:287` → set `policySha256` to the canonical policy sha (the value verified against `MODEL_LIFECYCLE_POLICY_SHA`), not the commit hash.

**Acceptance gate:**
- `npm run test:parity` passes, including an executable Py↔TS parity test: commit a p2-v2 assignment in Python, resolve it in TS via `tsx`, assert identical authority fields (`modelId`, `modelFamily`, `parameterSha256`, `featureOrderSha256`, `candidateRegistrySha256`, `policySha256`, `assignmentCommitSha256`).
- Negative test: a pointer carrying `commitSha256` instead of `assignmentCommitSha256` is rejected by schema validation.

---

## WP5 — S1: Quick-forecast route ↔ resolver contract

**Why:** `app/api/runtime/runs/quick/route.ts` calls the public `resolveActiveModel` and then reads `authority.quickForecastCompatible`, `authority.quickPolicyId`, `authority.assignmentPointerSha256`, `authority.authoritySnapshotSha256` — fields the p2-v2 resolver return object does not contain — so it likely rejects a valid assignment as `selected_model_not_active_quick_forecast_compatible`.

**Investigate first (this is a suspected defect — prove it):**
- Read the p2-v2 resolver return shape in `lib/runtime/active-model.ts` and the exact fields consumed in `app/api/runtime/runs/quick/route.ts`.
- Reproduce by running the route (needs WP0 deps + `next dev`) against a committed p2-v2 assignment.

**Change surface (once proven):** Define **one shared authority contract** (a typed interface in `lib/runtime/`) that both the resolver returns and the route consumes. Either extend the resolver to expose the required fields (preferred, single source) or change the route to read the fields the resolver actually returns. Do not add ad-hoc optional-chaining that silently tolerates missing fields.

**Acceptance gate:** Executable route test: with a valid committed p2-v2 assignment, `POST /api/runtime/runs/quick` is accepted and dispatches a job; with no assignment it fails closed with a specific error.

---

## WP6 — Test-credibility cleanup (do not skip)

**Why:** Test *count* overstates health. Some suites assert only that source text contains a string, which stayed green while D1 shipped.

**Change surface:**
- Identify static source-string asserts (e.g. `assertIn("resolve_active_model", source)`, `assertIn("authoritySnapshotSha256", source)` in `tests/test_runtime_quick_forecast.py`; `assertNotIn("atomic_json(latest_path", source)` in `tests/test_runtime_forecast_outcome_commit.py`).
- **Do not delete them** — reclassify: move pure source-contract checks into a clearly named `tests/static_contracts/` group (or rename with a `_source_contract` suffix) so they are visibly *not* behavioral coverage, and add a real executable test that exercises the behavior they were proxying.
- Add the audit §28 acceptance tests as first-class executable tests (see §7 below).

**Acceptance gate:** A reviewer can tell, by suite name, which tests execute behavior vs. inspect source. No behavior claim rests solely on a source-string assert.

---

## 7. Post-recovery acceptance tests (must all be executable, not source-string)

From audit §28 — these define "stabilized":
1. Quick Forecast p2 succeeds for **all 8 learned candidates** and refuses baselines/diagnostics.
2. p2-v2 assignment **fails closed** on: baseline/diagnostic/non-eligible model; tampered `forecast_output.json`; tampered `assignment_record.json` / `commit.json`; missing acknowledgement/reason.
3. Py↔TS p2-v2 parity: identical authority fields for a shared fixture, executed under `tsx` with `server-only` installed.
4. Cross-version isolation retained (the 16 routing tests stay green; no implicit v1↔v2 retry).
5. No auto-mutation: Quick Forecast / monitoring / degradation never change `model-assignment/latest.json`.
6. CI runs on a declared interpreter + declared Node deps (no machine-specific paths).

---

## 8. Regression gate (run after every WP)

```powershell
$env:PYTHONDONTWRITEBYTECODE = "1"
$py = $env:PYTHON  # set once to the 3.13 interpreter with numpy/pandas/sklearn/statsmodels
& $py -m unittest discover -s tests -p "test_*.py"
npm run test:parity
npm run test:runtime-routes
```

**Definition of done for stabilization:** the full Python discovery run reports `0 failures, 0 errors` on the 3.13 interpreter (baseline today: `Ran 410 tests — FAILED (failures=6, errors=54)`), `npm run test:parity` passes, and the §7 acceptance tests exist and pass. Only then proceed to B6.

---

## 9. Ordering & sequencing after stabilization

Recommended dependency order: **WP0 → WP1 → WP2 → WP3 → WP4 → WP5 → WP6**, then the §7 acceptance tests, then the regression gate green.

After the gate is green:
- **B6** (version-aware resolver parity): make the public Python `resolve_active_model` current-only (remove the silent historical fallback when no pointer exists), keep the explicit `resolve_historical_active_model_p2_v1`, and prove Py↔TS parity with the now-runnable parity suite. Rebuild it as small reviewed commits — do **not** un-stash the old B6.
- **B7** (monitoring p2-v2) and **B8** (degradation p2-v2): promote `forecast_outcome_policy.json` and `model_degradation_evidence_policy.json` from p2-v1 to p2-v2, mirroring the p2-v2 evidence-chain + fail-closed discipline hardened in WP2/WP3. Neither may ever auto-change the active assignment.

Only after B8 completes do the formula-curation and hospital-inventory epics begin (see `docs/HOSPITAL_INVENTORY_GOVERNED_WORKFLOW.md`). The stabilization fixes above are deliberately written to be **registry/policy-driven and model-agnostic**, so they do not paint the later AutoML/formula work into a corner.
