# DengueOps AI Web Feature Architecture Register

Scope: current web/backend repository at `ef8ed09`. Evidence labels describe repository support, not external scientific validation or institutional approval.

Classification counts: 92 VERIFIED implementation entries; 11 entries with APPROVED BY MEHERAB rationale; 0 INFERRED rationale entries; 2 entries retaining a specific UNRESOLVED rationale gap.

# A. System and runtime architecture

## F-001 — Next.js web and API authority

Purpose: Accepts authenticated requests, validates client contracts, and publishes curated read responses.
Problem: Browser input must not control governed model, policy, or runtime authority.
Decision: Next.js routes validate requests and resolve server-side evidence before queueing work or returning state.
Reason: VERIFIED — routes reject unsupported fields and reconcile expected authority hashes.
Mechanism: Route handlers call runtime readers/stores; analytical work is delegated to queued Python jobs.
Authority: Request admission, authenticated operator identity, and API response projection; not analytical results.
Failure prevented: Browser-supplied model identifiers, parameters, or stale pointers becoming authoritative.
Evidence:
- implementation: `app/api/runtime/**/route.ts`; `lib/runtime/client.ts`
- test: `tests/runtime_authorization_guards.test.mjs`; `tests/runtime_routes.test.mjs`
- policy/schema: `config/runtime_job.schema.json`; `config/deployments/dhaka_south/decision_policy.json`
- Git commit: `76cb822` (`dengueops operational 1`); `605ac16` (`feat: add super user authentication and mutation protection`)
Trade-off: Server routes depend on local runtime storage and Python-worker availability.
Status: VERIFIED
Associated decisions: D01, D17

## F-002 — Python analytical runtime

Purpose: Executes validation, assessment, forecasting, monitoring, formula, and preparedness calculations.
Problem: Analytical libraries and governed numerical procedures are implemented in Python, outside request handlers.
Decision: A separately launched Python worker executes bounded job entry points.
Reason: VERIFIED — the worker dispatch table maps job kinds to isolated Python commands.
Mechanism: `runtime_worker.py` claims a job, spawns the relevant module with `shell=False`, monitors it, and verifies a commit before completion.
Authority: Produces candidate analytical artifacts; commit validators determine publishability.
Failure prevented: Long-running model work inside the web request process and uncommitted output being treated as complete.
Evidence:
- implementation: `analytics/runtime_worker.py`; `scripts/runtime-worker.mjs`
- test: `tests/test_runtime_job_runner.py`; `tests/runtime_worker_launcher.test.mjs`
- policy/schema: `config/runtime_job.schema.json`
- Git commit: `76cb822`; `4d395d8` (`fix: honor configured Python for runtime worker`)
Trade-off: Requires a provisioned Python environment and cross-language contract parity.
Status: VERIFIED
Associated decisions: D01, D19

## F-003 — Web/Python responsibility boundary

Purpose: Separates request authority from numerical execution.
Problem: One process should not both accept untrusted input and silently publish unchecked analytical output.
Decision: TypeScript admits and queues work; Python calculates and commits; TypeScript readers reverify committed evidence.
Reason: VERIFIED — queue routes, commit modules, and verified readers implement three separate stages.
Mechanism: Request contract → job record → Python staging → commit validation → pointer → verified reader.
Authority: The web controls admission; Python commit code controls analytical publication; readers control consumption.
Failure prevented: Direct client-to-model execution and trust in process exit alone.
Evidence:
- implementation: `app/api/runtime/runs/quick/route.ts`; `analytics/runtime_commit.py`; `lib/runtime/dashboard-reader.ts`
- test: `tests/runtime_evidence_authority_separation.test.mjs`; `tests/test_runtime_pipeline_isolation.py`
- policy/schema: `config/runtime_commit.schema.json`; `config/runtime_latest.schema.json`
- Git commit: `4d6a03b` (`feat: separate governed assessment and operational forecasting`)
Trade-off: Duplicated verification logic must remain consistent across languages.
Status: VERIFIED
Associated decisions: D01, D02

## F-004 — Runtime root and bundled-data separation

Purpose: Keeps mutable runtime evidence outside governed bundled benchmark data.
Problem: Operational writes could overwrite repository inputs or packaged evidence.
Decision: Runtime storage uses an absolute root and rejects the repository `data/` tree as that root.
Reason: VERIFIED — configuration fails on relative paths and unsafe overlap.
Mechanism: `loadRuntimeConfig` resolves roots; production PM2 requires absolute runtime and upload paths.
Authority: Runtime root contains workspaces, jobs, commits, deployments, and pointers; bundled `data/` remains repository content.
Failure prevented: Runtime mutation of bundled datasets and ambiguous relative-path deployment behavior.
Evidence:
- implementation: `lib/runtime/config.ts`; `analytics/runtime_context.py`; `ecosystem.config.cjs`
- test: `tests/test_runtime_workspace_isolation.py`; `tests/production_release_contract.test.mjs`
- policy/schema: `config/runtime_workspace.schema.json`
- Git commit: `76cb822`; `1de9972` (`fix: complete B9.8 release hardening and compatibility`)
Trade-off: Operators must provision persistent absolute directories.
Status: VERIFIED
Associated decisions: D01, D18

## F-005 — Isolated runtime workspaces

Purpose: Gives each uploaded dataset a separate original, canonical, metadata, and log tree.
Problem: Concurrent or repeated workflows must not share intermediate files.
Decision: UUID workspaces are created exclusively with contained paths and mode-restricted directories.
Reason: VERIFIED — workspace creation rejects collisions and removes partial creation failures.
Mechanism: `workspacePaths` constructs fixed subpaths; upload writes are exclusive; metadata binds workspace, dataset, and hashes.
Authority: Workspace evidence authorizes later assessment or Quick Forecast handoff, but is not published forecast authority.
Failure prevented: Cross-request input mixing, overwrite, and path escape.
Evidence:
- implementation: `lib/runtime/paths.ts`; `lib/runtime/store.ts`; `app/api/runtime/validate/route.ts`
- test: `tests/test_runtime_workspace_isolation.py`; `tests/test_runtime_dataset_identity.py`
- policy/schema: `config/runtime_workspace.schema.json`
- Git commit: `76cb822`
Trade-off: Workspace cleanup and capacity remain single-host operational duties.
Status: VERIFIED
Associated decisions: D01, D02

## F-006 — File-backed queue and supervised worker reliability

Purpose: Persists job state across request completion and worker restarts.
Problem: Analytical work outlives HTTP responses and may stop mid-execution.
Decision: Jobs move through pending, running, completed, and failed directories; one worker heartbeats, times out, and recovers stale records.
Reason: VERIFIED — recovery distinguishes already committed work from abandoned staging.
Mechanism: Exclusive rename claims jobs; 15-second heartbeat; 90-second stale threshold; process-group termination; typed timeout failures.
Authority: Completed status requires verification of the committed evidence family.
Failure prevented: Duplicate claims, indefinite hangs, abandoned process survival, and committed work reported as failed.
Evidence:
- implementation: `analytics/runtime_worker.py` (`claim_one`, `recover_stale_jobs`, `execute_claimed`)
- test: `tests/test_runtime_worker_concurrency.py`; `tests/test_runtime_job_runner.py`
- policy/schema: `config/runtime_job.schema.json`
- Git commit: `be179e6` (`feat: add governed drift monitoring and runtime resilience`); `1de9972`
Trade-off: The queue is local and serial; it is not a distributed scheduler.
Status: VERIFIED
Associated decisions: D18, D19

## F-007 — Lost-response reconciliation and current authority

Purpose: Recovers a started operation when the client did not receive its first response.
Problem: Retrying after a network loss could enqueue duplicate logical work or consume stale authority.
Decision: Exclusive start markers and expected pointer hashes make identical retries read/recovery operations.
Reason: VERIFIED — current assignment and forecast pointers are rechecked before handoff and publication.
Mechanism: A workspace marker binds request identity to job/run IDs; readers verify the current pointer and its referenced hashes.
Authority: Deployment `latest.json` and model-assignment `latest.json` identify current committed state; historical directories do not.
Failure prevented: Duplicate runs, stale-pointer use, and historical evidence being mistaken for current authority.
Evidence:
- implementation: `app/api/runtime/runs/quick/route.ts`; `lib/runtime/active-model-resolver.ts`; `lib/runtime/dashboard-reader.ts`
- test: `tests/runtime_quick_routes.test.mjs`; `tests/runtime_active_model_resolver.test.mjs`
- policy/schema: `config/runtime_latest.schema.json`; `config/runtime_model_assignment_latest.schema.json`
- Git commit: `7a617d5` (`fix: separate current and historical forecast evidence`); `a3956b5` (`feat: complete governed quick forecast handoff`)
Trade-off: Recovery depends on retained markers and exact request identity.
Status: VERIFIED
Associated decisions: D01, D08

# B. Validation engine

## F-008 — Upload boundary validation

Purpose: Rejects oversized, binary, malformed, or structurally invalid CSV uploads before analytical execution.
Problem: Uploaded bytes are untrusted and may exhaust memory or bypass CSV assumptions.
Decision: Bound request bodies, restrict MIME types, inspect controls/NULs, and validate row widths and headers.
Reason: VERIFIED — validation occurs before workspace handoff or model execution.
Mechanism: `readBoundedFormData` and `inspectCsvUpload` inspect declared and streamed size plus CSV shape.
Authority: Creates only inspected upload metadata and hashes; it does not approve a dataset.
Failure prevented: Oversized requests, apparent binary input, duplicate headers, and inconsistent CSV records.
Evidence:
- implementation: `lib/http/request-body.ts`; `lib/runtime/uploads.ts`; `app/api/runtime/validate/route.ts`
- test: `tests/request_body_security.test.mjs`; `tests/test_runtime_input_validation.py`
- policy/schema: `config/runtime_workspace.schema.json`
- Git commit: `76cb822`; `1de9972`
Trade-off: Parsing the complete bounded upload consumes memory.
Status: VERIFIED
Associated decisions: D01, D17

## F-009 — Dataset schema and canonical input handling

Purpose: Converts accepted uploads into fixed canonical case and climate contracts.
Problem: Model code requires consistent columns, types, geography, period order, and aligned weekly coverage.
Decision: Validate raw inputs, write deterministic canonical CSVs, and bind them to a dataset identity.
Reason: VERIFIED — invalid datasets produce structured validation evidence without fitting a model.
Mechanism: `runtime_validate.py` invokes `input_validation.py`, checks exact required fields, chronology, values, source, and cross-source alignment.
Authority: Canonical files plus `validation.json` become the only input accepted by later runtime jobs.
Failure prevented: Schema drift, duplicate weeks, geography mixing, invalid numeric ranges, and raw-file bypass.
Evidence:
- implementation: `analytics/runtime_validate.py`; `analytics/input_validation.py`
- test: `tests/test_input_validation.py`; `tests/test_runtime_input_validation.py`
- policy/schema: `config/runtime_workspace.schema.json`
- Git commit: `76cb822`
Trade-off: Exact contracts reject aliases and partially compatible datasets.
Status: VERIFIED
Associated decisions: D03

## F-010 — Feature contract and order identity

Purpose: Fixes the model input vector to 18 named features in one order.
Problem: Same-named features in a different order can change predictions without changing model ID.
Decision: Policies, registry candidates, assignments, and forecasts carry one feature-order SHA-256.
Reason: APPROVED BY MEHERAB — The contract represents recent dengue burden, lagged climate, short-term trend/rolling behavior, and seasonal/calendar effects using pre-prediction information. The compact set limits leakage and unnecessary dimensionality; it is not exhaustive or scientifically optimal.
Mechanism: Feature construction emits the governed columns; validators compare count, required names, and order hash across evidence.
Authority: The current assessment/lifecycle policies and candidate registry define compatible feature identity.
Failure prevented: Column substitution, missing features, and model/feature-order mismatch.
Evidence:
- implementation: `analytics/feature_engineering.py` (`FEATURE_COLUMNS`); `analytics/model_candidates.py`
- test: `tests/test_candidate_model_provenance.py`; `tests/test_runtime_dataset_identity.py`
- policy/schema: `config/deployments/dhaka_south/assessment_policy.json`; `config/candidate_models.json`
- Git commit: `76cb822`; `fdc5362` (`refactor: generalize governed candidate registration`)
Trade-off: Feature changes require coordinated registry, policy, evidence, and assignment changes.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D03, D04

## F-011 — Temporal leakage auditor

Purpose: Verifies that feature values and validation folds use only permitted historical information.
Problem: A future target or current-row value can make retrospective scores invalid.
Decision: Apply a governed feature-availability policy and audit every fold before candidate fitting.
Reason: VERIFIED — commit `5925c54` explicitly hardens validation against leakage.
Mechanism: `temporal_leakage.py` validates policy SHA, feature lags, training/validation indexes, purge, and matrix hashes.
Authority: A failed audit disqualifies assessment evidence from commitment.
Failure prevented: Future-label leakage, unshifted rolling features, and fold identity changes.
Evidence:
- implementation: `analytics/temporal_leakage.py`; `analytics/feature_engineering.py`
- test: `tests/test_temporal_leakage.py`; `tests/test_rolling_validation_provenance.py`
- policy/schema: `config/deployments/dhaka_south/feature_availability_policy.json`
- Git commit: `5925c54` (`feat: harden temporal validation against leakage`)
Trade-off: The auditor rejects data that cannot satisfy exact temporal provenance.
Status: VERIFIED
Associated decisions: D03

## F-012 — Expanding-window plan and target-horizon purge

Purpose: Evaluates candidates on successive future weeks using only earlier labelled rows.
Problem: Random splitting leaks temporal structure and the two-week target is unavailable near each forecast origin.
Decision: Use expanding training, one-row validation, a one-row embargo, and a two-week target contract with 52–68 recent folds.
Reason: APPROVED BY MEHERAB — Two weeks provides preparedness lead time while remaining close to current dengue conditions. It is a planning horizon, not clinical prediction; the rationale for the exact initial-window and 52–68 fold limits remains undocumented.
Mechanism: Policy precomputes fold indexes; older rows stay in training while validation advances chronologically.
Authority: The assessment policy controls the common fold plan; candidates cannot alter it.
Failure prevented: Future-period training, label overlap, shuffled evaluation, and candidate-selected windows.
Evidence:
- implementation: `analytics/validation_backtest.py`; `analytics/temporal_leakage.py`
- test: `tests/test_rolling_validation.py`; `tests/test_runtime_dynamic_folds.py`
- policy/schema: `config/deployments/dhaka_south/assessment_policy.json`; `config/rolling_validation.schema.json`
- Git commit: `5925c54`
Trade-off: Early folds train on fewer rows; newer evidence is capped at 68 validation folds.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Remaining rationale status: UNRESOLVED — Exact rolling-plan constants.
Associated decisions: D03

## F-013 — Fold-local preprocessing

Purpose: Fits candidate preprocessing only on each fold's training rows.
Problem: Scaling on the full dataset leaks validation-distribution information.
Decision: Scaled candidates use `StandardScaler` with `fit_scope=fold_training_rows_only`; tree candidates use no scaler.
Reason: VERIFIED — registry identities and tests enforce preprocessing type and scope.
Mechanism: Trusted adapters build a fresh estimator/preprocessor per fold and fit only training matrices.
Authority: Candidate registry fixes preprocessing identity; runtime input cannot override it.
Failure prevented: Full-dataset preprocessing leakage and candidate-specific preprocessing mutation.
Evidence:
- implementation: `analytics/model_candidates.py`; `analytics/model_factory.py`
- test: `tests/test_candidate_models.py`; `tests/test_temporal_leakage.py`
- policy/schema: `config/candidate_models.json`
- Git commit: `fdc5362`; `5925c54`
Trade-off: Repeated fitting increases assessment time.
Status: VERIFIED
Associated decisions: D03, D04

## F-014 — Common fold plan and candidate eligibility

Purpose: Compares candidates on identical planned periods.
Problem: A failing candidate could otherwise remove difficult folds and improve its apparent rank.
Decision: Precompute one plan; require eligible candidates to complete every planned fold; never shrink the plan after failures.
Reason: VERIFIED — policy states candidate outcomes may not change the plan.
Mechanism: Minimum rows/features are checked before execution; failed folds exclude that candidate while preserving other results and the plan.
Authority: Assessment policy determines eligibility; the worker records candidate status and failure evidence.
Failure prevented: Intersection-only scoring, candidate-controlled evaluation conditions, and silent fold removal.
Evidence:
- implementation: `analytics/runtime_assessment_policy.py`; `analytics/runtime_assessment.py`
- test: `tests/test_runtime_flexible_assessment.py`; `tests/test_candidate_registration_generalization.py`
- policy/schema: `config/deployments/dhaka_south/assessment_policy.json`
- Git commit: `fdc5362`; `5925c54`
Trade-off: One failed fold can make a candidate non-selectable despite useful partial evidence.
Status: VERIFIED
Associated decisions: D03, D04

# C. SHA-256 and evidence integrity

## F-015 — Canonical hashing

Purpose: Produces stable identities for policies, formulas, snapshots, and structured requests.
Problem: Equivalent JSON formatting must not create different authority identities.
Decision: Hash canonical JSON with sorted keys, compact separators, UTF-8, and explicit excluded self-hash fields.
Reason: VERIFIED — policy loaders recompute and compare canonical digests.
Mechanism: Python and TypeScript canonicalizers serialize the same governed object before SHA-256.
Authority: Canonical digest binds logical configuration content, not filename or display ID.
Failure prevented: Whitespace-dependent identity and undetected structured-policy changes.
Evidence:
- implementation: `analytics/runtime_policy.py`; `analytics/formula_registry.py`; `lib/runtime/preparedness-authority.ts`
- test: `tests/test_formula_registry.py`; `tests/runtime_lifecycle_contract_parity.test.mjs`
- policy/schema: policy files carrying `policySha256`
- Git commit: `6ce2f09`; `d3a3538`
Trade-off: Every implementation must use the same canonicalization rules.
Status: VERIFIED
Associated decisions: D02, D12

## F-016 — SHA-256 artifact identity

Purpose: Binds downstream authority to exact artifact bytes.
Problem: Names and IDs alone do not prove content is unchanged.
Decision: Commit records store SHA-256 for required artifacts and downstream evidence repeats source hashes.
Reason: VERIFIED — commit and reader code reject digest mismatch.
Mechanism: Files are hashed after staging writes; commit validators reconcile internal references before publication.
Authority: Hashes identify content; they do not provide physical WORM storage or prevent authorized deletion.
Failure prevented: Silent artifact replacement, stale references, and mismatched evidence.
Evidence:
- implementation: `analytics/runtime_commit.py`; `analytics/runtime_assessment_commit.py`; `lib/runtime/decision-store.ts`
- test: `tests/test_runtime_commit.py`; `tests/test_runtime_assessment_commit.py`
- policy/schema: `config/runtime_commit.schema.json`; `config/runtime_assessment_commit.schema.json`
- Git commit: `76cb822`; `23ccf33` (`fix: stabilize governed runtime before B6`)
Trade-off: Integrity verification adds I/O and cannot prove who authorized a change.
Status: VERIFIED
Associated decisions: D02

## F-017 — Commit and pointer hashes

Purpose: Links current pointers to exact committed bundles.
Problem: A pointer can reference a valid ID while its commit or presentation artifacts have changed.
Decision: Latest pointers contain commit-record and key-artifact hashes; assignment pointers contain assignment-commit hashes.
Reason: VERIFIED — readers recompute each referenced hash before returning authority.
Mechanism: Commit is published first; pointer publication occurs under a deployment lock after re-verification.
Authority: Pointer selects current state; commit proves the referenced bundle.
Failure prevented: Stale-pointer use, pointer/artifact mismatch, and ID-only authority resolution.
Evidence:
- implementation: `analytics/runtime_commit.py`; `lib/runtime/dashboard-reader.ts`; `lib/runtime/active-model-resolver.ts`
- test: `tests/runtime_active_model_resolver.test.mjs`; `tests/runtime_evidence_authority_separation.test.mjs`
- policy/schema: `config/runtime_latest.schema.json`; `config/runtime_model_assignment_latest.schema.json`
- Git commit: `92807d3` (`feat: enforce B6 active-model authority parity`); `7a617d5`
Trade-off: Pointer repair requires controlled reconciliation, not manual ID replacement.
Status: VERIFIED
Associated decisions: D02, D07

## F-018 — Schema verification on write and read

Purpose: Enforces evidence shape, types, enums, required fields, and closed objects.
Problem: Correct hashes do not prove semantic contract compatibility.
Decision: Validate artifacts before commit and validate authority evidence again when read.
Reason: VERIFIED — Python uses Draft 2020-12; TypeScript readers use strict schema checks and explicit reconciliation.
Mechanism: Each evidence family maps required files to versioned JSON schemas.
Authority: Only schema-valid, hash-valid evidence can become consumable authority.
Failure prevented: Unknown fields, version drift, missing bindings, and structurally valid but incompatible records.
Evidence:
- implementation: `analytics/runtime_commit.py`; `lib/runtime/strict-json-schema.ts`; runtime readers
- test: `tests/test_runtime_forecast_outcome_schemas.py`; `tests/runtime_lifecycle_contract_parity.test.mjs`
- policy/schema: `config/runtime_*.schema.json`
- Git commit: `1de9972`; `d3a3538`
Trade-off: Schema evolution needs explicit compatibility paths.
Status: VERIFIED
Associated decisions: D02, D19

## F-019 — Staging and commit-last publication

Purpose: Keeps partial output outside committed evidence collections.
Problem: A crash during artifact generation can leave a plausible but incomplete directory.
Decision: Generate into family-specific staging, validate all artifacts, write commit last, atomically move, then publish pointer.
Reason: VERIFIED — workers fail jobs that exit without a valid commit.
Mechanism: Staging paths are UUID-bound; `os.replace` publishes the bundle; directory fsync precedes pointer update.
Authority: Staging has no read authority; only committed directories with valid commit records qualify.
Failure prevented: Partial bundle visibility and process-exit-as-success.
Evidence:
- implementation: `analytics/runtime_commit.py`; `analytics/runtime_assessment_commit.py`; `analytics/runtime_model_lifecycle_commit.py`
- test: `tests/test_runtime_finalization_stability.py`; `tests/test_product_v2_archives.py`
- policy/schema: commit schemas for each evidence family
- Git commit: `76cb822`; `59bf9ee` (`checkpoint: close governed model lifecycle B4`)
Trade-off: Interrupted staging requires cleanup or controlled recovery.
Status: VERIFIED
Associated decisions: D02, D19

## F-020 — Atomic pointer publication and locking

Purpose: Serializes current-authority changes and prevents torn JSON.
Problem: Concurrent publishers could overwrite newer authority or expose partial pointer bytes.
Decision: Use exclusive lock files plus temporary-write, fsync, and replace for JSON pointers.
Reason: VERIFIED — commit code acquires deployment/assignment locks and checks expected current authority.
Mechanism: Lock acquisition has bounded timeout; atomic JSON writes replace same-filesystem targets.
Authority: The winning locked publication defines the current pointer.
Failure prevented: Lost updates, torn pointer reads, and concurrent conflicting assignments.
Evidence:
- implementation: `analytics/runtime_commit.py`; `analytics/runtime_model_lifecycle_commit.py`; `lib/runtime/store.ts`
- test: `tests/test_runtime_assessment_locking.py`; `tests/test_runtime_worker_concurrency.py`
- policy/schema: latest-pointer schemas
- Git commit: `cfe0290` (`feat: add governed dynamic model assignment workflow`); `be179e6`
Trade-off: Lock files require stale-lock recovery and limit write concurrency.
Status: VERIFIED
Associated decisions: D02, D07

## F-021 — Path containment and read-only committed evidence

Purpose: Restricts runtime operations to expected roots and discourages post-commit mutation.
Problem: User-derived IDs or symlinks could escape storage; later writes could invalidate evidence.
Decision: Resolve and contain every path, reject runtime-root aliases/symlinks, validate UUIDs, then chmod committed trees read-only.
Reason: VERIFIED — containment is enforced in both languages.
Mechanism: `assertContained`/`require_within` reject escapes; `_make_immutable` removes write bits after commit.
Authority: Read-only mode is a local filesystem control, not physical immutability and not deletion prevention.
Failure prevented: Traversal, workspace escape, accidental committed-file rewrite, and unsafe aliases.
Evidence:
- implementation: `lib/runtime/paths.ts`; `lib/runtime/store.ts`; `analytics/runtime_context.py`; `analytics/runtime_commit.py`
- test: `tests/test_runtime_workspace_isolation.py`; `tests/test_runtime_pipeline_isolation.py`
- policy/schema: UUID patterns in runtime schemas
- Git commit: `76cb822`; `1de9972`
Trade-off: Permissions differ by platform and privileged operators can still alter or delete files.
Status: VERIFIED
Associated decisions: D02, D17

# D. Model isolation

Model isolation means candidate failures, parameters, preprocessing, identity, fold conditions, and assessment evidence are separated. It does not mean containers or separate worker processes per candidate.

## F-022 — Trusted model adapters

Purpose: Constructs only registered estimator families through repository code.
Problem: Dynamic imports or browser-defined constructors would bypass governed behavior.
Decision: Map candidate IDs to explicit adapter implementations for scikit-learn and trusted local wrappers.
Reason: VERIFIED — unknown IDs and family/config mismatches are rejected.
Mechanism: `build_candidate_estimator` dispatches to fixed builders, including Poisson GAM and negative-binomial adapters.
Authority: Code plus registry controls constructible model families.
Failure prevented: Arbitrary estimator loading and candidate-ID/family substitution.
Evidence:
- implementation: `analytics/model_factory.py`; `analytics/sklearn_poisson_gam.py`; `analytics/statsmodels_negative_binomial.py`
- test: `tests/test_product_v2_model_adapters.py`; `tests/test_candidate_models.py`
- policy/schema: `config/candidate_models.schema.json`
- Git commit: `fdc5362`; `33bd21e` (`feat: add governed Poisson GAM candidate`)
Trade-off: New families require code, registry, policy, and tests.
Status: VERIFIED
Associated decisions: D04

## F-023 — Frozen candidate configuration

Purpose: Makes repeated assessment and operational fitting use the same declared parameters.
Problem: Runtime tuning or browser parameters would create unrecorded model variants.
Decision: Store fixed hyperparameters, preprocessing identity, library identity, seed controls, and parameter SHA in the registry.
Reason: VERIFIED — registry declares runtime search and browser parameters false; routes reject extra fields.
Mechanism: Loaders canonicalize parameters, verify hashes, and pass the frozen values to adapters.
Authority: Candidate registry defines configuration; requests may select only governed evidence transitions.
Failure prevented: Ungoverned tuning, hidden seed changes, and browser-controlled model behavior.
Evidence:
- implementation: `analytics/model_candidates.py`; `analytics/model_factory.py`; runtime routes
- test: `tests/test_candidate_registry_v2.py`; `tests/test_candidate_model_provenance.py`
- policy/schema: `config/candidate_models.json`; `config/candidate_models.schema.json`
- Git commit: `fdc5362`
Trade-off: Registry changes are required to explore new configurations.
Status: VERIFIED
Associated decisions: D04

## F-024 — Candidate execution and preprocessing isolation

Purpose: Produces fold evidence independently for each eligible candidate.
Problem: Shared mutable estimators or preprocessing could let one candidate affect another.
Decision: Build fresh candidate-specific estimator/preprocessing state for each fold while reusing only the precommitted common plan.
Reason: VERIFIED — candidate records carry separate fold results, errors, metrics, and identities.
Mechanism: Assessment loops over prequalified candidates and folds; candidate-local exceptions become failed-fold evidence.
Authority: No candidate controls another candidate's parameters, preprocessing, or fold membership.
Failure prevented: Cross-candidate fitted-state leakage and one failure aborting all completed candidate evidence.
Evidence:
- implementation: `analytics/runtime_assessment.py`; `analytics/validation_backtest.py`
- test: `tests/test_runtime_flexible_assessment.py`; `tests/test_candidate_registration_generalization.py`
- policy/schema: `config/runtime_rolling_validation.schema.json`
- Git commit: `fdc5362`; `5925c54`
Trade-off: Independent fitting repeats work and increases assessment duration.
Status: VERIFIED
Associated decisions: D03, D04

## F-025 — Candidate failure containment

Purpose: Preserves valid evidence from other candidates when one candidate fails.
Problem: Numerical convergence or domain failure in one family must not rewrite comparison conditions.
Decision: Record candidate-specific failure; exclude it from selection; retain the common plan and other candidates.
Reason: VERIFIED — registry failure policy and assessment policy require this behavior.
Mechanism: Fold errors increment failed counts; selection requires zero failures and every planned fold.
Authority: Failure changes only that candidate's eligibility, not the fold plan or current assignment.
Failure prevented: Whole-assessment abort, fold-plan shrinkage, and failed-candidate selection.
Evidence:
- implementation: `analytics/runtime_assessment.py`; `analytics/runtime_assessment_policy.py`
- test: `tests/test_runtime_flexible_assessment.py`; `tests/test_poisson_gam_governed_workflow.py`
- policy/schema: `config/candidate_models.json`; active assessment policy
- Git commit: `33bd21e`; `5925c54`
Trade-off: A transient candidate failure removes it from that assessment.
Status: VERIFIED
Associated decisions: D03, D04

# E. Candidate model registry

## F-026 — Baseline and learned candidate classes

Purpose: Separates reference comparators from assignable learned models.
Problem: A simple baseline can be informative or win technically without being supported for operational fitting.
Decision: Registry candidates carry `candidate_class`, `selection_role`, `selectable`, and deployability classification.
Reason: VERIFIED — policies prohibit baseline approval and assignment.
Mechanism: Assessment evaluates baselines and learned candidates; ranking/decision filters enforce deployable learned eligibility.
Authority: Baselines affect comparison evidence only; learned selectable candidates may enter later governance.
Failure prevented: Treating a comparison baseline as an operational model.
Evidence:
- implementation: `analytics/model_candidates.py`; `lib/runtime/decision-policy.ts`
- test: `tests/test_candidate_models.py`; `tests/test_product_v2_assessment_policy.py`
- policy/schema: `config/candidate_models.json`; active decision policy
- Git commit: `fdc5362`
Trade-off: A baseline winner can leave no adoptable technical winner.
Status: VERIFIED
Associated decisions: D04, D05

## F-027 — Candidate identity registry

Purpose: Gives every candidate a stable ID, family, parameters, preprocessing, feature order, and constraints.
Problem: A model name alone cannot distinguish materially different configurations.
Decision: Store complete candidate identity in a schema-validated, raw-file-hashed registry.
Reason: VERIFIED — assessments, decisions, assignments, and forecasts reconcile registry and parameter hashes.
Mechanism: Registry loaders reject duplicate IDs, incorrect hashes, unsupported roles, and identity mismatches.
Authority: The active policy's registry SHA selects the allowed candidate universe.
Failure prevented: Ambiguous model identity and cross-version configuration substitution.
Evidence:
- implementation: `analytics/model_candidates.py`; `lib/runtime/decision-policy.ts`
- test: `tests/test_candidate_registry_v2.py`; `tests/test_candidate_model_provenance.py`
- policy/schema: `config/candidate_models.json`; `config/candidate_models.schema.json`
- Git commit: `fdc5362`; `33bd21e`
Trade-off: Registry byte or semantic changes invalidate prior active-policy compatibility unless archived handling exists.
Status: VERIFIED
Associated decisions: D04

## F-028 — Exact candidate-family selection

Purpose: Defines the current baseline and learned comparison set.
Problem: The system needs a bounded candidate set for governed comparison.
Decision: Current registry includes comparison baselines and fixed linear, count, tree, ensemble, GAM, and negative-binomial families.
Reason: APPROVED BY MEHERAB — Families compare baseline, linear, count, tree/ensemble, and smooth nonlinear assumptions. Frozen configurations keep assessment deterministic and prevent ungoverned tuning; the exact hyperparameter values lack a stronger recorded empirical rationale.
Mechanism: Registry entries enumerate candidates and trusted adapters implement them.
Authority: Candidate presence permits assessment only; later stages still require eligibility and governance.
Failure prevented: Unbounded runtime model submission.
Evidence:
- implementation: `config/candidate_models.json`; `analytics/model_factory.py`
- test: `tests/test_candidate_registration_generalization.py`; `tests/test_candidate_models.py`
- policy/schema: `config/candidate_models.schema.json`
- Git commit: `fdc5362`; `33bd21e`
Trade-off: The bounded set may omit better families; exact selection rationale needs human input.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Remaining rationale status: UNRESOLVED — Exact per-model hyperparameter values.
Associated decisions: D04

# F. Assessment engine

## F-029 — Rolling-origin candidate assessment

Purpose: Executes governed out-of-fold comparison on validated uploaded data.
Problem: Candidate performance must be measured on later periods without changing current operational authority.
Decision: Run each eligible candidate on the common expanding-window plan and record fold predictions.
Reason: VERIFIED — assessment and operational forecast are separate job kinds and evidence families.
Mechanism: Validation evidence is rechecked; folds run; metrics, recommendation, calibration, and provenance artifacts are staged.
Authority: Creates assessment evidence only; it cannot assign or forecast operationally.
Failure prevented: In-sample ranking and assessment side effects on current deployment state.
Evidence:
- implementation: `analytics/runtime_assessment.py`; `analytics/validation_backtest.py`
- test: `tests/test_runtime_assessment_policy.py`; `tests/runtime_assessment_routes.test.mjs`
- policy/schema: active assessment policy; `config/runtime_assessment.schema.json`
- Git commit: `4d6a03b`; `5925c54`
Trade-off: Repeated rolling fits are computationally costly.
Status: VERIFIED
Associated decisions: D03, D05

## F-030 — Assessment metrics, eligibility, and failures

Purpose: Summarizes candidate errors and determines selection eligibility.
Problem: A single aggregate score can hide missing folds or candidate execution failure.
Decision: Record MAE, RMSE, WAPE, median and maximum absolute error, fold counts, status, and failure details; require all planned folds.
Reason: VERIFIED — comparison policy reconciles metrics with fold-level evidence.
Mechanism: Candidate summaries derive from raw fold predictions; incomplete or failed candidates remain evidence but are not selectable.
Authority: Eligibility gates ranking; it does not grant use authorization.
Failure prevented: Ranking partial evidence as complete and suppressing numerical failures.
Evidence:
- implementation: `analytics/runtime_assessment.py`; `analytics/runtime_assessment_evidence.py`
- test: `tests/test_runtime_candidate_comparison.py`; `tests/test_runtime_assessment_evidence.py`
- policy/schema: `config/runtime_candidate_comparison.schema.json`; active assessment policy
- Git commit: `fdc5362`; `5925c54`
Trade-off: Strict completeness can reduce the selectable set.
Status: VERIFIED
Associated decisions: D05

## F-031 — Assessment evidence commit

Purpose: Publishes a self-contained, content-bound assessment bundle.
Problem: Ranking and winner claims must be reproducible from exact folds, policy, registry, and validation inputs.
Decision: Commit summary, rolling validation, comparison, recommendation, selected candidate, model features, and policy evidence without updating forecast latest.
Reason: VERIFIED — assessment commits declare `latestPointerUpdated: false`.
Mechanism: Commit validator checks schemas, hashes, winner reconciliation, fold plan, validation record, and registry identity before atomic move.
Authority: The commit can support a later decision or lifecycle action; it is not current forecast authority.
Failure prevented: Decision from incomplete, mutable, or unbound assessment output.
Evidence:
- implementation: `analytics/runtime_assessment_commit.py`; `lib/runtime/decision-store.ts`
- test: `tests/test_runtime_assessment_commit.py`; `tests/runtime_evidence_authority_separation.test.mjs`
- policy/schema: `config/runtime_assessment_commit.schema.json`
- Git commit: `4d6a03b`; `7249159` (`feat: connect governed decision and approved forecast workflow`)
Trade-off: Assessment bundles retain duplicate evidence for auditability.
Status: VERIFIED
Associated decisions: D02, D05

# G. Ranking engine

## F-032 — Primary MAE ranking

Purpose: Orders eligible learned candidates by a declared primary error metric.
Problem: Winner selection must not depend on UI sorting or operator-selected weights.
Decision: Lowest MAE is primary; weighted aggregate scores and client metric weights are prohibited.
Reason: APPROVED BY MEHERAB — MAE remains interpretable in dengue-case counts and is less dominated by unusually large weekly errors than squared-error metrics. Secondary metrics discriminate further.
Mechanism: Server-side ordering consumes committed eligible summaries and applies tolerance-aware comparisons.
Authority: Ranking derives technical-winner evidence only.
Failure prevented: Browser-defined ranking and mutable metric weighting.
Evidence:
- implementation: `lib/runtime/assessment-ordering.ts`; `analytics/runtime_assessment_evidence.py`
- test: `tests/test_runtime_candidate_comparison.py`; `tests/runtime_assessment_routes.test.mjs`
- policy/schema: active assessment policy `comparison_policy`
- Git commit: `fdc5362`; `5925c54`
Trade-off: MAE may not represent every operational loss function.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D05

## F-033 — Deterministic tie-break sequence

Purpose: Produces the same ordering from the same committed evidence.
Problem: Equal or near-equal MAE can otherwise yield platform- or input-order-dependent winners.
Decision: Apply declared tolerance then RMSE, WAPE, median absolute error, maximum absolute error, complexity rank, and stable identity ordering.
Reason: APPROVED BY MEHERAB — RMSE, WAPE, and distributional errors provide secondary discrimination; complexity rank and stable identity remove ambiguity when predictive metrics tie. The sequence is deterministic by design.
Mechanism: Python evidence generation and TypeScript presentation use the policy sequence.
Authority: The policy controls tie resolution; operators do not.
Failure prevented: Nondeterministic winner selection and client-order effects.
Evidence:
- implementation: `lib/runtime/assessment-ordering.ts`; `analytics/runtime_assessment_evidence.py`
- test: `tests/runtime_assessment_routes.test.mjs`; `tests/test_runtime_candidate_comparison.py`
- policy/schema: active assessment policy `tie_sequence`
- Git commit: `fdc5362`
Trade-off: Later tie-break metrics encode value judgments not justified in repository history.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D05

## F-034 — Technical winner

Purpose: Records the deterministic best eligible learned candidate for one assessment.
Problem: Technical comparison must be preserved independently of later human choice.
Decision: Derive winner server-side and store it in reconciled assessment artifacts; do not auto-assign it.
Reason: VERIFIED — policy labels an unthresholded winner `evidence_only` and prohibits automatic adoption.
Mechanism: Ranking selects one eligible learned candidate completing all folds; commit validation cross-checks every winner reference.
Authority: Technical evidence only; it does not create one-run or persistent deployment authority.
Failure prevented: Client-selected winner and conflation of comparative performance with deployment approval.
Evidence:
- implementation: `analytics/runtime_assessment_evidence.py`; `lib/runtime/decision-store.ts`
- test: `tests/test_product_v2_assessment_evidence.py`; `tests/runtime_phase_b_decision.test.mjs`
- policy/schema: active assessment and decision policies
- Git commit: `0823eb5` (`feat: connect governed assignment and assessment diagnostics`); `4d6a03b`
Trade-off: A technically ranked candidate still requires separate governance work.
Status: VERIFIED
Associated decisions: D05, D06

# H. Governance engine

Authority chain:

`Assessment → Technical winner → Human decision → Qualification → Assignment → Operational forecast`

Each arrow requires new committed evidence. No earlier state implies a later authority.

## F-035 — Human model-use decision

Purpose: Records a trusted operator's choice for one committed assessment.
Problem: Technical ranking alone does not establish permission to use a candidate.
Decision: Require an authenticated decision bound to the assessment summary hash and active decision policy.
Reason: VERIFIED — the policy declares operator decision required and institutional approval false.
Mechanism: The server verifies assessment age, hashes, winner, candidate status, registry, reason, and acknowledgements before commit.
Authority: May create one one-run authorization; it does not create persistent assignment.
Failure prevented: Automatic adoption, stale-assessment approval, and client-supplied arbitrary model use.
Evidence:
- implementation: `app/api/runtime/assessments/[assessmentId]/decisions/route.ts`; `lib/runtime/decision-store.ts`
- test: `tests/runtime_decision_routes.test.mjs`; `tests/test_runtime_decision.py`
- policy/schema: active decision policy; `config/runtime_decision.schema.json`
- Git commit: `7249159`; `605ac16`
Trade-off: Requires an explicit operator action for each governed transition.
Status: VERIFIED
Associated decisions: D06

## F-036 — Governed override

Purpose: Allows selection of an eligible learned non-winner without erasing the technical winner.
Problem: Human governance may need a different eligible candidate while preserving comparative evidence.
Decision: Permit only `eligible_non_winner` candidates from the committed assessment; retain original winner identity.
Reason: VERIFIED — override requirements are explicit in policy and decision evidence.
Mechanism: Request must name a committed eligible candidate; server rejects baselines, failed candidates, unknown IDs, and arbitrary parameters.
Authority: Creates one-run selected-model authority only after decision commit.
Failure prevented: Undocumented winner replacement and selection outside assessed candidates.
Evidence:
- implementation: `lib/runtime/decision-store.ts` (`recordDecision`)
- test: `tests/runtime_phase_b_decision.test.mjs`; `tests/test_product_v2_phase_b_decision.py`
- policy/schema: active decision policy `overrideRequirements`
- Git commit: `fdc5362`; `7249159`
Trade-off: Override flexibility is limited to fully eligible learned candidates.
Status: VERIFIED
Associated decisions: D06

## F-037 — Override reason and acknowledgements

Purpose: Captures why the technical winner was not selected and confirms known uncertainty limits.
Problem: An override without explicit intent is indistinguishable from accidental selection.
Decision: Require bounded reason text plus winner-not-selected and uncertainty-limitation acknowledgements.
Reason: VERIFIED — route and policy enforce exact keys and true acknowledgement flags.
Mechanism: Decision evidence stores reason, selection type, original winner, and acknowledgements.
Authority: Documents operator intent; it does not establish institutional approval.
Failure prevented: Silent override and unacknowledged point-only uncertainty risk.
Evidence:
- implementation: decision route; `lib/runtime/decision-store.ts`
- test: `tests/runtime_phase_b_decision.test.mjs`; `tests/runtime_authorization_guards.test.mjs`
- policy/schema: active decision policy; `config/runtime_decision.schema.json`
- Git commit: `7249159`
Trade-off: Text rationale quality remains a human responsibility.
Status: VERIFIED
Associated decisions: D06, D17

## F-038 — One-run authorization

Purpose: Limits a decision to one dataset-specific qualification forecast.
Problem: A decision record could otherwise become an open-ended deployment credential.
Decision: Create one authorization per final decision, one reservation, one run, no automatic retry, and consume after committed pointer publication.
Reason: VERIFIED — policy and authorization store implement this lifecycle.
Mechanism: Authorization is committed separately; forecast start reserves it; successful commit consumes it; recovery derives consumption from committed evidence.
Authority: Authorizes one approved/qualification forecast only.
Failure prevented: Authorization replay, multiple runs from one approval, and premature consumption before publication.
Evidence:
- implementation: `lib/runtime/decision-store.ts`; `app/api/runtime/decisions/[decisionId]/forecast/route.ts`
- test: `tests/test_runtime_authorization.py`; `tests/runtime_authorization_guards.test.mjs`
- policy/schema: `config/runtime_forecast_authorization.schema.json`; active decision policy
- Git commit: `7249159`; `a3956b5`
Trade-off: Failed nonrecoverable execution needs controlled intervention rather than automatic retry.
Status: VERIFIED
Associated decisions: D06, D07

## F-039 — Qualification transition

Purpose: Produces selected-model forecast evidence required before lifecycle assignment.
Problem: Assessment scores do not prove the selected model can complete the governed forecast path.
Decision: Fit the decision-selected model once under its one-run authorization and commit a qualification forecast.
Reason: VERIFIED — lifecycle commit validates the exact approved forecast and its decision/authorization chain.
Mechanism: Selected candidate identity, data, policy, fold plan, and feature contract are reverified before fitting.
Authority: Qualification proves workflow completion; it does not itself update model assignment.
Failure prevented: Assignment from ranking alone or from an unexecuted selected configuration.
Evidence:
- implementation: `analytics/runtime_approved_forecast.py`; `analytics/runtime_approved_forecast_commit.py`
- test: `tests/test_runtime_approved_forecast.py`; `tests/runtime_governed_forecast_workflow.test.mjs`
- policy/schema: `config/runtime_approved_forecast_commit.schema.json`
- Git commit: `7249159`; `cfe0290`
Trade-off: Reuses assessed data for workflow qualification; it is not a new untouched holdout.
Status: VERIFIED
Associated decisions: D06, D07

## F-040 — Persistent model assignment

Purpose: Establishes which governed model configuration Quick Forecast must use.
Problem: One-run approval must not silently become deployment-wide authority.
Decision: Require a separate lifecycle action and committed assignment evidence.
Reason: VERIFIED — lifecycle policy prohibits automatic promotion, rollback, and retention.
Mechanism: Lifecycle worker reconciles assessment, decision, authorization, qualification forecast, and expected current pointer before commit.
Authority: Assignment commit plus current assignment pointer controls operational model identity.
Failure prevented: Assessment or one-run forecast automatically changing the deployment model.
Evidence:
- implementation: `analytics/runtime_model_lifecycle.py`; `analytics/runtime_model_lifecycle_commit.py`
- test: `tests/test_product_v2_model_lifecycle.py`; `tests/runtime_model_assignment_routes.test.mjs`
- policy/schema: active lifecycle policy; `config/runtime_model_assignment.schema.json`
- Git commit: `cfe0290`; `dd2fc90`
Trade-off: Model change requires a longer evidence chain.
Status: VERIFIED
Associated decisions: D07

## F-041 — Assignment pointer

Purpose: Selects one current assignment without rewriting historical assignment bundles.
Problem: Operational forecasting needs a stable current authority while retaining prior decisions.
Decision: Publish deployment-scoped `model-assignment/latest.json` with assignment and commit hashes.
Reason: VERIFIED — readers verify pointer, assignment, commit, registry, policy, and prior linkage.
Mechanism: Pointer update occurs under assignment lock after committed bundle verification and expected-pointer check.
Authority: The verified pointer is current operational model authority.
Failure prevented: Directory recency, filename order, or stale UI state selecting a model.
Evidence:
- implementation: `analytics/runtime_model_lifecycle_commit.py`; `lib/runtime/active-model-resolver.ts`
- test: `tests/runtime_active_model_resolver.test.mjs`; `tests/test_product_v2_active_model_resolver.py`
- policy/schema: `config/runtime_model_assignment_latest.schema.json`
- Git commit: `92807d3`; `cfe0290`
Trade-off: Pointer loss makes current authority unavailable even if history remains.
Status: VERIFIED
Associated decisions: D07

## F-042 — First and replacement assignment

Purpose: Distinguishes initial deployment authority from later model replacement.
Problem: A replacement must prove what it supersedes and reject concurrent pointer change.
Decision: First assignment requires no prior pointer; replacement records prior assignment/commit and verifies the expected pointer SHA.
Reason: VERIFIED — lifecycle schemas and commit reconciliation enforce action-specific fields.
Mechanism: Assignment action and previous authority are captured in content-bound committed evidence before pointer replacement.
Authority: Successful pointer publication makes the new assignment current; prior bundles stay historical.
Failure prevented: Lost-update replacement and broken assignment lineage.
Evidence:
- implementation: `analytics/runtime_model_lifecycle_commit.py`; `app/api/runtime/model-assignments/route.ts`
- test: `tests/test_runtime_model_assignment_cli.py`; `tests/runtime_model_assignment_routes.test.mjs`
- policy/schema: assignment and lifecycle decision schemas
- Git commit: `cfe0290`; `2c19a59` (`fix: preserve canonical lifecycle assignment identities`)
Trade-off: Operators must submit current expected hashes for replacement.
Status: VERIFIED
Associated decisions: D07

## F-043 — Current authority resolution

Purpose: Resolves the exact model family/configuration permitted for operational fitting.
Problem: Profile defaults or historical assignments can diverge from current governed authority.
Decision: Resolve only the verified current assignment for active P2 Quick Forecast; fail closed on mismatch.
Reason: VERIFIED — profile fallback is disabled in current policy.
Mechanism: Readers reconcile pointer, assignment commit, assessment source, candidate registry, parameter, preprocessing, feature order, and lifecycle policy.
Authority: Returns an authority snapshot SHA consumed and rechecked by the forecast worker and committer.
Failure prevented: Default-model fallback, historical-version leakage, and assignment mutation during a run.
Evidence:
- implementation: `lib/runtime/active-model-resolver.ts`; `analytics/runtime_active_model.py`
- test: `tests/runtime_active_model_resolver.test.mjs`; `tests/test_product_v2_active_model_resolver.py`
- policy/schema: active Quick Forecast and lifecycle policies
- Git commit: `92807d3`; `1de9972`
Trade-off: Any broken link makes operational forecasting unavailable.
Status: VERIFIED
Associated decisions: D07, D08

## F-044 — Reassessment boundary

Purpose: Keeps new comparison evidence separate from current assignment.
Problem: New data or monitoring signals could otherwise silently replace the operational model.
Decision: Reassessment creates a new assessment only; a separate human/lifecycle chain is required for assignment change.
Reason: VERIFIED — monitoring policies prohibit automatic reassessment and assignment.
Mechanism: Assessment never updates deployment or assignment latest pointers; lifecycle actions require explicit committed inputs.
Authority: Reassessment may produce a new technical winner but no operational authority.
Failure prevented: Silent retraining-and-promotion and monitoring-driven model mutation.
Evidence:
- implementation: `analytics/runtime_assessment_commit.py`; `analytics/runtime_governed_monitoring.py`
- test: `tests/runtime_evidence_authority_separation.test.mjs`; `tests/test_governed_monitoring.py`
- policy/schema: active assessment, lifecycle, and monitoring policies
- Git commit: `4d6a03b`; `be179e6`
Trade-off: Review and reassignment remain manual processes.
Status: VERIFIED
Associated decisions: D07, D10

# I. Qualification engine

## F-045 — Selected-model qualification forecast

Purpose: Verifies the chosen candidate can train and publish a governed forecast bundle.
Problem: Fold-level eligibility does not test the complete decision-bound publication path.
Decision: Refit only the selected governed model on all validated labelled rows; do not rerun comparison or operational preparedness.
Reason: VERIFIED — pipeline summaries record comparison and operational engine as false.
Mechanism: Authorization-bound worker produces forecast, run, dashboard, model card, and point-only uncertainty-compatible artifacts.
Authority: Supplies qualification evidence for lifecycle assignment, not persistent authority itself.
Failure prevented: Assigning a configuration whose end-to-end forecast publication fails.
Evidence:
- implementation: `analytics/runtime_approved_forecast.py`
- test: `tests/test_runtime_approved_forecast.py`; `tests/test_product_v2_one_run_forecast.py`
- policy/schema: approved-forecast schemas; active decision policy
- Git commit: `7249159`
Trade-off: Qualification performance is not independent scientific validation.
Status: VERIFIED
Associated decisions: D06, D07

## F-046 — Qualification evidence commit

Purpose: Binds qualification output to decision, authorization, assessment, selected identity, and run record.
Problem: A forecast artifact alone cannot prove it was the authorized selected model.
Decision: Commit a dedicated approved-forecast bundle with cross-evidence hashes and prohibited-artifact checks.
Reason: VERIFIED — lifecycle commit independently revalidates this bundle.
Mechanism: Commit-last publication writes a forecast pointer; one-run authorization is consumed only afterward.
Authority: The verified commit may support assignment; pointer publication still does not assign the model.
Failure prevented: Model substitution, unauthorized reuse, and qualification/assignment conflation.
Evidence:
- implementation: `analytics/runtime_approved_forecast_commit.py`; `analytics/runtime_model_lifecycle_commit.py`
- test: `tests/test_runtime_approved_forecast_commit.py`; `tests/runtime_governed_assignment_quick_handoff.test.mjs`
- policy/schema: `config/runtime_approved_forecast_commit.schema.json`
- Git commit: `7249159`; `cfe0290`
Trade-off: Qualification publication can temporarily replace the current forecast pointer before assignment workflow completes.
Status: VERIFIED
Associated decisions: D02, D07

# J. Model assignment

## F-047 — Assignment evidence

Purpose: Records persistent model identity and its governance lineage.
Problem: Operational model authority must be explainable beyond a model ID.
Decision: Commit assignment ID, action, candidate family, parameter/preprocessing/feature hashes, source assessment, qualification, lifecycle policy, and prior authority.
Reason: VERIFIED — all identities reconcile against registry and source commits.
Mechanism: Lifecycle staging produces decision and assignment artifacts plus separate commit records.
Authority: Assignment commit becomes persistent authority only through the current pointer.
Failure prevented: Ambiguous configuration and orphan assignment records.
Evidence:
- implementation: `analytics/runtime_model_lifecycle.py`; `analytics/runtime_model_lifecycle_commit.py`
- test: `tests/test_runtime_model_lifecycle_commit.py`; `tests/test_runtime_model_assignment_cli.py`
- policy/schema: model assignment and commit schemas
- Git commit: `cfe0290`; `dd2fc90`
Trade-off: Large lineage makes compatibility checks strict.
Status: VERIFIED
Associated decisions: D07

## F-048 — Expected-pointer verification

Purpose: Applies optimistic concurrency to assignment changes.
Problem: An operator may act on a pointer that another lifecycle action has already replaced.
Decision: Require the expected current assignment pointer SHA for replacement and verify it again at commit.
Reason: VERIFIED — API and commit tests reject stale expected authority.
Mechanism: Request snapshot, lifecycle job, and commit carry the expected pointer identity under lock.
Authority: Only a transition from the exact expected authority may publish.
Failure prevented: Concurrent lost updates and replacing an unseen assignment.
Evidence:
- implementation: `app/api/runtime/model-assignments/route.ts`; `analytics/runtime_model_lifecycle_commit.py`
- test: `tests/runtime_model_assignment_routes.test.mjs`; `tests/test_product_v2_model_lifecycle.py`
- policy/schema: lifecycle decision schemas
- Git commit: `cfe0290`
Trade-off: Stale clients must refresh and resubmit.
Status: VERIFIED
Associated decisions: D07, D19

## F-049 — Model family/configuration assignment identity

Purpose: Assigns an exact model configuration, not a mutable family label.
Problem: Reusing an ID with changed parameters or preprocessing would alter behavior under the same assignment.
Decision: Bind assignment to model ID, family, parameter SHA, preprocessing identity, feature-order SHA, and registry SHA.
Reason: VERIFIED — active resolvers and Quick Forecast verify every field.
Mechanism: Registry candidate is looked up and compared byte/content identities before fitting and before commit.
Authority: Exact matched identity is operationally fit-able; partial matches fail closed.
Failure prevented: Same-name model substitution and cross-registry drift.
Evidence:
- implementation: `analytics/runtime_active_model.py`; `analytics/runtime_quick_forecast.py`
- test: `tests/test_selected_model_provenance.py`; `tests/test_product_v2_active_model_resolver.py`
- policy/schema: active registry and assignment schemas
- Git commit: `2c19a59`; `92807d3`
Trade-off: Library/config upgrades require reassessment and reassignment.
Status: VERIFIED
Associated decisions: D04, D07

## F-050 — Assignment stability under new data

Purpose: Keeps operational authority stable until an explicit lifecycle decision replaces it.
Problem: New operational observations can change fitted coefficients without justifying model-family replacement.
Decision: Permit refitting the assigned configuration, but prohibit automatic reassignment, promotion, rollback, or retention decisions.
Reason: VERIFIED — lifecycle and monitoring policies encode these prohibitions.
Mechanism: Operational jobs resolve the existing assignment; only lifecycle jobs can update its pointer.
Authority: New datasets affect one forecast fit, not persistent model identity.
Failure prevented: Data arrival silently changing assigned model family/configuration.
Evidence:
- implementation: `analytics/runtime_quick_forecast.py`; `analytics/runtime_model_lifecycle.py`
- test: `tests/runtime_operational_forecast_workflow.test.mjs`; `tests/test_product_v2_quick_forecast.py`
- policy/schema: active lifecycle and Quick Forecast policies
- Git commit: `4d6a03b`; `d3a3538`
Trade-off: Assignment can become stale until humans reassess and replace it.
Status: VERIFIED
Associated decisions: D07, D08

# K. Operational forecast engine

## F-051 — Quick Forecast

Purpose: Produces the current two-week point forecast from validated operational data and the active assignment.
Problem: Routine forecasting must not repeat model selection on every upload.
Decision: Resolve one assigned candidate, refit it, publish forecast evidence, and record `candidateComparisonPerformed: false`.
Reason: VERIFIED — operational forecasting was separated from governed assessment in `4d6a03b`.
Mechanism: Validate workspace → verify assignment snapshot → build inference/training features → fit → forecast → calibrate if available → commit.
Authority: Consumes current assignment; successful run pointer becomes current forecast authority.
Failure prevented: Silent comparison, reranking, or reassignment during operational use.
Evidence:
- implementation: `analytics/runtime_quick_forecast.py`; Quick Forecast API route
- test: `tests/runtime_operational_forecast_workflow.test.mjs`; `tests/test_product_v2_quick_forecast.py`
- policy/schema: active Quick Forecast policy; runtime run/output schemas
- Git commit: `4d6a03b`; `a3956b5`
Trade-off: Forecast quality depends on the retained assignment and current data contract.
Status: VERIFIED
Associated decisions: D08

## F-052 — Operational dataset validation and assignment resolution

Purpose: Revalidates current data and the active model authority at execution time.
Problem: Workspace or assignment evidence may change between request and worker execution.
Decision: Bind job to canonical file hashes, validation SHA, expected assignment pointer, and authority snapshot; recheck before fit and commit.
Reason: VERIFIED — worker rejects stale or incompatible authority.
Mechanism: Quick Forecast compares canonical hashes, feature order, registry, candidate identity, and lifecycle policy.
Authority: Only exact current assignment and validated dataset may enter fitting.
Failure prevented: Time-of-check/time-of-use authority changes and canonical-input replacement.
Evidence:
- implementation: `analytics/runtime_quick_forecast.py`; `analytics/runtime_commit.py`
- test: `tests/test_runtime_quick_forecast.py`; `tests/runtime_quick_routes.test.mjs`
- policy/schema: Quick Forecast policy; `config/runtime_run.schema.json`
- Git commit: `2979517` (`feat: add assignment-bound quick forecast validation`); `1de9972`
Trade-off: Authority changes cause the queued run to fail instead of transparently switching models.
Status: VERIFIED
Associated decisions: D02, D08

## F-053 — Assigned-model refit and forecast generation

Purpose: Fits the assigned configuration on current validated labelled rows and forecasts the inference row.
Problem: Persistent assignment identifies a configuration, not a permanently frozen fitted estimator.
Decision: Build a fresh assigned estimator and refit it on current data; preserve assignment identity in output.
Reason: VERIFIED — runtime code explicitly constructs and fits only the assigned candidate.
Mechanism: Training and inference features share the governed order; output is checked for domain and reported as a nonnegative integer.
Authority: Refit changes only run artifacts; assignment pointer remains unchanged.
Failure prevented: Reusing stale fitted state and silently changing model configuration.
Evidence:
- implementation: `analytics/runtime_quick_forecast.py`; `analytics/model_factory.py`
- test: `tests/test_true_future_forecast.py`; `tests/test_product_v2_model_adapters.py`
- policy/schema: candidate registry; runtime forecast schemas
- Git commit: `4d6a03b`; `33bd21e`
Trade-off: Refit output varies with current data even when assignment identity is stable.
Status: VERIFIED
Associated decisions: D04, D08

## F-054 — Forecast evidence and current pointer

Purpose: Publishes a verified bundle and selects it as the current deployment forecast.
Problem: Dashboards and APIs need one current state without discarding history.
Decision: Commit run, forecast, calibration, uncertainty, dashboard, and model-card artifacts; then atomically replace deployment `latest.json`.
Reason: VERIFIED — current and historical evidence were separated in `7a617d5`.
Mechanism: Commit hashes all artifacts and run metadata; pointer binds run, commit, dashboard, and model-card hashes.
Authority: Verified deployment pointer controls current forecast reads.
Failure prevented: Partial forecast publication and historical run recency becoming authority.
Evidence:
- implementation: `analytics/runtime_commit.py`; `lib/runtime/dashboard-reader.ts`
- test: `tests/test_runtime_commit.py`; `tests/runtime_evidence_authority_separation.test.mjs`
- policy/schema: runtime commit/latest/dashboard schemas
- Git commit: `7a617d5`; `1de9972`
Trade-off: One current pointer exposes only the latest successful run; history needs explicit IDs.
Status: VERIFIED
Associated decisions: D02, D08

# L. Prediction interval engine

## F-055 — Candidate-specific OOF residual calibration

Purpose: Derives uncertainty from the assigned candidate's rolling-origin absolute residuals.
Problem: Residuals from other candidates or in-sample fits do not represent the selected model's assessment errors.
Decision: Store candidate-specific OOF residual pools and resolve only the source assessment bound to the assignment.
Reason: VERIFIED — policy prohibits candidate pooling and in-sample calibration.
Mechanism: Assignment → source assessment commit → rolling validation → selected candidate residuals, all hash-verified.
Authority: Calibration affects interval presentation only; it does not affect ranking or assignment.
Failure prevented: Pooled-candidate, benchmark, or stale-assessment uncertainty.
Evidence:
- implementation: `analytics/prediction_interval.py`; `analytics/runtime_quick_forecast.py`
- test: `tests/test_selected_model_uncertainty_binding.py`; `tests/test_temporal_uncertainty_calibration.py`
- policy/schema: active uncertainty policy; runtime uncertainty schemas
- Git commit: `25e528e` (`feat: add governed prediction intervals`)
Trade-off: Candidates without enough compatible folds remain point-only.
Status: VERIFIED
Associated decisions: D09

## F-056 — 90% finite-sample interval

Purpose: Adds a symmetric residual-based interval around the raw point forecast.
Problem: Point forecasts omit observed fold-error dispersion.
Decision: Use nominal level 0.90 and rank `ceil((n+1)×0.90)`, bounded to `[1,n]`, over sorted absolute OOF residuals.
Reason: APPROVED BY MEHERAB — A 90% interval is a practical planning range wider than a central estimate without intentionally producing excessively broad ranges. It is not externally validated and should be reconsidered with mature outcomes.
Mechanism: Subtract/add the chosen residual; clip lower raw bound at zero; floor lower and ceil upper to integer counts.
Authority: Publishes a model-specific interval when calibration is available.
Failure prevented: Interpolated quantile ambiguity, negative case bounds, and fractional reported counts.
Evidence:
- implementation: `analytics/prediction_interval.py` (`finite_sample_quantile`, `construct_count_interval`)
- test: `tests/test_prediction_interval.py`; `tests/test_temporal_uncertainty_calibration.py`
- policy/schema: active uncertainty policy
- Git commit: `25e528e`
Trade-off: Symmetric absolute-residual intervals can be wide and lower clipping makes reported bounds asymmetric.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D09

## F-057 — Minimum evidence and point-only fallback

Purpose: Avoids presenting an interval from too few residuals.
Problem: Small calibration pools make the order statistic unstable and poorly evidenced.
Decision: Require at least nine residuals; otherwise publish the point forecast with an explicit reason code.
Reason: VERIFIED for enforcement; scientific adequacy of nine observations is not established externally here.
Mechanism: Calibration summary carries count, minimum, status, quantile rank, and reason; forecast presentation switches to `point_only`.
Authority: Absence of an interval does not invalidate the point forecast.
Failure prevented: Fabricated fallback percentages or pooled residual substitution.
Evidence:
- implementation: `analytics/prediction_interval.py`; `analytics/runtime_quick_forecast.py`
- test: `tests/test_runtime_empirical_calibration.py`; `tests/test_uncertainty_operational_contract.py`
- policy/schema: active uncertainty policy
- Git commit: `25e528e`
Trade-off: Point-only forecasts expose less uncertainty information; nominal coverage is not a claim of real-world probability calibration.
Status: VERIFIED
Associated decisions: D09

# M. Outcome and monitoring engine

## F-058 — Outcome evidence

Purpose: Records an observed result after the forecast target period matures and evaluates the committed forecast.
Problem: Monitoring needs observations bound to exact prior forecasts, not mutable dashboard values.
Decision: Accept bounded trusted observations, verify period maturity and forecast commit, then publish a separate content-bound outcome bundle.
Reason: VERIFIED — outcome evidence explicitly does not modify or retrain the forecast.
Mechanism: Observation payload SHA, source IDs, target period, forecast artifacts, assignment provenance, and metrics are committed.
Authority: Adds monitoring evidence only.
Failure prevented: Early evaluation, forecast substitution, and observation mutation without identity change.
Evidence:
- implementation: `analytics/runtime_forecast_outcome.py`; `analytics/runtime_forecast_outcome_commit.py`
- test: `tests/test_runtime_forecast_outcome.py`; `tests/runtime_outcome_routes.test.mjs`
- policy/schema: active forecast outcome policy; outcome schemas
- Git commit: `8519206` (`feat: add governed outcome monitoring and restore 2.x worker support`)
Trade-off: Observations require trusted manual/service ingress and explicit source metadata.
Status: VERIFIED
Associated decisions: D10

## F-059 — Feature drift and PSI

Purpose: Compares current forecast features with the assignment's source-assessment feature distribution.
Problem: Operational inputs can move outside the conditions used for model comparison.
Decision: Calculate feature-level population stability index using reference-only deterministic quantile bins.
Reason: VERIFIED — feature authority, binning, windows, minimums, and thresholds are governed in policy.
Mechanism: Exact current and reference feature matrices are hash-bound; at least 52 current observations are required.
Authority: Drift state contributes to review recommendation only.
Failure prevented: Comparing incompatible feature orders or letting current data define reference bins.
Evidence:
- implementation: `analytics/drift_analysis.py`; `analytics/runtime_governed_monitoring.py`
- test: `tests/test_governed_monitoring.py`; `tests/runtime_validation_monitoring.test.mjs`
- policy/schema: active monitoring policy; degradation evidence schema
- Git commit: `be179e6`
Trade-off: PSI depends on binning and governed thresholds; it is not a universal scientific test.
Status: VERIFIED
Associated decisions: D10

## F-060 — Mature performance ratios and ranking change

Purpose: Detects error degradation and whether a later verified reassessment selects a different winner.
Problem: Feature stability alone does not show forecast performance loss or relative candidate change.
Decision: Compare mature outcome metrics with assigned-candidate OOF references and evaluate latest post-assignment reassessment ranking.
Reason: VERIFIED — policy requires eight mature outcomes and exact authority compatibility.
Mechanism: Performance ratios use governed warning/material thresholds; ranking change is a separate review-required state.
Authority: Neither signal mutates assignment or launches reassessment.
Failure prevented: Automatic model change from partial outcomes or an unverified reassessment.
Evidence:
- implementation: `analytics/model_degradation_metrics.py`; `analytics/governed_monitoring.py`
- test: `tests/test_model_degradation_metrics.py`; `tests/test_runtime_model_degradation_cross_version.py`
- policy/schema: active monitoring policy
- Git commit: `be179e6`; `723cf48` (`feat: add governed p2-v2 model degradation evidence`)
Trade-off: Performance evidence is unavailable until enough outcomes mature.
Status: VERIFIED
Associated decisions: D10

## F-061 — Degradation evidence and review recommendation

Purpose: Commits a reconciled monitoring snapshot and a bounded recommendation state.
Problem: Drift/performance calculations must not become implicit deployment actions.
Decision: Publish evidence-only degradation bundles with `monitor`, `recommended`, or `review_required` outcomes; prohibit automatic reassessment and assignment.
Reason: VERIFIED — API requires `evidenceOnlyAcknowledged` and expected monitoring hashes.
Mechanism: Worker verifies current assignment, current forecast, monitoring summary, outcomes, policy, and ranking evidence before commit and latest-pointer update.
Authority: May recommend human review; cannot change model or forecast authority.
Failure prevented: Monitoring-triggered promotion, rollback, or retraining.
Evidence:
- implementation: `analytics/runtime_model_degradation_evidence.py`; degradation API route
- test: `tests/test_runtime_model_degradation_evidence.py`; `tests/runtime_degradation_routes.test.mjs`
- policy/schema: model degradation policy and schemas
- Git commit: `be179e6`; `723cf48`
Trade-off: Action remains manual even for material degradation.
Status: VERIFIED
Associated decisions: D10, D11

# N. Evidence confidence

## F-062 — Evidence-confidence calculation

Purpose: Summarizes available calibration, drift, and performance evidence into an evidence-quality index.
Problem: Forecast consumers need to distinguish missing evidence from adverse evidence without changing the forecast.
Decision: Calculate governed components and weights; renormalize permitted weights when components are unavailable.
Reason: VERIFIED — monitoring policy states confidence does not affect selection, forecast, or preparedness.
Mechanism: Available components produce a rounded score and band; point-only uncertainty can make calibration evidence unavailable.
Authority: Presentation and review context only.
Failure prevented: Missing components being treated as zero quality and confidence changing model authority.
Evidence:
- implementation: `analytics/governed_monitoring.py` (`calculate_confidence`); `analytics/runtime_governed_monitoring.py`
- test: `tests/test_governed_monitoring.py`; `tests/runtime_governed_monitoring_ui.test.mjs`
- policy/schema: active monitoring policy `confidence`
- Git commit: `be179e6`
Trade-off: Renormalization makes scores with different available components not strictly identical constructs.
Status: VERIFIED
Associated decisions: D11

## F-063 — Confidence weights and bands

Purpose: Maps evidence components to `high`, `moderate`, or `low` confidence bands.
Problem: Raw monitoring fields do not provide a compact evidence-availability signal.
Decision: Use policy-defined component weights, coverage tolerance, scale controls, and band thresholds.
Reason: APPROVED BY MEHERAB — Thresholds, weights, and bands are provisional project controls for stable, watch, and material-change states without changing model authority. They are not universal cutoffs and require recalibration with prospective outcomes.
Mechanism: The policy-bound calculator emits an integer score and band with component provenance.
Authority: It is not model accuracy, probability of correctness, or deployment authorization.
Failure prevented: Ad hoc UI scoring and hidden threshold changes.
Evidence:
- implementation: `analytics/governed_monitoring.py`
- test: `tests/test_governed_monitoring.py`
- policy/schema: `config/deployments/dhaka_south/model_monitoring_policy.json`
- Git commit: `be179e6`
Trade-off: The index can appear more empirical than its documented basis supports.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D11

# O. Formula governance engine

## F-064 — Formula registry and identity

Purpose: Versions non-ML calculations independently from model configurations.
Problem: Preparedness arithmetic and coefficients can change without changing an ML model.
Decision: Store formula ID, version, slot, expression, inputs, units, scope, status, and canonical formula SHA in a governed registry.
Reason: VERIFIED — registry validation rejects duplicate identities, bad hashes, and contract mismatch.
Mechanism: Formula loaders recompute canonical hashes and expose only registered entries.
Authority: Registry identifies available formulas; activation policy selects operational use.
Failure prevented: Ambiguous formula version, silent expression/coefficient change, and ML retraining for formula-only changes.
Evidence:
- implementation: `analytics/formula_registry.py`; `analytics/formula_inputs.py`
- test: `tests/test_formula_registry.py`; `tests/test_formula_evidence_links.py`
- policy/schema: `config/inventory_gap_formulas.json`; `config/formula_registry.schema.json`
- Git commit: `6ce2f09`
Trade-off: Formula evolution requires versioned registry and policy updates.
Status: VERIFIED
Associated decisions: D12

## F-065 — Formula scope, inputs, and units

Purpose: Restricts each formula to declared variables, evidence scope, and dimensional metadata.
Problem: A valid expression can still be wrong when used with undeclared variables, units, or qualification/operational context.
Decision: Validate formula slot, allowed variable names, input/output units, coefficient metadata, and requested evidence scope.
Reason: VERIFIED — qualification and operational resolvers use separate scope gates.
Mechanism: `formula_policy.py` resolves scope-specific or active formula bindings; callers build exact input maps.
Authority: Scope controls where a formula may calculate; it does not authorize the source data.
Failure prevented: Scope leakage, unit ambiguity, hidden inputs, and qualification formula used operationally without activation.
Evidence:
- implementation: `analytics/formula_policy.py`; `analytics/formula_inputs.py`
- test: `tests/test_formula_activation.py`; `tests/test_qualification_formula.py`
- policy/schema: formula activation and qualification activation schemas
- Git commit: `3b94cc7`; `d3a3538`
Trade-off: Unit metadata is validated as contract text, not by a symbolic dimensional-analysis engine.
Status: VERIFIED
Associated decisions: D12, D13

## F-066 — Safe Decimal expression interpreter

Purpose: Evaluates governed formulas without executing arbitrary Python.
Problem: Direct `eval` would allow code execution and binary floating-point variation.
Decision: Parse a restricted AST and calculate with `Decimal` under explicit rounding rules.
Reason: VERIFIED — unsupported nodes, names, calls, attributes, and operations are rejected.
Mechanism: Interpreter accepts only declared numeric constants, variables, and supported arithmetic/unary nodes.
Authority: Executes only the already resolved governed expression.
Failure prevented: Arbitrary code execution, undeclared-variable access, and hidden floating-point behavior.
Evidence:
- implementation: `analytics/safe_formula.py`
- test: `tests/test_safe_formula.py`; `tests/test_formula_boundaries.py`
- policy/schema: formula registry input/expression contracts
- Git commit: `6ce2f09`
Trade-off: The expression language intentionally excludes general functions and control flow.
Status: VERIFIED
Associated decisions: D12, D17

## F-067 — Formula activation and approval semantics

Purpose: Selects one formula version for the operational `inventory.gap` slot and binds its required inventory/coefficient authority.
Problem: Registry presence alone must not make every formula operational.
Decision: Require an activation policy binding active formula ID/SHA, inventory ID, coefficient, allocation, and planning policy.
Reason: APPROVED BY MEHERAB — `approved` means internal project activation only, not hospital, institutional, regulatory, or clinical approval. Future terminology should prefer `activated` or `governed_active`.
Mechanism: Operational preparedness verifies registry, formula, activation policy, planning policy, forecast, and inventory hashes.
Authority: Activates product calculation only; policy prohibited claims exclude hospital-approved requirements.
Failure prevented: Hidden coefficient changes, inactive formula use, and wrong-inventory calculation.
Evidence:
- implementation: `analytics/formula_policy.py`; `lib/runtime/preparedness-authority.ts`
- test: `tests/test_deployment_formula_gates.py`; `tests/test_formula_activation.py`
- policy/schema: active formula activation policy; operational preparedness policy
- Git commit: `6ce2f09`; `d3a3538`
Trade-off: Governed identifiers retain `approved` for hash compatibility; explanatory prose must define it as internal activation only.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D12, D13

# P. Hospital inventory engine

## F-068 — Hospital registry and participation cohort

Purpose: Defines named facilities included in Dhaka South preparedness calculations.
Problem: Preparedness must not fabricate or silently expand the hospital cohort.
Decision: Store official identity references, participation status, management status, activity, and source metadata in a governed inventory.
Reason: APPROVED BY MEHERAB — The 13 hospitals define the current Dhaka preparedness cohort. Capacity-unknown hospitals remain included so missing evidence is explicit rather than dropped or fabricated; the cohort is not claimed statistically representative.
Mechanism: Inventory validation checks unique IDs, source references, participation fields, resources, and policy compatibility.
Authority: Included/active status permits preparedness calculation; it does not imply hospital participation approval.
Failure prevented: Unknown facilities entering calculation and excluded facilities being treated as active.
Evidence:
- implementation: `analytics/hospital_inventory.py`; `analytics/hospital_capacity_reference.py`
- test: `tests/test_hospital_inventory.py`; `tests/test_hospital_capacity_reference.py`
- policy/schema: active hospital inventory; `config/hospital_inventory.schema.json`
- Git commit: `6ce2f09`; `09684e3` (`feat: expand governed hospital qualification cohort`)
Trade-off: Cohort updates require a new governed inventory version.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D13

## F-069 — Capacity reference and missing capacity

Purpose: Records the selected official bed-capacity reference or explicit unavailability for each hospital.
Problem: Registry zero, missing reports, and current availability have different meanings.
Decision: Reject unverified zero as operational capacity and preserve unknown selected capacity as unavailable.
Reason: VERIFIED — capacity validator has explicit zero and missing-data rules.
Mechanism: Each hospital carries source reference, basis, data-quality status, and nullable selected bed capacity.
Authority: Capacity reference may support planning allocation; it is not current available capacity.
Failure prevented: Treating missing/zero registry data as available beds or fabricating capacity.
Evidence:
- implementation: `analytics/hospital_capacity_reference.py`; `analytics/runtime_operational_preparedness.py`
- test: `tests/test_hospital_capacity_reference.py`; `tests/test_runtime_operational_preparedness.py`
- policy/schema: `config/hospital_capacity_reference.schema.json`
- Git commit: `6ce2f09`; `d3a3538`
Trade-off: Hospitals with unknown capacity produce field-level unavailable preparedness.
Status: VERIFIED
Associated decisions: D13

## F-070 — Inventory identity, activation, and evidence

Purpose: Selects one current governed inventory while retaining historical versions.
Problem: A repository inventory file alone does not prove which version operational preparedness used.
Decision: Commit inventory artifact/source references, hash them, then publish a deployment inventory pointer and activation record.
Reason: VERIFIED — preparedness authority verifies artifact, commit, pointer, and approved inventory ID.
Mechanism: Inventory commit-last publication precedes pointer activation under contained paths.
Authority: Verified inventory pointer controls current preparedness input.
Failure prevented: Silent inventory replacement and formula use against an unapproved inventory version.
Evidence:
- implementation: `analytics/runtime_hospital_inventory_commit.py`; `lib/runtime/hospital-inventory-reader.ts`
- test: `tests/test_runtime_hospital_inventory_commit.py`; `tests/runtime_hospital_inventory_formula_routes.test.mjs`
- policy/schema: inventory commit/latest schemas
- Git commit: `6ce2f09`; `d3a3538`
Trade-off: Activation is single-deployment and file-backed.
Status: VERIFIED
Associated decisions: D02, D13

# Q. Preparedness engine

## F-071 — Qualification preparedness

Purpose: Tests preparedness-calculation behavior with synthetic inventory scenarios downstream of a qualification forecast.
Problem: Formula and allocation workflows need qualification evidence without claiming operational hospital state.
Decision: Produce `synthetic_qualification` evidence with `operationalDhakaValidation: false` and `operationalUseAllowed: false`.
Reason: VERIFIED — artifact labels and limitations explicitly restrict interpretation.
Mechanism: Allocate forecast cases by synthetic capacity share; evaluate the qualification-scoped formula per included hospital.
Authority: System-behavior qualification only; no current inventory or public operational authority.
Failure prevented: Synthetic resources being represented as live hospital availability.
Evidence:
- implementation: `analytics/runtime_hospital_preparedness.py`
- test: `tests/test_runtime_hospital_preparedness.py`; `tests/test_synthetic_hospital_inventory.py`
- policy/schema: qualification formula and synthetic inventory policies
- Git commit: `3b94cc7` (`feat: add synthetic hospital preparedness qualification`)
Trade-off: Results do not validate real hospital preparedness.
Status: VERIFIED
Associated decisions: D13

## F-072 — Operational preparedness authority and coefficient

Purpose: Calculates product planning gaps from the exact current forecast, current inventory, active formula, and planning policy.
Problem: Preparedness must use a single reconciled authority snapshot, not independently latest inputs.
Decision: Hash-bind all current pointers/policies and use the activated `resourcePerCase` coefficient with official-capacity-proportional allocation.
Reason: APPROVED BY MEHERAB — `resourcePerCase = 0.050000` is a demonstration/operational-planning coefficient used to exercise governed preparedness. It is not an admission rate, probability, clinical standard, or hospital-approved requirement.
Mechanism: Authority resolver verifies every source; calculation allocates integer forecast cases then applies the active Decimal formula.
Authority: Operational product-planning evidence; not clinical or hospital authorization.
Failure prevented: Cross-version forecast/inventory/formula mixing and hidden coefficient change.
Evidence:
- implementation: `analytics/runtime_operational_preparedness.py`; `lib/runtime/preparedness-authority.ts`
- test: `tests/test_runtime_operational_preparedness.py`; `tests/runtime_operational_preparedness_routes.test.mjs`
- policy/schema: active formula activation and operational preparedness policies
- Git commit: `d3a3538`
Trade-off: Formula output depends materially on a coefficient whose external basis is not established here.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D12, D13

## F-073 — Resource-gap calculation and evidence

Purpose: Publishes hospital-level allocated cases, capacity-reference input, formula result, and missing-input state.
Problem: Aggregate preparedness can hide which inputs were absent or which formula produced a result.
Decision: Calculate per included hospital; retain `unavailable_missing_input`; expose live availability as `not_reported` and null.
Reason: VERIFIED — operational policy requires field-level unavailable behavior.
Mechanism: `gap = active formula(allocatedForecastCases, resourcePerCase, availableResource)`; here available resource means selected capacity reference, not live beds.
Authority: Preparedness commit and pointer define current planning projection independently of model ranking.
Failure prevented: Fabricated availability, hidden formula linkage, and reassessment caused by formula change.
Evidence:
- implementation: `analytics/runtime_operational_preparedness.py`; commit/reader modules
- test: `tests/test_runtime_operational_preparedness.py`; `tests/runtime_preparedness_read_routes.test.mjs`
- policy/schema: operational facility/summary/commit schemas
- Git commit: `d3a3538`
Trade-off: Capacity-reference gaps are estimates, not current resource requirements.
Status: VERIFIED
Associated decisions: D12, D13

# R. Community read model

## F-074 — Curated Community projection

Purpose: Exposes a bounded current forecast and preparedness representation for Community consumers.
Problem: Raw runtime artifacts include internal paths, policy details, operator evidence, and states not needed by public clients.
Decision: Map verified server authority into explicit public contracts rather than returning runtime files.
Reason: VERIFIED — projection selects fields and converts unsupported/missing states to bounded public values.
Mechanism: Readers verify forecast/preparedness authority; mapper emits area, series, interval, confidence, facility planning state, and freshness.
Authority: Server output is authoritative for the API response; clients receive no write authority.
Failure prevented: Client-side authority reconstruction and leakage of internal filesystem/governance details.
Evidence:
- implementation: `lib/community/public-read-model.ts`; `lib/community/contracts.ts`
- test: `tests/community_read_model.test.mjs`; `tests/community_public_routes.test.mjs`
- policy/schema: deployment product scope; Community TypeScript contracts
- Git commit: `1ce66d5`; `c81f842`
Trade-off: Projection omits evidence fields useful for internal audit.
Status: VERIFIED
Associated decisions: D14, D17

## F-075 — Current forecast, interval, confidence, and preparedness exposure

Purpose: Provides only the current verified state needed by Community clients.
Problem: Consumers must not infer state from historical artifacts or fabricate unavailable values.
Decision: Read current pointers; publish point/interval only when governed; expose confidence and preparedness availability explicitly; keep current available beds null.
Reason: VERIFIED — contracts constrain null and status semantics.
Mechanism: `readCommunityCurrentV1` maps dashboard authority; unavailable current forecast returns an explicit unavailable contract.
Authority: Consumes current forecast/preparedness evidence; does not expose assignment control.
Failure prevented: Historical run exposure, ungoverned interval display, and invented live hospital availability.
Evidence:
- implementation: `lib/community/public-read-model.ts`
- test: `tests/community_read_model.test.mjs`
- policy/schema: `lib/community/contracts.ts`
- Git commit: `1ce66d5`; `d3a3538`
Trade-off: Public status can lag internal computation until current pointers update.
Status: VERIFIED
Associated decisions: D09, D11, D14

## F-076 — Scoped Community read API and deprecated compatibility routes

Purpose: Authenticates versioned Community reads and prevents response caching.
Problem: Read and submission credentials need different powers; old clients still use earlier endpoints.
Decision: Protect `/api/community/v1/current` with `community:read`; use `Cache-Control: no-store`; retain unversioned forecast/dashboard/hospitals as deprecated temporary compatibility routes.
Reason: The versioned API is the preferred contract. Compatibility-route retirement requires dependency verification and client migration; no date is defined.
Mechanism: Bearer-key comparison is constant-time; wrong-scope key returns 403; in-memory rate limit applies per key/source.
Authority: Read key permits curated reads only.
Failure prevented: Vector-submit key reading Community state and cached stale authority.
Evidence:
- implementation: `lib/community/api-auth.ts`; Community route files
- test: `tests/community_public_routes.test.mjs`; `tests/community_read_model.test.mjs`
- policy/schema: Community contracts
- Git commit: `c81f842`
Trade-off: Deprecated unversioned routes duplicate contracts until client migration completes.
Status: VERIFIED
Associated decisions: D14, D17

# S. Vector surveillance backend

## F-077 — Raster image intake validation

Purpose: Accepts bounded JPEG, PNG, or WebP evidence submissions.
Problem: Declared MIME type alone does not establish file type or safe size.
Decision: Bound multipart bodies, restrict declared MIME, detect magic bytes, and require agreement.
Reason: VERIFIED — mismatches return typed validation errors.
Mechanism: API reads a bounded form; `detectImageType` checks JPEG/PNG/WebP signatures before exclusive storage.
Authority: Creates private intake evidence only; it does not classify vectors.
Failure prevented: Oversized uploads, non-raster content, and MIME spoofing.
Evidence:
- implementation: vector submission route; `lib/community/vector-storage.ts`
- test: `tests/community_v1_vector.test.mjs`; `tests/request_body_security.test.mjs`
- policy/schema: `lib/community/contracts.ts`
- Git commit: `c81f842` (`feat: add Community API and vector surveillance intake`)
Trade-off: File validation does not prove image content quality or authenticity.
Status: VERIFIED
Associated decisions: D15, D17

## F-078 — Private image and GPS storage

Purpose: Stores image bytes and capture metadata outside the public static tree.
Problem: Raw images and coordinates must not be exposed through public asset paths.
Decision: Require a private upload root, reject any root inside `public/`, and serve images only through Super User routes.
Reason: VERIFIED — storage paths and protected image response implement this boundary.
Mechanism: Mode-restricted staging writes image/metadata, then atomically renames the submission directory.
Authority: Private record retains exact latitude, longitude, accuracy, timestamp, note, and SHA.
Failure prevented: Public filesystem exposure and partial intake publication.
Evidence:
- implementation: `lib/community/vector-storage.ts`; protected image route
- test: `tests/community_vector_location.test.mjs`; `tests/community_v1_vector.test.mjs`
- policy/schema: vector metadata contract
- Git commit: `c81f842`; `b7e37ab`
Trade-off: Repository defines access controls but not encryption-at-rest, consent, or retention policy.
Status: VERIFIED
Associated decisions: D15, D17

## F-079 — GPS validation and analytical projection

Purpose: Preserves validated coordinates while exposing only eligible analytical records to analysis code.
Problem: Partial, out-of-range, or excluded location evidence must not enter spatial analysis.
Decision: Validate latitude/longitude pair and optional accuracy; require both coordinates and included disposition for projection.
Reason: VERIFIED — invalid ranges/pairs are rejected and projection can return null.
Mechanism: `parseVectorMetadata` validates numeric bounds; `toVectorAnalyticalSubmission` emits a reduced analytical object.
Authority: Projection controls analytical eligibility, not intake record retention.
Failure prevented: Invalid coordinates and excluded records entering analytical datasets.
Evidence:
- implementation: `lib/community/vector-storage.ts`
- test: `tests/community_vector_location.test.mjs`; `tests/community_vector_governance.test.mjs`
- policy/schema: vector contracts
- Git commit: `b7e37ab` (`feat: govern vector GPS and submission idempotency`)
Trade-off: No repository evidence establishes GPS consent or real-world positional accuracy validation.
Status: VERIFIED
Associated decisions: D15

## F-080 — Client submission idempotency

Purpose: Binds retries to one logical observation.
Problem: Network retry can create duplicate observations or replace prior evidence under the same ID.
Decision: Use UUID `clientSubmissionId` as submission ID; identical replay returns existing receipt; differing evidence returns 409.
Reason: VERIFIED — equality covers image SHA/type, capture time, coordinates, accuracy, and note.
Mechanism: Exclusive directory publication plus existing-record comparison serializes same-ID submissions.
Authority: First accepted evidence binds the client ID.
Failure prevented: Duplicate logical observations and same-ID evidence replacement.
Evidence:
- implementation: `lib/community/vector-storage.ts` (`saveImage`)
- test: `tests/community_v1_vector.test.mjs`; `tests/community_vector_location.test.mjs`
- policy/schema: vector receipt/metadata contracts
- Git commit: `b7e37ab`
Trade-off: Legacy submissions without a client ID cannot receive verified logical-observation identity.
Status: VERIFIED
Associated decisions: D15

## F-081 — Protected review and analysis exclusion

Purpose: Lets a Super User remove unsuitable evidence from analytical eligibility without deleting intake evidence.
Problem: Test, duplicate, unusable, or invalid-location records should not contaminate analysis.
Decision: Store an exclusive disposition record with reason, optional note, actor, and timestamp; retain image/metadata.
Reason: VERIFIED — analytical projection rejects excluded submissions.
Mechanism: Authenticated PATCH validates exact body keys and governed reason enum.
Authority: Changes analytical disposition only; intake evidence remains private and readable to authorized review.
Failure prevented: Known-bad submissions entering analysis and silent exclusion without provenance.
Evidence:
- implementation: vector governance route; `excludeSubmission`
- test: `tests/community_vector_governance.test.mjs`
- policy/schema: `VectorAnalysisDispositionV1`
- Git commit: `ef8ed09` (`feat: govern vector submission removal`)
Trade-off: Exclusion metadata is mutable only by first exclusive publication; correction needs separate governance.
Status: VERIFIED
Associated decisions: D16, D17

## F-082 — Permanent deletion and tombstone

Purpose: Removes active image/metadata while retaining minimal evidence that the logical ID was deleted.
Problem: Deletion without a tombstone permits later retry to resurrect the same observation.
Decision: Require Super User reason and exact confirmation; publish a private tombstone, retire/remove active directory, reject deleted ID with 410.
Reason: VERIFIED — tombstone contains ID, client ID, actor, time, reason, and original evidence SHA, not GPS/image/note.
Mechanism: Exclusive tombstone publication is idempotent; create and read paths check tombstones before accepting evidence.
Authority: Tombstone permanently blocks that logical ID in this storage root.
Failure prevented: Deleted-ID resurrection and deletion without minimal provenance.
Evidence:
- implementation: `deleteSubmission`, `readDeletionTombstone`, `saveImage`
- test: `tests/community_vector_governance.test.mjs`
- policy/schema: `VectorDeletionTombstoneV1`
- Git commit: `ef8ed09`
Trade-off: Deletion is not recoverable from repository-managed active storage; tombstone retention remains necessary.
Status: VERIFIED
Associated decisions: D16

# T. Authentication and authorization

## F-083 — Super User credential verification

Purpose: Authenticates the technical operator for protected web and runtime actions.
Problem: Runtime mutation and private vector review cannot be anonymous.
Decision: Verify configured username and fixed-parameter scrypt password hash with constant-time comparisons; throttle failed sign-ins.
Reason: VERIFIED — credentials fail closed when absent or malformed.
Mechanism: `scrypt` uses N=16384, r=8, p=1; in-memory per-source throttle allows five failures per 15 minutes.
Authority: Establishes technical `super_user` session only; it is not institutional approval.
Failure prevented: Plaintext password storage, timing-sensitive comparison, and unthrottled local guessing.
Evidence:
- implementation: `lib/auth/credentials.ts`; `lib/auth/authorization.ts`; sign-in route
- test: `tests/runtime_auth_routes.test.mjs`
- policy/schema: environment contract in `README.md`
- Git commit: `605ac16`
Trade-off: Single configured account and in-memory throttle are single-process controls.
Status: VERIFIED
Associated decisions: D17

## F-084 — Signed session and cookie controls

Purpose: Carries authenticated Super User identity for eight hours.
Problem: Client-modifiable session state could forge operator identity.
Decision: HMAC-sign a closed session payload and issue `HttpOnly`, `SameSite=Strict`, path-scoped cookies; add `Secure` in production.
Reason: VERIFIED — verification checks signature, exact keys, role, subject, and time bounds.
Mechanism: Base64url payload plus HMAC token is read by proxy and authorization helpers.
Authority: Session permits protected technical actions according to route guards.
Failure prevented: Session tampering and JavaScript cookie access.
Evidence:
- implementation: `lib/auth/session.ts`; `proxy.ts`
- test: `tests/runtime_auth_routes.test.mjs`; `tests/runtime_authorization_guards.test.mjs`
- policy/schema: session environment requirements in `README.md`
- Git commit: `605ac16`
Trade-off: No repository-backed centralized session revocation list exists.
Status: VERIFIED
Associated decisions: D17

## F-085 — Same-origin mutation protection

Purpose: Rejects authenticated cross-origin state-changing requests.
Problem: Cookies are sent by browsers and could be abused by a foreign origin.
Decision: Require exact expected `Origin` for Super User mutations and sign-in/sign-out.
Reason: VERIFIED — `requireSuperUserMutation` combines session and same-origin checks.
Mechanism: Expected origin uses request URL, host, and forwarded protocol; absent/mismatched origin returns 403.
Authority: Guards browser mutation admission, not institutional decision legitimacy.
Failure prevented: Cross-site request forgery against runtime and vector governance routes.
Evidence:
- implementation: `lib/auth/authorization.ts`; protected mutation routes
- test: `tests/runtime_authorization_guards.test.mjs`; `tests/runtime_quick_routes.test.mjs`
- policy/schema: route contracts
- Git commit: `605ac16`
Trade-off: Correct proxy forwarding configuration is required.
Status: VERIFIED
Associated decisions: D17

## F-086 — Trusted-service and scoped API credentials

Purpose: Supports server-to-server governance actions and separates Community read from vector submit access.
Problem: One shared key would grant unrelated permissions.
Decision: Use distinct internal decision/monitoring/lifecycle secrets and distinct `community:read`/`vector:submit` bearer keys; reject reused enabled secrets.
Reason: VERIFIED — configuration and API authentication enforce scope and minimum lengths.
Mechanism: Constant-time comparison returns 401 for invalid and 403 for valid wrong-scope credentials.
Authority: Each credential grants only its route-specific technical action; operator IDs remain `trusted_internal_unverified`.
Failure prevented: Credential scope escalation and one key authorizing all operations.
Evidence:
- implementation: `lib/runtime/config.ts`; `lib/auth/authorization.ts`; `lib/community/api-auth.ts`
- test: `tests/runtime_authorization_guards.test.mjs`; `tests/community_public_routes.test.mjs`
- policy/schema: active governance policies; README environment contract
- Git commit: `605ac16`; `c81f842`
Trade-off: Static secrets require external rotation and secure distribution.
Status: VERIFIED
Associated decisions: D17

## F-087 — Rate, body, and response security controls

Purpose: Bounds common request abuse and browser exposure.
Problem: Authentication alone does not limit payload size, repeated requests, framing, or MIME interpretation.
Decision: Apply streamed body limits, per-scope in-memory rates, sign-in throttling, CSP, HSTS in production, no-sniff, referrer, permissions, and frame-deny headers.
Reason: VERIFIED — release contract checks the header set.
Mechanism: Shared body reader enforces declared and streamed size; rates are stored in bounded process-local maps.
Authority: Admission/security controls only.
Failure prevented: Oversized bodies, basic brute force, clickjacking, and content-type sniffing.
Evidence:
- implementation: `lib/http/request-body.ts`; `next.config.ts`; auth/API helpers
- test: `tests/request_body_security.test.mjs`; `tests/production_release_contract.test.mjs`
- policy/schema: route-specific size limits
- Git commit: `1de9972`; `c81f842`
Trade-off: In-memory rates are not shared across processes and proxy-level limits are not committed.
Status: VERIFIED
Associated decisions: D17, D18

# U. Deployment architecture

## F-088 — Supervised production processes

Purpose: Runs the Next.js server and Python worker as separately restartable processes.
Problem: Web serving and analytical execution have different failure and runtime dependencies.
Decision: PM2 supervises exactly one Next.js process and one Node launcher for the configured Python worker.
Reason: VERIFIED — release contract asserts names, fork mode, restart policy, and environment.
Mechanism: Web binds `127.0.0.1`; worker uses an absolute Python executable with `shell=false`; both share absolute runtime root.
Authority: PM2 controls local process lifecycle, not evidence validity.
Failure prevented: PATH-dependent Python selection and one process crash permanently stopping service.
Evidence:
- implementation: `ecosystem.config.cjs`; `scripts/runtime-worker.mjs`
- test: `tests/production_release_contract.test.mjs`; `tests/runtime_worker_launcher.test.mjs`
- policy/schema: README production environment contract
- Git commit: `4d395d8`; `1de9972`
Trade-off: Repository defines no reverse proxy or TLS termination despite loopback binding.
Status: VERIFIED
Associated decisions: D18

## F-089 — Single-host file-backed topology

Purpose: Hosts runtime evidence, queue, uploads, and authority pointers on local persistent paths.
Problem: The research system needs durable state across web requests and process restarts.
Decision: Use one host, local filesystem queue/storage, one web instance, and one worker.
Reason: APPROVED BY MEHERAB — Next.js owns product/web/API concerns and Python owns statistical computation. A file-backed worker is sufficient for the current single-host VPS, keeps evidence inspectable, and avoids a database or broker before scale requires one.
Mechanism: PM2 processes share absolute runtime; upload storage is a separate absolute private root.
Authority: Local committed files and pointers are the runtime source of truth.
Failure prevented: Relative ephemeral-path ambiguity; not host loss or multi-host divergence.
Evidence:
- implementation: `ecosystem.config.cjs`; runtime path/store modules
- test: `tests/production_release_contract.test.mjs`; runtime concurrency tests
- policy/schema: runtime schemas
- Git commit: `1de9972`
Trade-off: No distributed queue, horizontal worker scaling, or repository-defined failover.
Implementation status: VERIFIED
Rationale status: APPROVED BY MEHERAB
Associated decisions: D18

## F-090 — Structural release checks and deployment gaps

Purpose: Verifies repository-backed process and security-header contracts before release.
Problem: Production configuration can regress independently of analytical tests.
Decision: Test PM2 topology, explicit Python/runtime/upload paths, loopback binding, and security headers.
Reason: VERIFIED — dedicated Node tests inspect configuration structure.
Mechanism: `production_release_contract.test.mjs` imports config under controlled environment values.
Authority: Structural checks do not deploy or monitor infrastructure.
Failure prevented: Accidental PATH fallback, missing process, public bind, and absent header configuration.
Evidence:
- implementation: `ecosystem.config.cjs`; `next.config.ts`
- test: `tests/production_release_contract.test.mjs`
- policy/schema: package scripts and README deployment section
- Git commit: `1de9972`
Trade-off: No committed CI workflow, IaC, reverse-proxy/TLS config, backup automation, or rollback automation exists.
Status: VERIFIED
Associated decisions: D18, D19

# V. Test architecture

## F-091 — Algorithm, schema, and governance tests

Purpose: Checks numerical rules, candidate contracts, evidence schemas, and governance transitions.
Problem: A local calculation change can invalidate evidence authority without a type error.
Decision: Use Python unit/contract tests for validation, folds, candidates, intervals, formulas, monitoring, commits, and lifecycle.
Reason: VERIFIED — tests assert exact policies, hashes, prohibited transitions, and boundary values.
Mechanism: `unittest`/pytest-style files create temporary evidence fixtures and recompute expected outputs.
Authority: Tests provide change evidence; they do not authorize deployment.
Failure prevented: Silent algorithm/policy drift and schema-contract regression.
Evidence:
- implementation: `tests/test_*.py`
- test: temporal, candidate, formula, monitoring, commit, and lifecycle test families
- policy/schema: `config/*.schema.json`; active policies
- Git commit: `5925c54`; `25e528e`; `be179e6`
Trade-off: T1 did not execute these suites; this entry documents repository structure only.
Status: VERIFIED
Associated decisions: D19

## F-092 — API, parity, concurrency, and compatibility tests

Purpose: Checks route admission, authorization, cross-language authority resolution, recovery, and historical contracts.
Problem: Python evidence and TypeScript readers can disagree even when each passes isolated tests.
Decision: Use Node API tests plus parity, concurrency, failure/recovery, security, release, and backward-compatibility suites.
Reason: VERIFIED — tests exercise stale pointers, lost responses, lock contention, old versions, and security failures.
Mechanism: Node's test runner imports route/server modules and constructs temporary runtime trees; paired Python tests validate matching authority.
Authority: Protects governance invariants across implementation languages.
Failure prevented: Reader/writer parity drift, duplicate queue work, stale-authority acceptance, and legacy-version breakage.
Evidence:
- implementation: `tests/*.test.mjs`; paired `tests/test_product_v2_*.py`
- test: `runtime_lifecycle_contract_parity`, worker concurrency, request-body security, legacy field/cross-version suites
- policy/schema: archived and current runtime schemas/policies
- Git commit: `92807d3`; `1de9972`
Trade-off: Broad fixture suites are costly; T1 intentionally did not run full regressions.
Status: VERIFIED
Associated decisions: D18, D19

# W. System boundary — mobile client

The DengueOps Community mobile application is maintained in a separate repository and consumes Community/vector APIs. Its Flutter, Android, Rust, camera, local persistence, and release architecture are outside this document and require separate evidence inspection.

# Evidence conflict reconciliation

| Conflict | Status | Reconciliation |
|---|---|---|
| `operationalDhakaValidation` projection | RESOLVED | All Community projections remain false without real Dhaka operational validation; preparedness publication is a separate field. |
| Ethics statement | RESOLVED | Current persisted runtime/vector/GPS behavior and evidence boundaries are documented. |
| Assumptions and limitations | RESOLVED | Active text now describes current authentication, assignment, uncertainty, preparedness, deployment, and vector limits. |
| Methodology summary | RESOLVED | Active text now documents 11 candidates and the current authority sequence. |
| Analytics README | RESOLVED | Current Quick Forecast, interval fallback, and downstream preparedness behavior are documented. |
| Formula `approved` semantics | RESOLVED | Explanatory prose defines internal activation; governed identifiers and hashes remain unchanged. |
| Unversioned Community routes | PARTIALLY RESOLVED | Routes are documented as deprecated temporary compatibility; dependency verification, migration, and retirement remain pending. |
| Immutability terminology | RESOLVED | Current docs distinguish content integrity, permissions, assignment treatment, and governed vector deletion. |

# Remaining human rationale gaps

| Feature | Missing rationale | Documentation impact |
|---|---|---|
| F-012 | Historical basis for the exact initial-window, embargo, and 52–68 fold constants. | Governing configuration is documented; numeric-choice rationale is not. |
| F-028 | Historical basis for exact per-model hyperparameter values. | Frozen configurations are documented; numeric-choice rationale is not. |
