# DengueOps AI Web — Technical Design and Rationale

Primary baseline: `22718a2ab1fc7a07c7872b94698ab44909cae4a9`

Detailed evidence: `DENGUEOPS_WEB_FEATURE_ARCHITECTURE.md` and `DENGUEOPS_WEB_RATIONALE_REVIEW.md`.

## 1. System Scope and Design Boundaries

DengueOps AI Web is a Dhaka South research system for two linked tasks: aggregate dengue-case forecasting and downstream hospital preparedness planning. It accepts governed weekly dengue/climate data, assesses registered model candidates, assigns one model through explicit governance, produces operational forecasts, and calculates formula-bound preparedness evidence.

The bundled profile uses deterministic synthetic data. Repository tests establish software behavior and evidence integrity; they do not establish epidemiological validity, real-world calibration, or operational effectiveness. The two-week output is a preparedness-planning horizon, not patient-level or clinical prediction.

| Claim area | Supported scope | Excluded claim |
|---|---|---|
| Forecast | Aggregate two-week dengue cases for the configured Dhaka South deployment | Diagnosis, triage, patient prognosis, or guaranteed future counts |
| Model evidence | Governed temporal comparison of registered candidates | Globally best model or exhaustive search |
| Preparedness | Formula-derived planning gaps against capacity references | Live availability, hospital-approved requirements, or automatic allocation |
| Governance | Technical Super User/service decisions with content-bound evidence | Institutional, hospital, regulatory, or clinical approval |
| Community data | Curated current forecast/preparedness and protected vector intake | Public raw runtime evidence, images, or GPS |

The DengueOps Community mobile application is maintained separately. This report covers only the Next.js/Python web/backend repository and its Community/vector APIs. It makes no claims about Flutter, Android, Rust, camera, local mobile persistence, or mobile release architecture.

Current claims and privacy boundaries are summarized in `docs/ASSUMPTIONS_AND_LIMITATIONS.md` and `docs/ETHICS_STATEMENT.md`.

## 2. System Architecture and Runtime Separation

```text
Browser / trusted service / Community client
                    |
                    v
       Next.js routes and server policies
       identity, request bounds, intent validation
                    |
                    v
     isolated workspace + file-backed job queue
                    |
                    v
       separately supervised Python worker
       validation, fitting, metrics, monitoring
                    |
                    v
      staging -> validated commit -> pointer
                    |
                    v
       verified internal and curated readers
```

Next.js owns HTTP contracts, authentication, same-origin checks, request bounds, operator intent, and authority orchestration. It resolves server-side policies and current pointers; the browser does not provide filesystem paths, model parameters, authority hashes, or normal operational model identity. Python owns dataframe operations, model adapters, temporal assessment, prediction intervals, monitoring calculations, formula execution, and evidence commit validation.

This boundary separates admission from calculation and publication. A successful Python process is insufficient: its output becomes consumable only after schema, cross-artifact, and hash checks produce a commit. TypeScript readers then verify the commit and pointer again. `app/api/runtime/**`, `analytics/runtime_worker.py`, `analytics/runtime_commit.py`, and `lib/runtime/*-reader.ts` implement these stages.

Mutable runtime storage is separate from source-controlled `data/`. `DENGUEOPS_RUNTIME_ROOT` must be absolute and cannot resolve inside the bundled data directory. Each upload receives a UUID workspace with separate original inputs, canonical inputs, metadata, and logs. Exclusive creation and path containment prevent two requests from sharing intermediate files or escaping their workspace.

The queue is file-backed: job records move through pending, running, completed, and failed directories. One worker claims jobs through exclusive rename and a global analytics lock. This serializes statistical execution and matches the current single-host VPS scope.

**APPROVED BY MEHERAB:** Next.js was chosen for the product/web/API layer and Python for statistical computation. File-backed orchestration is sufficient for the current single-host deployment, keeps evidence directly inspectable, and avoids adding a database or broker before scale requires one. This is not a horizontal-scaling claim.

The topology trades infrastructure simplicity for host dependence and serialized work. No distributed queue, shared authority database, object-store replication, multi-worker coordination, or repository-defined failover exists. PM2 supervises one loopback-bound Next.js process and one explicit-Python worker. Relevant evidence: `ecosystem.config.cjs`, `scripts/runtime-worker.mjs`, `lib/runtime/config.ts`; release hardening commit `1de9972`.

## 3. Data Intake and Validation Engine

Validation is a distinct engine because input acceptance is an authority boundary, not a side effect of fitting. A dataset can pass or fail before any estimator is constructed. Assessment and Quick Forecast consume only the canonical files and validation record produced by this boundary.

The upload route bounds the complete multipart body and each CSV. It rejects unsupported MIME types, NUL/control bytes, apparent binary content, duplicate headers, inconsistent row widths, and malformed quoted records. Original bytes are stored exclusively in the workspace and assigned SHA-256 identities.

Python validation then enforces:

- required case and climate columns and numeric domains;
- ISO epidemiological periods, Monday `date_start`, chronological order, and no duplicate/interior missing weeks;
- one consistent geography;
- case/climate source identity and period overlap;
- nonnegative case counts and bounded climate values;
- deterministic canonical CSV output and canonical-file hashes.

The 18-feature contract fixes both names and order. Its information groups are recent dengue burden, lagged climate, short-term rolling/trend behavior, and seasonal/calendar effects. Targets are excluded from the input vector. Climate and case lags, shifted rolling windows, and forecast labels are constructed only after chronological ordering.

**APPROVED BY MEHERAB:** This compact feature set represents pre-prediction information while limiting leakage and unnecessary dimensionality. It is neither exhaustive nor claimed scientifically optimal. The governed feature-order SHA prevents a model from receiving the same column names in a different order or an unsupported substitute.

Assessment uses expanding training, one validation row per fold, and no shuffle. Policy metadata declares one embargo row; active leakage code derives the effective two-row training purge from the two-week target. Preprocessing is fold-local: scaled candidates fit their scaler only on that fold's training rows; tree candidates use their registered no-scaler path. A temporal leakage auditor verifies feature availability, indexes, matrix identities, and purge rules before evidence can commit. Commit `5925c54` introduced the current leakage hardening.

The policy precomputes one common plan before candidate execution: 104 initial training rows, minimum 52 and maximum 68 recent folds, and older rows retained in expanding training. A candidate must complete every planned fold to be selection-eligible. Candidate failure changes only that candidate's evidence; it cannot remove a difficult period, shrink the plan, or change another candidate's conditions.

**APPROVED BY MEHERAB:** The two-week target provides planning lead time while remaining close to current dengue conditions. It is not a clinical horizon and lacks separate external epidemiological validation.

**UNRESOLVED:** The historical basis for the exact initial-window, embargo, and 52–68 fold constants was not recoverable. The governing configuration and leakage behavior are documented; the original numeric-choice rationale is not.

Key evidence: `analytics/input_validation.py`, `analytics/feature_engineering.py`, `analytics/temporal_leakage.py`, `analytics/validation_backtest.py`, and policy `RUNTIME.ASSESSMENT.DYNAMIC_EXPANDING_FOLDS`.

## 4. Evidence Integrity and SHA-256 Authority

The runtime treats an evidence ID as a locator, not proof. Authority is bound to exact bytes and structured contracts through several independent controls.

| Control | Guarantee |
|---|---|
| Canonical JSON hashing | Equivalent governed objects receive one stable policy/formula/snapshot identity independent of formatting. |
| SHA-256 artifact hashes | Downstream evidence references exact persisted bytes rather than filename or ID alone. |
| JSON Schema validation | Content has the required version, fields, types, enums, and closed-object shape. |
| Commit record | Declares the required artifact set, identities, hashes, policy, status, and publication time. |
| Staging | Partial generation has no read authority. |
| Commit-last publication | All required artifacts reconcile before the commit exists. |
| Verified pointer | Selects current state and binds its commit and key presentation artifacts. |

Canonical policy and formula hashes serialize sorted keys with compact separators and exclude the self-hash field. Raw file hashes remain separate where exact bytes matter. This distinction allows the system to identify both logical configuration content and persisted artifact bytes.

SHA-256 is used because a name such as `assessmentId`, `modelId`, or `latest.json` does not prove content remained unchanged. Decisions bind the assessment commit and summary hash; assignments bind decision, qualification, registry, parameter, preprocessing, and feature-order hashes; forecasts bind assignment and canonical input hashes. Readers recompute those values before returning authority.

Publication occurs in family-specific staging directories. Commit validators reconcile schemas, policy/registry identity, row/fold counts, model identity, internal artifact references, and prohibited outputs. They write the commit last, move the complete directory with `os.replace`, fsync the parent, and only then replace a current pointer under a lock. A worker that exits without a valid commit is failed even if it produced plausible files.

Pointer replacement is atomic within the local filesystem. Deployment and assignment locks serialize writers; expected-pointer hashes prevent lost updates. Path helpers resolve absolute paths, validate UUID-like identifiers, reject traversal and symlink aliases, and require files to remain under their configured root.

Run and assessment bundles receive read-only filesystem permissions after commit. Assignment publication uses hashes, exclusive directories, locks, and pointer verification but does not apply the identical permission step. Vector intake has separate commit-once/idempotency controls and permits governed permanent deletion with a tombstone.

These controls provide logical/content integrity and fail-closed authority resolution. They do **not** provide universal physical immutability, hardware WORM storage, protection from a privileged operator, or prevention of authorized deletion. `analytics/runtime_commit.py`, `analytics/runtime_assessment_commit.py`, `analytics/runtime_model_lifecycle_commit.py`, `lib/runtime/paths.ts`, and `lib/runtime/store.ts` are the main implementations.

## 5. Model Isolation and Candidate Registry

“Model isolation” has a specific scope here. It is not container isolation or one process per model.

| Isolated dimension | Mechanism |
|---|---|
| Candidate construction | Explicit trusted adapters map registered IDs to supported estimator families. |
| Parameters | Fixed registry values and parameter SHA; browser parameters and runtime search are rejected. |
| Preprocessing | Fresh candidate/fold state; scaler identity and fold-training-only scope are registered. |
| Failure | Fold/candidate exceptions become that candidate's failure evidence. |
| Evaluation conditions | One precommitted common fold plan is shared but cannot be mutated by candidates. |
| Evidence | Per-candidate folds, metrics, warnings, failures, and identities are committed separately. |

`analytics/model_factory.py` and the trusted local adapters construct only known families. A new model requires implementation, registry entry, policy compatibility, schemas, and tests. Unknown IDs, mismatched family, changed parameter SHA, changed preprocessing identity, or changed feature order fail closed.

The registry has 11 candidates: two non-deployable baselines—four-week moving average and 52-week seasonal naive—and nine selectable learned candidates: Ridge, Poisson regression, Random Forest, Gradient Boosting, Elastic Net, negative-binomial regression, Extra Trees, histogram gradient boosting, and spline Poisson GAM.

Baselines answer whether learned candidates improve on simple references; they cannot be assigned. Learned candidates span linear, count, tree/ensemble, and smooth nonlinear assumptions. The registry records library identity, fixed hyperparameters, preprocessing, deterministic seeds, minimum training rows, output-domain rules, selection complexity rank, and failure policy.

**APPROVED BY MEHERAB:** Model-family diversity tests different modeling assumptions while frozen configurations keep the comparison deterministic and prevent ungoverned hyperparameter search. The registry is a governed comparison set, not an exhaustive or optimal model claim.

**UNRESOLVED:** The historical selection basis for exact per-model hyperparameter values was not recoverable. Their current authority comes from the governed registry and hashes, not a documented tuning study.

Key evidence: `config/candidate_models.json`, `config/candidate_models.schema.json`, `analytics/model_candidates.py`, `analytics/model_factory.py`; registry generalization commit `fdc5362`, Poisson GAM commit `33bd21e`.

## 6. Assessment, Ranking and Technical Winner

Assessment creates comparative evidence for one validated dataset. It rechecks canonical data and policy/registry hashes, runs every prequalified candidate on the common rolling-origin plan, and records fold predictions, actuals, errors, runtime, warnings, and failures.

Eligibility precedes ranking. A selectable learned candidate must satisfy feature/minimum-row requirements and complete every planned fold with zero disqualifying failures. Baselines remain comparison-only. Partial candidate evidence is retained but cannot become the technical winner.

The assessment reports MAE, RMSE, WAPE, median absolute error, maximum absolute error, clipping/warning counts, and fold completion. Ranking uses lowest MAE first, then the declared tolerance-aware sequence: RMSE, WAPE, median absolute error, maximum absolute error, selection complexity rank, and stable model ID. Client metric weights, aggregate weighted scores, current-model preference, and successful-fold intersections are prohibited.

**APPROVED BY MEHERAB:** MAE is primary because it remains interpretable in dengue-case counts and is less dominated by unusually large weekly errors than squared-error metrics. Secondary metrics discriminate further; complexity rank and stable identity eliminate ambiguity when predictive metrics tie.

The technical winner is the deterministic result of this policy over eligible assessment evidence. It is not an approval or deployment model. The assessment commit explicitly avoids updating the current forecast pointer and cannot modify assignment. This preserves the measured result even when a later human decision selects an eligible non-winner.

Assessment evidence includes the summary, rolling validation, candidate comparison, recommendation, selected-candidate record, feature evidence, and policy/registry identities. `analytics/runtime_assessment.py`, `analytics/runtime_assessment_evidence.py`, `analytics/runtime_assessment_commit.py`, and `lib/runtime/assessment-ordering.ts` implement the workflow.

## 7. Governance: Decision, Qualification and Assignment

```text
Assessment
→ Technical winner
→ Human decision
→ Qualification
→ Assignment
→ Operational forecast
```

The states are separate because comparative evidence, operator intent, executable compatibility, persistent authority, and routine fitting answer different questions.

| State | Creates | Does not create |
|---|---|---|
| Assessment | Committed candidate/fold evidence | Decision, authorization, or assignment |
| Technical winner | Server-derived ranking result | Approval or operational authority |
| Human decision | Selected eligible candidate and one-run authorization | Persistent assignment or institutional approval |
| Qualification | Decision-bound end-to-end forecast evidence | Untouched holdout evidence or deployment assignment |
| Assignment | Persistent exact model/configuration authority | A new fitted model artifact for all future data |
| Operational forecast | Current run evidence from assigned-model refit | Reassessment, reranking, or reassignment |

### Technical winner and human decision

The server derives the winner from committed assessment artifacts; the client submits intent and the expected assessment summary hash. A Super User or enabled trusted service may approve the technical winner or an eligible learned non-winner. Baselines, failed candidates, diagnostics, unknown IDs, arbitrary parameters, and stale assessments are rejected.

An override preserves the original winner and requires a bounded reason plus explicit acknowledgement that the technical winner was not selected and uncertainty may be limited. Technical authentication identifies an operator; active policies record `institutionalApproval: false` and `trusted_internal_unverified` identity.

### One-run authorization and qualification

A final decision creates at most one authorization, one reservation, and one qualification run. Automatic retry is disabled for this authority. Consumption occurs after committed pointer publication; recovery can derive consumption from the committed run if the final event write was interrupted.

Qualification reconstructs the selected registered model and verifies the decision, authorization, assessment, fold plan, parameter/preprocessing/feature identities, and canonical dataset. It refits only that model and tests the governed forecast publication path. It does not repeat candidate comparison or operational preparedness.

Qualification is not persistent assignment and not an untouched scientific holdout. Its purpose is workflow compatibility and content-bound evidence generation for the exact selected configuration.

### Persistent assignment

Assignment is a separate lifecycle action. Its evidence records assignment ID/action, exact model ID/family, parameter SHA, preprocessing identity, feature-order SHA, registry SHA, lifecycle policy, source assessment/qualification, and previous assignment when applicable.

The first assignment requires no prior pointer. A replacement must name and reverify the expected current pointer, prior assignment ID, and prior assignment commit. This prevents concurrent operators from replacing an authority they did not observe.

A deployment-scoped assignment pointer selects current model authority without rewriting history. Quick Forecast resolves this pointer and every referenced identity; profile fallback is disabled for the current path. Assessment, qualification, monitoring, and new operational data cannot update the pointer automatically.

Evidence: `lib/runtime/decision-store.ts`, decision policy `RUNTIME.INTERNAL_ONE_RUN_MODEL_DECISION`, `analytics/runtime_approved_forecast.py`, `analytics/runtime_model_lifecycle*.py`, and `lib/runtime/active-model-resolver.ts`; assignment workflow commit `cfe0290`.

## 8. Operational Forecast, Uncertainty and Monitoring

### Operational forecast

Quick Forecast begins with the verified current assignment and a validated workspace. The queued job binds the canonical case/climate hashes, validation record, expected assignment pointer, and an authority snapshot. The worker rechecks them before fitting; the committer checks authority again before publication.

The worker constructs a fresh estimator from the exact assigned candidate registry entry, fits its registered preprocessing/model on current validated labelled rows, builds the current inference row, and produces the two-week forecast. Refitting is allowed and expected: assignment governs model family/configuration, not a permanently frozen fitted object.

Operational forecasting does **not** compare candidates, rerank, reassign, or silently trigger reassessment. Its pipeline summary records `candidateComparisonPerformed: false`. A successful bundle commits forecast, calibration, uncertainty, dashboard, run metadata, and model card before updating the current forecast pointer. Separation from assessment was established in commit `4d6a03b`.

### Prediction interval

Uncertainty is separate from ranking. The resolver follows the assignment to its source assessment and extracts only that candidate's rolling-origin out-of-fold absolute residuals. It rejects candidate pooling, in-sample residuals, benchmark fallback, and stale assessment identity.

With at least nine compatible residuals, the engine sorts residuals and selects rank `ceil((n+1) × 0.90)`, bounded to the available sample. It subtracts/adds that value around the raw point, clips the lower raw bound at zero, floors the lower reported bound, and ceils the upper reported bound. The interval carries policy and calibration provenance.

If the candidate has fewer than nine compatible residuals, the point forecast remains valid and the response records `point_only` with a reason. No percentage or pooled fallback is fabricated.

**APPROVED BY MEHERAB:** 90% is a practical planning interval and nine residuals are a minimum engineering sufficiency threshold. Neither value is externally validated; both should be reconsidered with mature prospective outcomes. Historical OOF coverage is not a guarantee of real-world probability coverage. Evidence: `analytics/prediction_interval.py`, policy `RUNTIME.FORECAST.UNCERTAINTY`; commit `25e528e`.

### Outcome evidence and monitoring

After a forecast target period is complete, a trusted observation can create a separate outcome bundle. The system verifies the forecast commit, period maturity, observation source/record identity, and payload hash. Outcome evidence does not rewrite or retrain the forecast.

Monitoring compares current features with the assignment source assessment using reference-defined PSI bins, compares mature MAE/RMSE/WAPE ratios with assigned-candidate OOF references, and checks whether a later verified reassessment changed the technical winner. Degradation evidence binds the exact assignment, forecast, outcome set, monitoring summary, and policy.

Evidence confidence combines available calibration, interval precision, input stability, data quality, and mature performance components. Missing permitted components cause weight renormalization. It is an evidence-quality index, not model accuracy or probability that a forecast is correct.

**APPROVED BY MEHERAB:** PSI/performance thresholds and confidence weights/bands are provisional project controls for stable, watch, and material-change states, not universal statistical cutoffs. Monitoring may recommend review; policy prohibits automatic reassessment and assignment mutation. `analytics/runtime_governed_monitoring.py`, `analytics/governed_monitoring.py`, and the active model-monitoring policy implement this boundary; commit `be179e6`.

## 9. Formula Governance and Preparedness

Formula governance is independent of model governance because a forecasting model and an operational planning rule have different inputs, identities, owners, and change lifecycles. Changing a resource coefficient or gap expression should not require retraining or silently create a new ML model; changing an assigned model should not silently change preparedness arithmetic.

The formula registry records formula ID/version, slot, expression, declared inputs, input/output units, scope/status, limitations, and canonical formula SHA. The activation policy binds one formula ID/SHA to the operational `inventory.gap` slot and also binds inventory, coefficient, allocation, and rounding authority. Registry presence alone does not activate a formula.

The safe interpreter parses expressions with Python AST but does not call `eval`. It accepts Decimal-compatible integers/canonical strings, `+`, `-`, `*`, `/`, unary signs, and only `min`, `max`, and `ceil`. It rejects unknown names, floats/booleans as inputs, keyword calls, attribute access, subscripting, comparisons, comprehensions, control flow, unsupported functions/nodes, division by zero, non-finite values, excessive magnitude/scale, and expressions exceeding byte/node/depth/operation limits.

These controls prevent arbitrary code execution, undeclared variables, hidden coefficient changes, formula substitution, scope confusion, and ambiguous version identity. Exact formula and policy hashes are copied into preparedness evidence.

Repository-local formula status `approved` means internally activated/governed active only. It does not mean hospital, institutional, regulatory, or clinical approval. Existing identifiers and hashes retain the historical word for compatibility; explanatory prose uses “activated” or “governed active.”

Operational preparedness resolves one authority snapshot:

```text
exact current forecast
+ current governed hospital inventory
+ activated inventory-gap formula and coefficient
+ operational planning policy
→ hospital-level resource-gap evidence
```

The inventory contains a current 13-hospital Dhaka cohort. Participating hospitals with unknown selected capacity remain visible so missing evidence is explicit; they produce unavailable fields rather than disappearing or receiving fabricated values. Nine currently have a selected capacity reference and four do not. Capacity reference is a planning input, not current live availability; live available beds remain null/not reported.

Forecast cases are allocated across known-capacity participating hospitals using the governed official-capacity-proportional method. The active expression is `max(0, ceil(allocatedForecastCases * resourcePerCase) - availableResource)` and returns bed units.

**APPROVED BY MEHERAB:** `resourcePerCase = 0.050000` is a demonstration/operational-planning coefficient used to exercise the governed calculation. It is not an admission rate, hospitalization probability, clinical standard, or hospital-approved requirement. Deployment-specific coefficients require separately authorized operational evidence.

Qualification preparedness remains synthetic and non-operational. Operational preparedness is separately committed downstream of current forecast/inventory/formula authority. Formula updates can therefore be activated through formula policy without changing assessment results, retraining the model, or updating assignment. Evidence: `analytics/formula_registry.py`, `analytics/safe_formula.py`, `analytics/runtime_operational_preparedness.py`, `analytics/hospital_inventory.py`; formula introduction commit `6ce2f09`, operational preparedness commit `d3a3538`.

## 10. Community and Vector Backend

### Community read model

Community consumers receive a curated projection, not raw runtime artifacts. Server readers verify the current forecast, interval/confidence state, operational preparedness, and hospital inventory before mapping them to public contracts. The projection exposes area, observed/forecast series, point/interval status, evidence confidence, facility planning state, capacity reference, freshness, and explicit unavailable values.

It omits model/assessment/decision/assignment IDs, internal policy and artifact hashes, filesystem paths, training rows, formulas, allocation shares, raw vector images, and GPS. This prevents clients from reconstructing authority from internal files or displaying unverified historical evidence. `Cache-Control: no-store` prevents intermediaries from treating a prior response as current.

`/api/community/v1/current` is the preferred read contract and requires the `community:read` bearer credential. Vector submission uses a distinct `vector:submit` credential. The unversioned forecast/dashboard/hospitals endpoints remain deprecated temporary compatibility interfaces; no removal date exists. Retirement requires dependency verification and client migration to `/api/community/v1/...`.

Current public evidence keeps `operationalDhakaValidation: false`; executable preparedness is communicated separately through preparedness status/evidence. Real data scope alone does not imply completed operational validation.

### Vector backend

Vector intake accepts bounded JPEG, PNG, or WebP multipart uploads. The declared MIME type must match JPEG/PNG/WebP magic bytes; SVG and arbitrary bytes are rejected. Files are staged and moved into a configured private root outside `public/`, using restricted directory/file modes. Images are returned only through authenticated review routes with `private, no-store` and `nosniff` headers.

GPS metadata is optional but validated narrowly: latitude and longitude must appear together and remain in valid ranges; accuracy cannot appear without coordinates and must be nonnegative. Private metadata may retain coordinates, accuracy, capture time, note, content hash, and storage key. The analytical projection emits only included submissions with valid coordinates.

`clientSubmissionId` is a UUID that defines one logical observation. First accepted evidence binds the ID. An exact replay returns the existing receipt; the same ID with different image hash/type, timestamp, coordinates, accuracy, or note returns `409 idempotency_conflict`. Submissions without an ID remain supported for compatibility but are marked `legacy_unverified` and cannot be retry-deduplicated.

Protected review can exclude evidence from analysis while retaining intake evidence and a reason/actor/timestamp disposition. Permanent deletion requires Super User authentication, same-origin request, governed reason, and exact confirmation. It removes active image/metadata and retains a minimal private tombstone containing IDs, actor/time, reason, and original evidence SHA—no image, coordinates, or note. Reuse of a deleted logical ID returns `410 submission_deleted`, preventing resurrection.

The repository implements technical privacy boundaries, not a complete legal/privacy program. It does not establish consent, encryption at rest, retention schedules, or legal compliance. Evidence: `lib/community/public-read-model.ts`, `lib/community/api-auth.ts`, `lib/community/vector-storage.ts`; Community commit `c81f842`, GPS/idempotency commit `b7e37ab`, deletion commit `ef8ed09`.

## 11. Security, Reliability and Deployment

### Security

Super User credentials are configured outside the repository. Password verification accepts only the fixed scrypt format and parameters (`N=16384`, `r=8`, `p=1`) and uses timing-safe comparison. Failed sign-ins are bounded by a process-local per-source throttle.

Sessions use a closed payload signed with HMAC, an eight-hour limit, and `HttpOnly`, `SameSite=Strict`, path-scoped cookies; production adds `Secure`. Protected mutations require both a valid session and exact same-origin request. An enabled trusted service can use only its distinct server-side decision, monitoring, or lifecycle secret and bounded configured operator identity.

Community read and vector submission keys are distinct and scope-checked. Wrong-scope credentials receive 403; invalid credentials receive 401. Community/vector and sign-in rate limits are bounded in-memory controls, not distributed enforcement. Shared body readers enforce both declared and streamed byte limits. Global headers configure CSP, HSTS in production, `nosniff`, referrer policy, permissions policy, and frame denial.

These controls establish technical identity and request admission only. They do not create hospital, institutional, clinical, regulatory, or official public-health authority. Evidence: `lib/auth/*`, `lib/community/api-auth.ts`, `lib/http/request-body.ts`, `next.config.ts`; authentication commit `605ac16`.

### Reliability

Workspace isolation and exclusive file creation prevent cross-request intermediate-state collision. The worker uses a global analytics lock, exclusive job claim, 15-second heartbeat, 90-second stale threshold, and job-specific timeout. It terminates abandoned process groups and distinguishes an already committed job from an abandoned staging job.

Start markers reconcile lost HTTP responses: an identical retry recovers the original job/run IDs rather than enqueueing duplicate work. Expected pointer hashes detect authority changes between request and execution. Staging, commit-last publication, atomic pointer replacement, locks, and verified readers prevent partial output or stale state from becoming current.

Failure is generally fail-closed. Missing/tampered current pointers, schema/hash mismatch, incompatible policy/registry identity, changed assignment authority, or incomplete commit makes the requested read/run unavailable. Monitoring failure does not invalidate a previously committed forecast, and it cannot change assignment.

### Deployment

PM2 supervises exactly one Next.js production process and one Node launcher for the Python worker. The web process binds to `127.0.0.1`; the worker uses an absolute configured Python executable with no PATH fallback. Runtime and Community upload roots must be absolute persistent local paths.

The repository does not contain a CI workflow, IaC, reverse-proxy/TLS termination configuration, distributed queue, multi-worker scaling, backup automation, or repository-defined disaster recovery. Security headers and PM2 process structure have focused release contract tests, but operational provisioning remains external.

## 12. Design Trade-offs and Current Limitations

| Area | Current choice | Benefit | Limitation | Revisit when |
|---|---|---|---|---|
| Evidence maturity | Synthetic capability-demonstration profile | Deterministic end-to-end qualification | No real-world Dhaka calibration or performance claim | Verified local historical/prospective evidence is available |
| Runtime storage | Single-host files and atomic rename | Inspectable content-bound evidence; low orchestration overhead | Host dependence; no replication/distributed transactions | Availability or multi-host requirements increase |
| Worker | One globally locked analytical process | Simple concurrency and predictable resource use | Serial queue; no horizontal worker scaling | Queue latency or throughput becomes unacceptable |
| Validation plan | Fixed expanding-window policy | Comparable leakage-controlled evidence | Exact numeric constants lack recoverable historical rationale | New evidence supports policy revision |
| Candidate configuration | Frozen registered parameters | Deterministic identity; no hidden tuning | Exact hyperparameter rationale remains unresolved | Governed tuning evidence is approved |
| Candidate set | 2 baselines + 9 learned models | Tests multiple modeling assumptions | Not exhaustive or guaranteed optimal | New families have governed adapters/evidence |
| Uncertainty | Candidate-specific 90% OOF residual interval | Binds uncertainty to assigned model evidence | No prospective coverage guarantee; point-only when insufficient | Mature outcomes support recalibration |
| Monitoring | Provisional PSI/performance/confidence thresholds | Produces bounded review signals without authority mutation | Thresholds are project controls, not universal cutoffs | Prospective outcome volume is sufficient |
| Preparedness | Capacity-reference formula with `0.050000` coefficient | Separates planning-rule governance from ML | Coefficient is demonstrative; capacity is not live availability | Authorized local operational evidence exists |
| Hospital cohort | Retain 13 facilities, including missing capacity | Missingness remains explicit | Four facilities have unavailable capacity-dependent outputs | Verified capacity or scope decision changes |
| Community APIs | v1 preferred; unversioned compatibility retained | Avoids immediate client breakage | Duplicate contracts and undefined retirement completion | Dependencies are verified and clients migrated |
| Vector evidence | Private local storage, idempotency, exclusion, tombstones | Prevents public raw exposure, duplicates, and deleted-ID resurrection | No repository-governed consent, encryption-at-rest, or retention program | Formal privacy/legal controls are adopted |
| Release/deployment | PM2 structural checks, external provisioning | Explicit web/worker/process contract | No CI, IaC, proxy/TLS, backup, or automated rollback in repo | Deployment becomes operationally managed |

## 13. Technical Decision Summary

| Decision | Reason | Authority effect |
|---|---|---|
| Two-week forecast target | Provides preparedness lead time while remaining near current conditions | Defines planning output; does not imply clinical validity |
| Validation before fitting | Input contract and provenance must be authoritative independently of model success | Only canonical validated data can enter assessment/forecast |
| Common temporal fold plan | Keeps candidate evaluation conditions identical and leakage-controlled | Candidate failures cannot alter comparison periods |
| Fold-local preprocessing | Prevents validation-distribution information entering training transforms | Preprocessing evidence is candidate/fold bound |
| Frozen candidate registry | Makes family, parameters, preprocessing, and feature order reproducible | Runtime/browser cannot create an ungoverned variant |
| Server-derived technical winner | Keeps ranking deterministic and bound to committed assessment evidence | Winner is evidence, not approval or assignment |
| Human override with reason | Allows bounded governance choice without erasing the measured winner | Selects only an eligible assessed learned model for one run |
| Qualification separate from assignment | Tests the selected publication path without silently adopting the model | Qualification evidence can support, but cannot create, persistent authority |
| Persistent assignment pointer | Separates operational model identity from assessment/qualification history | Exact verified assignment controls routine forecasting |
| Operational refit without reassessment | Applies the current assigned configuration to current data | Fit changes per run; model identity/assignment does not |
| Candidate-specific interval | Prevents pooled or unrelated residuals from representing the assigned model | Changes presentation only; never ranking or assignment |
| Monitoring cannot mutate authority | Drift/degradation evidence needs human review and separate lifecycle action | May recommend review; cannot reassess or assign automatically |
| Formula governance separate from ML | Planning rules and coefficients change under different evidence/authority | Formula activation does not retrain or reassign the model |
| Capacity reference differs from availability | Missing/live resource state must not be fabricated | Unknown capacity yields unavailable fields; live beds stay null |
| Curated Community projection | Public clients need current state, not internal evidence topology | Server retains authority; internal paths/hashes/raw GPS remain private |
| Stable vector submission identity | Retries must map to one logical observation | Exact replay is idempotent; conflicting reuse returns 409 |
| Content-bound commit and verified pointer | IDs alone do not prove artifact contents or currentness | Exact committed bytes plus pointer define consumable authority |
| Separate supervised worker | Statistical execution must outlive requests and fail independently | Web admits intent; worker calculates; commit controls publication |
