# Assessment p2-v4 implementation and regression report

Current assessment policy: `p2-v4`, Dhaka Division, real retrospective DGHS surveillance. Assessment only; decisions, approvals and forecasting remain disabled.

Canonical p2-v4 policy SHA-256: `f287f598ef9c60b98bcc68b500c411d7b176c36385981b578791fe749c9ac732`.

Archived original working-file byte SHA-256: `e0e93035059855a4a6a2fa72deedc41a0f93d2dd87456bdb319e08a38a04a0a5`. Its canonical policy SHA-256 remains `16856b96ea22f378fd619e0485ce3448c7d676250b9025625d2551724f05f1e7`.

The supplied pre-existing p2-v4 changes in `config/runtime_assessment_policy.schema.json` were retained without further edits. All decision, lifecycle, approved-forecast, monitoring, degradation, quick-forecast, outcome and portfolio qualification policies/schemas remain unchanged. In the shared runtime-job schema, only the assessment version enum changed.

The original fold subpolicy version is p2-v1 inside the archived p2-v3 policy. That subpolicy object remains identical; comparison stays p2-v3. No numerical, temporal, candidate-selection or recommendation rule changed.

## Required scope review

| Check | Change needed? | Reason |
| --- | --- | --- |
| `lib/runtime/deployment-scope.ts`, `product_scope.json` | No | Operational forecast coverage declarations do not block upload assessment. They remain synthetic-only. |
| `analytics/deployment_profiles.py`, `profile.json` | No | Assessment reads raw deployment/feature metadata. It no longer resolves forecast assignments, and its geography comes from the active assessment policy. The strict synthetic profile validator and pinned global evidence hash remain intact. |
| `analytics/input_validation.py` near line 535 | No | Name-derived IDs apply to operational zones. Runtime upload validation uses explicit geography columns; the Dhaka Division ID is preserved. |
| `runtime_portfolio_benchmark.py`, `runtime_portfolio_benchmark*.schema.json` | No | Qualification source identity/hash and artifact schemas stay pinned to p2-v3. A committed p2-v4 package is refused. |
| `DataModeBanner.tsx`, historical validation components | No | These describe historical/Overview synthetic evidence. Uploaded validation and assessment components were updated to label p2-v4 real retrospective DGHS data and disable approval controls. |

## Validation

Python 3.12.15 was installed in `tmp/p2-v4-python312` with the repository requirements and pytest. The initially configured Python 3.13 path was absent. Pandas 2.2.2 could not build on Python 3.13, so the pinned requirements were tested under Python 3.12 without changing requirements or `.env.local`.

TypeScript checking and ESLint for changed TypeScript/TSX files pass. `git diff --check` passes.

The first focused Python run passed 23 tests and 31 subtests. The first focused Node run found a misleading pending-decision badge; p2-v4 now renders Assessment only. The first full Python run began before the global evidence-registry binding was restored; profile-related failures were corrected by isolating the new scope record. The global registry and original registry tests were restored, and profile/product/evidence rechecks passed 27 tests plus 8 subtests; model-card/explainability/formula/scope-record rechecks passed 17 tests plus 6 subtests.

### Full Python suite

Command: `tmp/p2-v4-python312/Scripts/python.exe -m pytest tests -q -n 4 --dist=loadfile`.

Result: **621 passed, 2 failed, 469 subtests passed**, with 10 existing NumPy timedelta deprecation warnings; 623 tests executed in 1558.65 seconds. Log: `tmp/p2-v4-python-full.log`.

The two failures were reproduced with untouched HEAD production/test code in an isolated baseline under the same interpreter and dependencies. Unchanged working-file byte identities were preserved so frozen raw registry hashes remained valid. Neither assertion was relaxed:

1. `tests/test_formula_consistency.py::FormulaConsistencyTest::test_documentation_uses_positive_deficit_and_provisional_labels`: existing README lacks the expected literal `Experimental Growth Score`. README was not changed. Baseline evidence: `tmp/p2-v4-baseline-recheck.log`.
2. `tests/test_runtime_assessment_commit.py::RuntimeAssessmentCommitTests::test_minimum_history_commits_common_52_fold_plan_for_all_candidates`: the frozen prediction digest expects `b1b4f61fc00392c56e7f2c7e4896e4124c0665a9de1847cd8588d7743969da51`; both current code using archived p2-v3 and untouched HEAD produce `434adbc3efee1b34617893f064a79a73c4ba2326a045d8b25ec116fdcf7f4912` in this environment. The fold-plan identity passes. The golden prediction/metric assertions remain unchanged. Baseline evidence: `tmp/p2-v4-baseline-hash-recheck.log`.

The first serial attempt was stopped after the evidence-registry repair and replaced by this complete clean parallel run. Its partial diagnostics are retained in `tmp/p2-v4-python-initial.log`.

### Full Node suite

All 40 test files were executed in the documented partitions: four server-only files with `--conditions=react-server --import=tsx --test --test-concurrency=1`, and the other 36 with `--import=tsx --test --test-concurrency=1`.

- Server partition: **19 passed, 0 failed** (`tmp/p2-v4-node-server.log`).
- General partition: **211 passed, 1 failed** (`tmp/p2-v4-node-general.log`).
- Total native execution: **230 passed, 1 failed**, no skipped/cancelled tests.

The sole failure is `tests/community_read_model.test.mjs`, test `canonical public model prefers current operational preparedness and separates qualification`. Its Windows fixture hardcodes `py -3.13`, ignoring the configured interpreter; that launcher is unavailable. The file was not modified. Re-running the complete three-test file with a test-only launcher redirect to the configured Python 3.12 passes **all 3 tests** with assertions intact (`tmp/p2-v4-community-recheck.log`, harness `tmp/p2-v4-python-launcher-recheck.cjs`). The native suite failure is retained and is not presented as a green native run.

The actual p2-v4 multipart validation, assessment enqueue, worker publication, detail response without assignment, rendered real-data labels, and refusal of every decision action all pass.

### Final scope-boundary recheck

After strengthening the reassessment scan exclusion, current-code tests `test_runtime_assessment_p2_v4.py` and `test_runtime_governed_monitoring.py` passed **7 tests and 12 subtests** (`tmp/p2-v4-final-boundaries.log`). This covers p2-v4 rejection by synthetic monitoring and unchanged p2-v3 current monitoring publication.

`npx tsc --noEmit`, ESLint for changed TypeScript/TSX files, and `git diff --check` pass. New p2-v4 tests pass. The full suites are not reported as entirely green because the baseline/environment failures above remain visible.

### Local testing

The app and runtime worker can use the isolated test interpreter by setting this in both startup terminals, then restarting both processes:

```powershell
$env:DENGUEOPS_PYTHON_EXECUTABLE = "G:\dengueops-ai-main\tmp\p2-v4-python312\Scripts\python.exe"
```

`.env.local`, requirements, release environment declarations and golden assertions were not changed. Python 3.12 is a local verification environment; the README's Python 3.13 release environment still requires separate setup.


At initial scope implementation, no external real-data upload was supplied. The later workspace diagnosis below uses the subsequently supplied upload. Regression inputs remain generated contract fixtures, not empirical DGHS evidence. Real uploads must still meet the unchanged contiguous-history and fold requirements; the July 2024 gap is not filled or waived.

## Label availability implementation correction

This corrects an implementation defect to conform to the existing governed rule `complete_18_feature_row_with_target_cases_next_2w_available`. No policy file, policy text, policy hash, schema rule value or existing golden assertion was changed by this correction. The p2-v4 policy identity above and the archived p2-v3 identity remain unchanged.

The supplied workspace `4e5d99dd-76ae-4f86-9b9c-89387bc015b0` contains 249 overlapping rows (2022-W01 through 2026-W41). Its saved validation reports 143 labelled rows because the previous blanket `dropna()` also filtered the base `deaths` column. All 104 rows in 2022-2023 have missing deaths. The first five of these also lack warm-up features; the final two upload rows lack the two-week target. Thus the previous count was 249 - 104 - 2 = 143. The governed eligibility rule instead gives 249 - 5 - 2 = **242**, restoring 99 rows with available model inputs and labels. The existing workspace and its saved validation were not rewritten; revalidation is required to update persisted counts and dataset-bound eligibility.

`build_features()` now filters exactly `FEATURE_COLUMNS + ["target_cases_next_2w"]`. Deaths and other base values remain in the frame and may be missing. The auxiliary `target_cases_next_1w` stays in the output but is deliberately excluded from eligibility because the governed target is two weeks. Target-independent inference requires only the model features, so missing deaths do not invalidate an inference origin either. No values are imputed or replaced by zero.

All training construction callers use the shared builder: runtime validation counts its rows; assessment execution uses those same rows for the common fold plan and model fitting; quick and approved forecast builders, the standalone forecast model and fallback backtesting also call it. Existing validated-count and planned-fold checks remain intact. Complete synthetic training (173 rows) and inference (175 rows), including provenance, were compared exactly to pre-correction snapshots and are identical.

Downstream audit: assessment matrix hashes select periods, the 18 features and the two-week target; fold descriptors, predictions, comparisons, recommendations and summaries never serialize deaths. Commit reconciliation reads the same selected fields from feature CSV. The CSV preserves missing deaths as empty cells. Provenance reads only its dedicated columns. Model cards use periods, metrics, feature names and provenance; dashboard summaries do not copy raw feature rows, and case-trend exports select cases and rainfall. Explainability and model fitting select feature columns and the governed target. No downstream conversion of missing deaths to zero or JSON NaN is necessary: these JSON outputs exclude deaths. Regression tests exercise nullable deaths through provenance, model-card construction, dashboard summary/chart construction and a fully committed assessment; strict JSON parsing rejects NaN/Infinity throughout the committed package.

New regression coverage in `tests/test_feature_label_eligibility.py` checks every required feature and target independently, optional base values, the auxiliary target, target-independent inference, exact complete-data compatibility, and a generated 249-row p2-v4 contract fixture with blank 2022-2023 deaths. The fixture validates to 242 rows, executes and commits a **68-fold** assessment, retains 99 blank deaths in its feature CSV, and reconciles validator, frame, rolling-artifact and summary counts. These are software contract checks, not empirical DGHS performance evidence. Scope evidence records the correction without changing its authorization boundaries.

### Full post-correction regression results

Python command: `tmp/p2-v4-python312/Scripts/python.exe -B -m pytest tests -q -n 4 --dist=loadfile`, with numerical-library thread counts set to one. Result: **627 passed, 3 failed, 488 subtests passed**, 10 existing NumPy timedelta warnings, 630 tests in 1651.61 seconds. Log: `tmp/label-fix-python-full.log`. All seven new regression tests passed in this full run.

The existing README terminology failure and frozen prediction-digest failure remain. The latter still produces exactly `434adbc3efee1b34617893f064a79a73c4ba2326a045d8b25ec116fdcf7f4912` against the unchanged expected `b1b4f61fc00392c56e7f2c7e4896e4124c0665a9de1847cd8588d7743969da51`, identical to the previously reproduced baseline mismatch. Its frozen fold-plan assertion passes. No golden assertion was updated.

An additional full-run failure occurred in `tests/test_product_v2_quick_forecast.py::ProductV2QuickForecastTests::test_quick_forecast_p2_fails_closed_on_model_family_mismatch`: its prerequisite synthetic approved-forecast fixture failed with `approved_forecast_failed` before the model-family assertion ran. The unchanged test passes on isolated rerun: **1 passed in 51.17 seconds** (`tmp/label-fix-quick-mismatch-recheck.log`). This additional full-run setup failure is retained in the reported result; its underlying cause was not established, and it is not claimed as a previously reproduced baseline failure. No quick-forecast code, fixture assertion or guardrail was changed.

Node: all 40 files ran in the same documented partitions. Server partition: **19 passed, 0 failed** (`tmp/label-fix-node-server.log`). General partition: **211 passed, 1 failed**, no skipped/cancelled tests (`tmp/label-fix-node-general.log`). Native total: **230 passed, 1 failed**. The sole failure remains the community-read-model fixture's hardcoded unavailable `py -3.13` interpreter. Its complete three-test file passes with the existing test-only interpreter redirect: **3 passed**, assertions intact (`tmp/label-fix-community-recheck.log`).

The first general Node attempt conflicted with the already-running local Next dev server. That incomplete attempt is retained at `tmp/label-fix-node-general-with-live-app.log`; the complete general partition was rerun with that server stopped. The local app was then restored on port 3001. The initial focused run also exposed a missing provenance-column expectation in the newly added complete-data test; that test setup was corrected before the complete Python run, without touching any existing assertion.

Complete-data training and inference were compared with exact pre-fix snapshots, including dtypes, values, order and provenance: unchanged at 173 and 175 rows respectively. A read-only reconstruction of the actual uploaded workspace gives 242 labelled rows and 68 folds, with the existing two-row target purge; selected origins are 2025-W24 through 2026-W39. The original persisted 143-row validation record remains untouched. All policy/schema byte hashes match the pre-fix snapshot; the scope-evidence note is the only changed config document. `git diff --check` passes. Full suites are not reported as entirely green.

Files changed for this correction: `analytics/feature_engineering.py` (eligibility filters and documentation), `tests/assessment_scope_fixtures.py` (optional length and missing-deaths contract inputs), `tests/test_feature_label_eligibility.py` (new regressions), this report (diagnosis, audit and validation), and `config/deployments/dhaka_south/assessment_scope_evidence.json` (implementation-correction note only).

## OOF residual reconciliation implementation correction

The revalidated real-data workspace `a87f5d4b-1312-45c7-ab04-6c174f37cc73` passed with 242 labelled rows, but assessment job `0611a21c-f80f-4ef1-90ad-de73db58430f` failed after 56.91 seconds of its 1800-second limit. Its public error was `assessment_failed`: `The isolated dataset assessment did not complete.` The staging stderr contained `runtime_assessment_failed`: `OOF residual does not reconcile with actual and prediction.` This was a separate calibration reconciliation defect, not stale Python, missing-deaths serialization, a row-count mismatch or timeout.

Authority was read before editing. `config/deployments/dhaka_south/forecast_uncertainty_policy.json` says `"residual_definition": "absolute_actual_minus_raw_prediction"`. `config/forecast_uncertainty_policy.schema.json` enforces the same constant, and `config/runtime_rolling_validation.schema.json` enforces `"residualDefinition": {"const": "absolute_actual_minus_raw_prediction"}`. Ridge's assessment `negative_output_policy` and registry `output_domain_rule` both say `preserve_raw_and_clip_published_at_zero`. Existing prediction evidence schemas already require `rawPrediction`, `publishedPrediction`, `clippingApplied` and `absoluteError`; no schema extension is needed.

A read-only reproduction identified Ridge fold 30, origin 2026-W01 and target 2026-W03, with actual 104, raw prediction -1.3239769435242579 and published prediction 0. Its comparison error is correctly 104. Calibration instead requires the raw absolute residual 105.32397694352426. The defective checker compared these deliberately different quantities and stopped aggregation.

The implementation now reconciles the recorded comparison error against the published prediction and separately retains `abs(actual - rawPrediction)` for calibration. It explicitly verifies the clipping value and flag. Prediction-record validation also explicitly checks publication against `max(0, raw)` while retaining the existing exact canonical reconciliation. Both existing `1e-12` tolerances and the stricter canonical checks are preserved. MAE/RMSE/WAPE and other comparison metrics, policy files/hashes, fold plans, schemas and decision restrictions are unchanged. Assessment failures now print the existing JSON error line first, followed by the full traceback to stderr; the worker captures this in the staging log without exposing it through the public error response.

The existing interval unit fixture was updated to construct complete prediction evidence, including published values and clipping flags, with comparison errors on the published values. Its raw residuals, quantiles and all existing assertions remain unchanged. New focused tests cover negative raw predictions, raw calibration versus published comparison errors, tampered errors/clipping, nonnegative residual parity and JSON-first traceback output. Per the explicit request for this correction, full Python and Node suites were not rerun.

Focused Python checks: **25 passed, 3 subtests passed** in the interval, OOF reconciliation, comparison-evidence, historical uncertainty and dynamic-fold tests (`tmp/oof-fix-unit.log`). Focused integration/policy checks: **27 passed, 1 failed, 37 subtests passed** (`tmp/oof-fix-integration.log`). The sole failure is the unchanged frozen prediction assertion: actual digest remains exactly `434adbc3efee1b34617893f064a79a73c4ba2326a045d8b25ec116fdcf7f4912`, against the existing expected `b1b4f61fc00392c56e7f2c7e4896e4124c0665a9de1847cd8588d7743969da51`. Its frozen fold-plan hash passes unchanged. The generated p2-v4 249-row fixture with blank 2022-2023 deaths completes its 242-row, 68-fold worker/commit test. Existing comparison/recommendation policy assertions remain intact.

Focused Node checks: **17 passed, 0 failed** across `runtime_assessment_p2_v4.test.mjs`, `runtime_assessment_routes.test.mjs`, and `runtime_validation_assessment.test.mjs` (`tmp/oof-fix-node.log`). This includes actual multipart validation, worker publication, real-data display, and refusal of all decision actions. These are targeted runs, not full-suite reruns.

An isolated copy of the actual previously failing upload also completed and committed at `tmp/oof-real-upload-replay-20345eca/runtime/assessments/dd28514d-dfea-4fc5-8bfb-c159c15c5e65`. It has **242 labelled rows, 68 folds, 26 negative raw predictions**, and all 11 candidates complete all 68 folds without failures. The reproduced Ridge fold retains raw -1.3239769435242579, published zero and comparison absolute error 104; calibration retains the raw residual. Approval remains disabled. The committed calibration recomputes, and every JSON document in the package passes strict parsing without NaN/Infinity. Log: `tmp/oof-fix-real-upload.log`. This verifies execution on the supplied retrospective data; it establishes no forecast or operational approval.

All config documents, including policies, schemas, registries and scope evidence, are byte-identical to their pre-correction snapshot. `git diff --check` passes. The local worker was restarted with the configured Python 3.12 environment after confirming its queue was idle. The original failed job and workspace are retained. Existing start-marker idempotency remains unchanged: a fresh upload/workspace is needed to start a new assessment through the UI rather than resolve the previous failed job.

Files changed for this correction: `analytics/prediction_interval.py` (reconcile published errors while retaining raw residuals), `analytics/runtime_assessment_evidence.py` (explicit clipping verification with exact canonical checks retained), `analytics/runtime_assessment.py` (JSON-first full traceback), `tests/test_prediction_interval.py` (schema-compatible fixture evidence, existing assertions unchanged), `tests/test_oof_residual_reconciliation.py` (new focused regressions), and this report.

## Every source/config/test/document file changed or added

| File | Why |
| --- | --- |
| `analytics/runtime_assessment.py` | Execute p2-v4 with the current registry, phase-2 metrics/folds and real retrospective limitations; recheck all row sources. |
| `analytics/runtime_assessment_commit.py` | Reconcile and commit p2-v4 with existing phase-2 evidence requirements. |
| `analytics/runtime_assessment_policy.py` | Resolve current p2-v4 and archived p2-v3; use schema-bound assessment geography, per-row permitted sources, and unchanged phase-2 semantics. |
| `analytics/runtime_governed_monitoring.py` | Exclude p2-v4 packages from synthetic monitoring authority and later reassessment scans; monitoring policy and schemas remain unchanged. |
| `analytics/runtime_validate.py` | Evaluate assessment scope from its policy, accept mixed permitted surveillance provenance, preserve explicit geography, and require assignment authority only for Quick Forecast. |
| `analytics/runtime_worker.py` | Document deliberate exclusion of real-data assessment from synthetic monitoring publication; behavior stays pinned. |
| `app/api/runtime/assessments/[assessmentId]/route.ts` | Display p2-v4 evidence without a forecast assignment; return no approved model, decision or one-run deployment eligibility. |
| `app/api/runtime/assessments/route.ts` | Verify assessment authority independently of decision policy before enqueueing current p2-v4. |
| `app/api/runtime/jobs/[jobId]/route.ts` | Verify assessment candidate counts against assessment authority, including the p2-v3 archive. |
| `app/api/runtime/validate/route.ts` | Do not require forecast assignment authority for assessment uploads; retain all Quick Forecast authority checks. |
| `components/forecast/ApprovalPanel.tsx` | Render an assessment-only notice for p2-v4, including restored or directly reached decision steps. |
| `components/forecast/DatasetValidationSummary.tsx` | Label real retrospective DGHS assessment scope and disabled decisions/forecasts. |
| `components/forecast/ModelSuitabilitySummary.tsx` | Label real DGHS evidence; show assessment-only badges and no pending decision or approved forecast model. |
| `components/validation/RuntimeAssessmentWorkflow.tsx` | Identify uploaded p2-v4 evidence as real retrospective DGHS assessment only. |
| `config/deployments/dhaka_south/assessment_policy.json` | Activate p2-v4 for real Dhaka Division sources; preserve all fold, candidate, comparison and recommendation rules and prohibit approximations. |
| `config/deployments/dhaka_south/assessment_policy_p2-v3.json` | Archive the original working file byte-for-byte, retaining canonical SHA 16856b96ea22f378fd619e0485ce3448c7d676250b9025625d2551724f05f1e7. |
| `config/deployments/dhaka_south/assessment_scope_evidence.json` | Record scope authorization using the existing evidence-registry schema without changing the global registry or historical profile binding. |
| `config/runtime_assessment.schema.json` | Add p2-v4 only to assessment-related enums; preserve other workflow branches and all rule values. |
| `config/runtime_assessment_commit.schema.json` | Add p2-v4 only to assessment-related enums; preserve other workflow branches and all rule values. |
| `config/runtime_assessment_summary.schema.json` | Add p2-v4 only to assessment-related enums; preserve other workflow branches and all rule values. |
| `config/runtime_candidate_comparison.schema.json` | Add p2-v4 only to assessment-related enums; preserve other workflow branches and all rule values. |
| `config/runtime_job.schema.json` | Add p2-v4 only to assessment-related enums; preserve other workflow branches and all rule values. |
| `config/runtime_rolling_validation.schema.json` | Add p2-v4 only to assessment-related enums; preserve other workflow branches and all rule values. |
| `config/runtime_workspace.schema.json` | Add p2-v4 only to assessment-related enums; preserve other workflow branches and all rule values. |
| `docs/ASSESSMENT_P2_V4_REPORT.md` | Provide regression results and this complete file-by-file change manifest. |
| `docs/ASSESSMENT_P2_V4_SCOPE.md` | Document requested authorization, retrospective limitations, unchanged guardrails and every requested scope review. |
| `lib/runtime/assessment-policy.ts` | Verify version-specific assessment schema, canonical identity and pinned document bytes without conflating Python and JavaScript numeric serialization. |
| `lib/runtime/contracts.ts` | Allow assessment p2-v4 and absent approved-model fields for assessment-only results; other policy version types stay pinned. |
| `lib/runtime/decision-store.ts` | Read and verify committed p2-v4 evidence, then explicitly refuse every decision action with assessment_only_decisions_disabled. |
| `tests/assessment_scope_fixtures.py` | Provide clearly identified generated contract fixtures with division geography and mixed primary/secondary provenance; no empirical performance claim. |
| `tests/runtime_assessment_p2_v4.test.mjs` | Exercise actual validation, detail and all decision routes without assignment authority; render UI to verify real-data labels and disabled approval controls. |
| `tests/runtime_assessment_routes.test.mjs` | Retain deliberate archived p2-v3 ingress refusal and current p2-v4 enqueue tests; verify both candidate-policy bindings. |
| `tests/test_runtime_assessment_commit.py` | Pin existing synthetic fixtures explicitly to archived p2-v3 and permit explicit p2-v4 contract fixtures. |
| `tests/test_runtime_assessment_p2_v4.py` | Test active/archive identities, unchanged rules, positive and negative upload scope, worker publication, synthetic qualification refusal and scope-record/profile bindings. |
| `tests/test_runtime_assessment_policy.py` | Keep p2-v3 assertions and synthetic scope tests against the explicit archive. |
| `tests/test_runtime_candidate_comparison.py` | Keep existing synthetic comparison regressions explicitly pinned to archived p2-v3. |
| `tests/test_runtime_dynamic_folds.py` | Keep existing p2-v3 fold regressions explicitly pinned to the archive. |
| `tests/test_runtime_input_validation.py` | Keep legacy p2-v3 assertions via explicit version selection; allow new tests to exercise the current policy. |
| `tests/test_runtime_recommendation.py` | Keep existing recommendation guardrail assertions against the archived p2-v3 file. |

Generated environments, scratch scripts and test logs are under `tmp/`; they are verification artifacts, not product-policy changes.
