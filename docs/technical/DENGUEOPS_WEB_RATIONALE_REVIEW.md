# DengueOps AI Web Rationale Review

Scope: project-owner questions only. Repository facts describe current evidence; they do not establish historical intent.

# Human rationale questions

## HR-01 — Why a two-week forecasting horizon?

Feature(s): F-012 — Expanding-window plan and target-horizon purge.
Repository fact: `target_cases_next_2w`, `horizon_weeks: 2`, 104 initial rows, one-row embargo, and 52–68 fold limits are enforced by `feature_engineering.py`, `temporal_leakage.py`, and the active assessment policy.
Missing rationale: Git and repository documents do not establish why two weeks or the exact rolling-plan constants were preferred.
Why it matters: The write-up can prove implementation, not claim horizon suitability.
Decision needed: Why were the two-week horizon and exact rolling-plan constants selected, and was the basis epidemiological, operational, data-driven, or a demonstration constraint?

## HR-02 — Why the current 18-feature contract?

Feature(s): F-010 — Feature contract and order identity.
Repository fact: `FEATURE_COLUMNS` fixes 18 inputs: case lags, climate lags, rolling/growth features, and calendar/monsoon features; policies bind their order hash.
Missing rationale: The repository explains leakage controls but not why this exact combined feature set was selected.
Why it matters: The write-up cannot characterize the set as scientifically selected or complete.
Decision needed: What project reasoning selected these four feature groups and excluded other candidate predictors?

## HR-03 — Why these candidate model families and settings?

Feature(s): F-022–F-028 — Model isolation and candidate registry.
Repository fact: The registry contains two baselines and nine learned candidates spanning linear, count, tree, ensemble, GAM, and negative-binomial families, each with fixed parameters.
Missing rationale: History shows registry generalization and Poisson GAM addition, but not the intended diversity principle or basis for exact hyperparameters.
Why it matters: The set cannot be described as exhaustive, optimal, or empirically tuned.
Decision needed: What motivated the family diversity, and how were each model's fixed hyperparameters chosen?

## HR-04 — Why MAE first and this tie-break order?

Feature(s): F-032–F-034 — Ranking and technical winner.
Repository fact: Eligible candidates rank by MAE, then the governed deterministic sequence including RMSE, WAPE, median/max error, complexity rank, and stable identity.
Missing rationale: The repository does not explain why MAE was preferred or why the later metrics and complexity ranks use this order.
Why it matters: Determinism is verified; the metric preference remains unexplained.
Decision needed: Was the sequence chosen only for engineering reproducibility, or did MAE and each tie-break have a scientific or operational basis?

## HR-05 — Why 90% intervals and nine residuals?

Feature(s): F-055–F-057 — Prediction interval engine.
Repository fact: Policy uses a 0.90 nominal level, finite-sample absolute-residual order statistic, and minimum nine candidate-specific OOF residuals before point-only fallback.
Missing rationale: No artifact establishes why 90% or nine observations were judged suitable.
Why it matters: The mechanism cannot be presented as externally calibrated or empirically optimal.
Decision needed: What basis selected the 90% level and minimum calibration count of nine?

## HR-06 — Why these monitoring and confidence thresholds?

Feature(s): F-059–F-063 — Drift, performance, review, and evidence confidence.
Repository fact: Policy fixes PSI thresholds, performance-ratio thresholds, minimum windows/outcomes, confidence weights, renormalization, and band cutoffs.
Missing rationale: Git does not establish an empirical, institutional, or literature basis for the exact values.
Why it matters: They must remain governed project thresholds, not universal scientific cutoffs.
Decision needed: How were the monitoring thresholds, confidence weights, and band boundaries selected and validated?

## HR-07 — Why `resourcePerCase = 0.050000`?

Feature(s): F-067, F-072, F-073 — Formula activation and preparedness calculation.
Repository fact: The activation policy binds `0.050000`; formula limitations say it is a product-planning parameter, not an admission or hospitalization rate.
Missing rationale: The repository does not record the value's source or decision authority.
Why it matters: The coefficient directly changes hospital resource-gap outputs.
Decision needed: Is `0.050000` a demonstration assumption, operational planning assumption, external reference, management decision, or another type of input—and what evidence supports it?

## HR-08 — Why the 13-hospital cohort?

Feature(s): F-068–F-070 — Hospital inventory and activation.
Repository fact: The active inventory includes 13 participating hospitals; four have `selectedBedCapacity: null` and therefore field-level unavailable preparedness.
Missing rationale: History does not establish the full selection basis or why those four remain participating without verified capacity.
Why it matters: Cohort and missing-capacity decisions affect public preparedness coverage.
Decision needed: Why were these 13 hospitals included, and why are the four capacity-unknown hospitals retained as participants?

## HR-09 — Why the single-host web/Python/file topology?

Feature(s): F-001–F-007, F-088–F-090 — Runtime and deployment architecture.
Repository fact: PM2 runs one loopback-bound Next.js process and one explicit-Python worker over a local file queue, runtime root, and private upload root.
Missing rationale: The repository records the resulting topology, not the original practical constraints or selection reasoning.
Why it matters: The write-up cannot claim this topology was preferred for scale, cost, deployment access, or schedule.
Decision needed: What practical reasoning led to Next.js plus a Python worker and file-backed single-host storage?

# Evidence conflicts

## EC-01 — `operationalDhakaValidation` is false and true

Conflict status: RESOLVED — Community operational preparedness now reports `operationalDhakaValidation: false`; focused tests distinguish preparedness availability from real Dhaka validation.

Source A: `analytics/runtime_hospital_preparedness.py:86` writes `false`; `lib/community/public-read-model.ts:232` returns `false` for forecast/qualification projection.
Source B: `lib/community/public-read-model.ts:258` returns `true` for the operational preparedness dashboard.
Current code behavior: The same field changes meaning by projection path: qualification/forecast is false; current operational preparedness is true.
Impact: Consumers cannot infer whether the field describes geography, evidence class, or operational activation.
Resolution required: TERMINOLOGY CLARIFICATION
Question: What single definition should `operationalDhakaValidation` have, and should its values or name change to match that definition?
Resolution status: APPROVED BY MEHERAB
Approved resolution: The field means completed real Dhaka operational validation and must remain false until that occurs. Executable preparedness is separate; the true projection requires a later code/semantic correction or a separate field such as `operationalPreparednessAvailable`.
Classification: CODE/SEMANTIC CORRECTION REQUIRED

## EC-02 — Ethics statement says inputs are not persisted

Conflict status: RESOLVED — the current ethics statement now documents persisted runtime datasets, private vector images, protected GPS, public-read exclusion, and unsupported privacy claims.

Source A: `docs/ETHICS_STATEMENT.md:81-82` says no infrastructure persists user input and the application is static/read-only.
Source B: `app/api/runtime/validate/route.ts` persists uploaded datasets; `lib/community/vector-storage.ts` persists images, GPS metadata, dispositions, and tombstones.
Current code behavior: Authenticated runtime uploads and scoped vector submissions are stored in configured local roots.
Impact: The ethics statement materially understates current data handling and privacy boundaries.
Resolution required: DOCUMENTATION FIX
Question: Should the ethics statement be rewritten for current persisted dataset/vector evidence while retaining the no-patient-data limitation where accurate?
Resolution status: APPROVED BY MEHERAB
Approved resolution: Rewrite it to acknowledge persisted governed uploads, private vector evidence, and protected GPS. Retain only accurate privacy and no-patient-data claims.
Classification: DOCUMENTATION UPDATE REQUIRED

## EC-03 — Assumptions document predates authenticated runtime behavior

Conflict status: RESOLVED — the active limitations document now describes authenticated current assignment, intervals, preparedness, deployment, compatibility routes, and vector/GPS limits.

Source A: `docs/ASSUMPTIONS_AND_LIMITATIONS.md:108-137` describes validation-only upload, point-only approved Random Forest behavior, and older trusted/internal runtime assumptions.
Source B: `lib/auth/*`, current runtime routes, active assignment policy, prediction intervals, and operational preparedness implement authenticated governed workflows.
Current code behavior: Super User/service authentication gates mutations; current assignment controls Quick Forecast; intervals and preparedness may publish.
Impact: Current authority, security, uncertainty, and preparedness are mischaracterized.
Resolution required: DOCUMENTATION FIX
Question: Should this document be replaced with a current limitations record or retained explicitly as historical Phase 1 material?
Resolution status: APPROVED BY MEHERAB
Approved resolution: The active document must describe current limitations. Git history, not active current-tense text, preserves superseded behavior.
Classification: DOCUMENTATION UPDATE REQUIRED

## EC-04 — Methodology summary describes superseded model/validation architecture

Conflict status: RESOLVED — the active summary now documents 11 candidates and the current validation-to-operational-forecast authority chain; Git retains historical versions.

Source A: `docs/METHODOLOGY_SUMMARY.md:9,190,295-308` describes seven candidates, Random Forest adoption, validation-only browser upload, and future queued recalculation.
Source B: `config/candidate_models.json`, active assessment/lifecycle policies, and runtime routes implement 11 candidates, explicit assignment, and queued current workflows.
Current code behavior: Assessment, decision, qualification, assignment, and operational forecast are separate current states.
Impact: The summary gives the wrong candidate set and authority chain.
Resolution required: DOCUMENTATION FIX
Question: Should the methodology summary be rewritten for the current architecture or versioned and labeled as superseded?
Resolution status: APPROVED BY MEHERAB
Approved resolution: Rewrite it for 11 candidates and the current assessment → decision → qualification → assignment → operational forecast chain. Git preserves superseded methodology.
Classification: DOCUMENTATION UPDATE REQUIRED

## EC-05 — Analytics README describes obsolete Quick Forecast behavior

Conflict status: RESOLVED — current runtime text now documents assigned-model refit, candidate-specific intervals, point-only fallback, and separate operational preparedness.

Source A: `analytics/README.md:90-94` describes point-only/null-bound Quick Forecast, no temporal calibration, and unavailable preparedness.
Source B: `analytics/runtime_quick_forecast.py`, `prediction_interval.py`, and `runtime_operational_preparedness.py` implement candidate-specific intervals and current preparedness.
Current code behavior: Quick Forecast may publish an interval or point-only reason; operational preparedness is separately generated from current authority.
Impact: Runtime behavior and output availability are understated.
Resolution required: DOCUMENTATION FIX
Question: Should obsolete phase sections be removed, rewritten, or retained under explicit version headings?
Resolution status: APPROVED BY MEHERAB
Approved resolution: Update current-tense Quick Forecast text for current assignment, candidate-specific intervals, point-only fallback, and operational preparedness. Remove or explicitly version obsolete claims.
Classification: DOCUMENTATION UPDATE REQUIRED

## EC-06 — Formula `approved` has ambiguous authority

Conflict status: RESOLVED — current explanatory prose defines repository-local `approved` as internally activated/governed active and preserves governed identifiers/hashes.

Source A: `config/inventory_gap_formulas.json:23,45` and `formula_activation_policy.json:18` use `status: "approved"` and an approval reference.
Source B: Formula limitations, `operational_preparedness_policy.json`, and `README.md` deny hospital, institutional, clinical, or emergency-response approval.
Current code behavior: `approved` permits repository product activation when all hashes and authority gates match.
Impact: Readers may mistake technical activation for external approval.
Resolution required: TERMINOLOGY CLARIFICATION
Question: Does `approved` mean only project-owner product activation, and what term should distinguish it from institutional approval?
Resolution status: APPROVED BY MEHERAB
Approved resolution: `approved` means internal project activation only. Prefer `activated` or `governed_active`; represent external hospital, institutional, regulatory, or clinical approval separately.
Classification: TERMINOLOGY UPDATE REQUIRED

## EC-07 — Unversioned and v1 Community routes coexist

Conflict status: PARTIALLY RESOLVED — unversioned routes are documented as deprecated temporary compatibility interfaces; dependency verification, client migration, and later retirement remain pending.

Source A: `app/api/community/forecast/current`, `dashboard`, and `hospitals` expose unversioned routes.
Source B: `app/api/community/v1/current` exposes the scoped versioned read contract.
Current code behavior: Both route families remain active and return related but different projections/authentication behavior.
Impact: Client migration, compatibility guarantees, and retirement timing are undefined.
Resolution required: DEPRECATION DECISION
Question: Are the unversioned routes supported interfaces, temporary compatibility routes, or candidates for deprecation—and on what timeline?
Resolution status: APPROVED BY MEHERAB
Approved resolution: Treat them as temporary compatibility interfaces. Mark deprecated, verify client dependencies, migrate clients to `/api/community/v1/...`, then retire after migration.
Classification: DEPRECATION DECISION APPROVED

## EC-08 — “Immutable” exceeds physical enforcement

Conflict status: RESOLVED — current documents distinguish logical/content integrity, commit-once publication, read-only permissions, assignment differences, and governed vector deletion/tombstones.

Source A: `README.md:3,37,53,192,237` and `docs/ASSUMPTIONS_AND_LIMITATIONS.md:127,190` broadly call runtime/intake evidence immutable.
Source B: `runtime_commit.py` and `runtime_assessment_commit.py` chmod bundles read-only; `runtime_model_lifecycle_commit.py` publishes assignments without the same chmod step; vector records can be permanently deleted with a tombstone.
Current code behavior: Hashes, schemas, exclusive writes, locks, and pointers protect logical integrity; filesystem permissions differ and governed vector deletion is supported.
Impact: “Immutable” can be misread as uniform physical WORM storage or deletion prevention.
Resolution required: TERMINOLOGY CLARIFICATION
Question: Should documentation reserve “immutable” for content-bound committed evidence and explicitly describe permission/deletion exceptions?
Resolution status: APPROVED BY MEHERAB
Approved resolution: Reserve “immutable” for logical/content-bound committed evidence. Distinguish hashes, commit-once publication, pointer verification, filesystem permissions, assignment differences, and governed vector deletion/tombstones; do not imply WORM storage.
Classification: TERMINOLOGY CLARIFICATION APPROVED

# Project-owner responses

HR-01:
Status: APPROVED BY MEHERAB
Approved rationale: Two weeks is an operational preparedness horizon: enough lead time for hospital/resource planning while remaining close to current dengue conditions. It is not a clinical-prediction or externally validated horizon.
Remaining rationale status: UNRESOLVED — the exact initial-window, embargo, and 52–68 fold-limit choices were not addressed.

HR-02:
Status: APPROVED BY MEHERAB
Approved rationale: The 18 features cover recent dengue burden, lagged climate, short-term trend/rolling behavior, and seasonal/calendar effects available before prediction. The compact set limits leakage and unnecessary dimensionality; it is not exhaustive or scientifically optimal.

HR-03:
Status: APPROVED BY MEHERAB
Approved rationale: Baselines, linear, count, tree/ensemble, and smooth nonlinear families compare different assumptions. Fixed configurations preserve deterministic assessment and prevent ungoverned tuning; exact settings remain governed configurations without a stronger empirical claim.
Remaining rationale status: UNRESOLVED — the exact per-model hyperparameter values have no recorded selection basis.

HR-04:
Status: APPROVED BY MEHERAB
Approved rationale: MAE is interpretable in case counts and less dominated by unusually large weekly errors than squared-error metrics. Secondary metrics discriminate further; complexity rank and stable identity make ties deterministic.

HR-05:
Status: APPROVED BY MEHERAB
Approved rationale: The 90% interval is a practical planning range; nine residuals are a minimum engineering sufficiency threshold. Neither is externally validated, and both require reconsideration with mature real outcomes.

HR-06:
Status: APPROVED BY MEHERAB
Approved rationale: Monitoring thresholds, confidence weights, and bands are provisional project controls for stable, watch, and material-change conditions. They never alter authority automatically and require recalibration with prospective evidence.

HR-07:
Status: APPROVED BY MEHERAB
Approved rationale: `resourcePerCase = 0.050000` is a demonstration/operational-planning coefficient used to exercise governed preparedness. It is not an admission rate, hospitalization probability, clinical standard, or hospital-approved requirement; deployments need authorized local evidence.

HR-08:
Status: APPROVED BY MEHERAB
Approved rationale: The 13 hospitals define the current Dhaka cohort. Capacity-unknown hospitals remain so missing evidence is explicit; affected preparedness fields stay unavailable. The cohort is not claimed statistically representative.

HR-09:
Status: APPROVED BY MEHERAB
Approved rationale: Next.js owns web/API concerns and Python owns statistical computation. File-backed orchestration is sufficient for the current single-host VPS, keeps evidence inspectable, and avoids a database/broker before scale requires one; it is not horizontally scalable.

EC-01: APPROVED BY MEHERAB — RESOLVED.
EC-02: APPROVED BY MEHERAB — RESOLVED.
EC-03: APPROVED BY MEHERAB — RESOLVED.
EC-04: APPROVED BY MEHERAB — RESOLVED.
EC-05: APPROVED BY MEHERAB — RESOLVED.
EC-06: APPROVED BY MEHERAB — RESOLVED.
EC-07: APPROVED BY MEHERAB — PARTIALLY RESOLVED; migration/retirement pending.
EC-08: APPROVED BY MEHERAB — RESOLVED.
