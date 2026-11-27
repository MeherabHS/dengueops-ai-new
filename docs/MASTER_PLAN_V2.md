# DengueOps AI — Master Plan v2 (Governed AutoML on Real Surveillance)

- Created: 2026-11-27
- Base: assessment policy `p2-v4` (real retrospective DGHS, Dhaka Division, assessment only)
- Status: approved direction; phases land one at a time as tested commits

## 1. Core goal and novelty (what must never drift)

DengueOps AI is a **governed** dengue forecasting platform. Many systems forecast dengue; the
contribution here is that every model choice, forecast and decision is:

1. **Evidence-bound** — committed once, content-hashed, and re-verified before use.
2. **Fail-closed** — missing, stale or tampered evidence stops the system; nothing silently falls back.
3. **Human-authorized** — the system proposes; a person approves; nothing is adopted automatically.
4. **Leakage-safe** — models are compared on one precommitted rolling-origin plan, never on future data.
5. **Policy-as-data** — rules are versioned, hashed configuration, transferable to other deployments.

Every new capability (AutoML, real-data decisions, vector classification) is admitted only as a new
producer of evidence inside this chain. A feature that needs a shortcut around the chain is out of scope.

## 2. Approved guardrails (owner approval 2026-11-27)

1. Nothing gets adopted automatically. AutoML proposes, a person approves.
2. Every tuning attempt, classification and decision is saved once and fingerprinted.
3. The synthetic workflow stays byte-identical. Real-data features get new policy versions, never edits to existing ones.
4. No feature uses data it doesn't have. The vector AI waits for real labelled images.

Each guardrail is to be enforced by an executable invariant test (Phase 0.5), not only by convention.

## 3. Phases

Each phase is one or a few focused commits with an explicit acceptance gate. A phase starts only
after the previous gate is green.

### Phase 0 — Stabilization checkpoint
- Commit the p2-v4 assessment work, label-eligibility fix and OOF residual fix.
- README reflects the real-data assessment scope; tests honour `DENGUEOPS_PYTHON_EXECUTABLE`;
  `tmp/` and `runtime/` excluded from git, TypeScript and ESLint; `npm run typecheck` added.
- Gate: full Python + both Node partitions + typecheck + lint + build. Known environment-dependent
  golden digest (§5 W4) is reported, not silently updated.

### Phase S — Scientific grounding (owner rule 2026-11-27, applies to every phase)

Owner rule: every method must be an established, scientifically validated approach (simple or current
state of the art) that is sufficient for the task. Nothing is invented without validation and allowance.

Audit of `config/formulas.json` (2026-11-27):
- Validated or standard (keep): two-week target, cyclic week encoding, naive and moving-average
  baselines, MAE/RMSE/MAPE.
- Standard in the dengue literature but with **no evidence recorded** (`evidence_status: missing`):
  case lags, climate lags, rolling means, growth ratios, seasonal flags. Action: attach peer-reviewed
  citations for lag structure and climate covariates; until then they stay labelled provisional.
- Provisional model configuration (`MODEL.GBR.CONFIG`): replaced by declared defaults (Phase 2.5) and
  governed tuning (Phase 3).
- **Not scientifically validated** (`missing`/`arithmetic_only`, institutional approval required and
  not granted): growth factor/category, Experimental Growth Score, exposure composition and anomaly,
  zone/facility allocation, admission fraction, bed demand/deficit, stock demand, supply-depletion
  horizon, inventory thresholds, planning-priority score/tiers, directive triggers. Action: keep them
  out of any scientific claim and the paper; either ground each in published or official parameters
  (e.g. hospitalization ratios from official surveillance) or keep them visibly labelled as illustrative
  planning arithmetic. No new formula of this kind is added without a cited basis.

Grounding scan for the planning formulas (2026-11-27; web summaries, verify full text before citing):

| Registry formula | Published basis found | Action |
|---|---|---|
| Growth factor / category / Experimental Growth Score / directive triggers | Yes: WHO/EWARS endemic channel; CDC–Puerto Rico weekly negative-binomial alert thresholds; Colombia endemic-channel parametrization (JMIR PH&S); 4w/12w acceleration ratio (medRxiv 2026 preprint, not peer reviewed) | Replace with validated alert thresholds computed on real surveillance history; the preprint ratio only as a labelled comparator |
| Admission fraction | Partly: DGHS dengue counts are hospitalized cases, so DGHS-based forecasts already forecast admissions | Treat forecast as admissions for DGHS data; drop the invented fraction; record the definition in the dataset contract |
| Bed demand / deficit | Partly: occupancy = admissions × length of stay (Little's law, standard queueing); Dhaka 2023 hospital studies report mean stay ≈ 4–5 days | Bed-days from forecast admissions × cited LOS distribution, with forecast intervals propagated; deficit stays arithmetic against declared capacity |
| Zone / facility allocation, planning-priority score / tiers | No validated allocation index found; closest: Philippines transferable dengue risk index (PLOS NTD, WADI-based, validated against incidence) | Not used in scientific claims; candidate MSc/PhD research question |
| Stock demand / thresholds / supply-depletion horizon | Weak: Brazil/India cost and transfusion studies; WHO transfusion criteria; no per-admission IV-fluid consumption data found | Keep illustrative only; requires local hospital consumption data |

**How the planning formulas get validated (owner request 2026-11-27).** Each formula is validated
retrospectively on real data with a published method before it may appear in a scientific claim:

- **Alert thresholds** (replacing growth score/categories/triggers): sensitivity, specificity and
  timeliness against outbreak periods in the DGHS history, plus **cost-loss relative economic value**
  versus never-act/always-act baselines (PLOS Medicine, Vietnam dengue superensembles).
- **Bed-days**: forecast admissions × cited length-of-stay distribution, compared against observed
  hospital occupancy (DGHS daily bulletins report currently hospitalized patients; availability to be
  confirmed), with forecast intervals propagated. CHIME is the cautionary precedent: unvalidated
  capacity calculators produced 78–87% peak errors.
- **Allocation, priority, stock**: no validated method exists; they stay illustrative until local data
  and a published validation design exist (MSc/PhD research questions).

**Forecast scoring additions (FluSight standard):** score interval forecasts with the Weighted
Interval Score (WIS), relative WIS against the best baseline, and 50%/95% interval coverage, alongside
MAE/RMSE. Added to Phase 2.5 (E6).

**Reporting delays:** DGHS figures are revised after first release (W9). InfoDengue's negative-binomial
nowcasting of reporting delays is the validated approach; candidate for Phase 4.

Every method added in Phases 2.5–5 records its published basis in the registry (`evidence_status`
plus citation) before it can be selected.

### Phase 0.5 — Guardrail invariant tests
- One test per guardrail, executing real code paths:
  - no module other than the lifecycle commit writes the model-assignment pointer;
  - every committed evidence directory has a commit record whose hashes recompute;
  - synthetic policy files and synthetic golden outputs are byte-identical to a frozen manifest;
  - vector classification endpoints are absent/refuse until a labelled dataset snapshot is committed.
- Gate: invariants pass on current code and fail on a deliberately broken fixture.

### Phase 1 — Real-data decisions (decision policy `p2-v4`)
- New `decision_policy_p2-v4.json`; the existing `p2-v3` decision policy is untouched.
- A p2-v4 decision may approve the technical winner or an eligible non-winner under the existing
  acknowledgement rules. It creates **no forecast authorization** (`forecastAuthorized: false`).
- Scope record quoting the owner authorization; schema enums; loader; decision store; assessment
  detail route; approval panel.
- Gate: decide on a real p2-v4 assessment; approved-forecast, quick-forecast and monitoring still refuse it.

### Phase 2 — Policy manifest (remove hardcoding)
- Today: ~354 hardcoded `"p2-vN"` literals and pinned hash constants across Python and TypeScript;
  a new policy version touches ~36 files.
- Target: one `config/policy_manifest.json` listing every governed document by family and version,
  with its file, canonical SHA-256, schema, and allowed upstream/downstream bindings. Python and
  TypeScript read the manifest through one small resolver each, with a shared parity fixture.
- Hashes are **not** removed; they move from code into the manifest, which is itself hashed.
- Migrate one subsystem per commit: assessment → decision → approved forecast → quick forecast →
  lifecycle → monitoring/degradation → preparedness.
- Gate per subsystem: behaviour and committed outputs byte-identical; the version-literal count for
  that subsystem drops to the manifest resolver only.

### Phase 2.5 — Forecasting engine: dataset-agnostic model registry (owner-approved 2026-11-27)

The goal is an **engine**, not a Dhaka model: any relevant surveillance dataset that satisfies a
declared contract can be assessed, and no modelling choice is tuned to one dataset.

Diagnosis on the real p2-v4 replay (242 weeks, 68 folds): gradient boosting MAE 381, random forest 394,
Poisson 398 (best RMSE 601, R² 0.81); negative binomial failed 24/68 folds yet beat the winner in 25 of
44 completed folds; Ridge/Elastic Net clipped 10/13 negative predictions; settings frozen on synthetic data.

**E1 — Dataset contract (what makes it an engine).** A versioned, hashed dataset contract declares
target column, time column, frequency (weekly/monthly), forecast horizon in periods, geography level/ID,
covariates and their allowed lags, and the seasonal period (52 weekly / 12 monthly). Feature lags,
rolling windows, seasonal terms, baselines and fold sizes are derived from the contract, not hardcoded
to "weekly, 2 weeks ahead, Dhaka". The current Dhaka layout becomes the first contract instance.

**E2 — Count-appropriate losses.** Learned models declare their target treatment in the registry:
native count likelihood (Poisson, negative binomial, Poisson GAM, HistGB `loss="poisson"`), or
`log1p` target with back-transform for squared-error learners (Ridge, Elastic Net, RF, ET, GB).
No learner predicts negative counts by construction; clipping becomes a reported anomaly, not routine.

**E3 — Negative binomial convergence.** Standardize features inside the per-fold pipeline (fitted on
training rows only), warm-start from the Poisson fit, bounded dispersion, and a declared optimizer
fallback sequence. Convergence failure remains disqualifying and is recorded; no silent substitution.

**E4 — Baselines.** Add `previous_period_naive` (last observed value; the hardest short-horizon
baseline) alongside the 4-period moving average and seasonal naive, with windows derived from the
contract frequency. A learned model is reported as useful only where it beats every baseline.

**E5 — Classical time-series reference.** Add SARIMAX (statsmodels) with seasonal period from the
contract and declared exogenous covariates; fitted per fold on training rows only, with recorded
order and convergence status. Order selection, if any, happens inside the training window.

**E6 — Ranking significance.** The comparison reports Diebold–Mariano tests (horizon-adjusted, with
small-sample correction) between the technical winner and every other eligible candidate and
baseline, plus fold win/tie/loss counts. Because DM is pairwise and the registry compares many
models, p-values are Holm-adjusted across the comparison family, and the set of models not
significantly worse than the winner is reported (a model-confidence-set style summary). When the
winner is not significantly better than the runner-up, the recommendation says so explicitly; the
human decision step shows it.

**E7 — Generalization evidence.** Every registry change is validated on at least two real datasets
with different shape: Dhaka Division weekly DGHS (p2-v4) and OpenDengue V1.3 Bangladesh national
monthly (`data/opendengue_bangladesh_raw.csv`, CC-BY 4.0). A change that helps one dataset and
breaks the other is rejected. Results on both are committed evidence.

Governance: these changes form a **new candidate registry version and a new assessment policy
version** used only by real-data assessments; the synthetic `p2-v3` registry, policies and golden
outputs stay byte-identical (guardrail 3). Hyperparameters remain fixed defaults here; tuning is Phase 3.

Gate: both real datasets assess end to end; no negative published predictions without a recorded
anomaly; NB completes all folds or fails with a recorded reason; DM results present in comparison and UI;
synthetic suite unchanged.

### Phase 3 — Governed AutoML
- Hyperparameter search per registered model family, executed **inside** the precommitted fold plan.
- Every configuration tried is committed evidence (parameters, hash, fold metrics, runtime, seed).
- Search budget, search space and seed are policy-declared and hashed before the search starts.
- Selection-bias control: search on inner folds; report the selected configuration on outer folds
  it never saw (nested rolling-origin). Leaderboard shows the inner/outer gap.
- Output is a *proposal* that enters the existing decision workflow; a person approves.
- Operator evidence card per model (owner request 2026-11-27), all on held-out outer folds:
  past behaviour (actual vs forecast with intervals, error in outbreak vs quiet weeks by a declared
  threshold, coverage over time, rank stability); simplicity (declared complexity class and a
  "simplest adequate model" flag among models not significantly worse than the winner: parsimony /
  one-standard-error principle, advisory only); interpretability (permutation importance, Breiman 2001;
  GLM/NB coefficients as rate ratios). Design basis: `docs/AUTOML_RELATED_WORK.md`.
- Gate: reproducible search (same seed → same evidence hashes), no outer-fold leakage, no automatic adoption.

### Phase 4 — Real-data forecasting and monitoring
- Approved forecast, quick forecast and outcome monitoring extended to p2-v4 under new policy versions.
- Real-data drift monitoring (feature and residual drift) on incoming DGHS weeks.
- Requires separate owner authorization, as p2-v4 did.

### Phase 5 — Vector classification (extension)
- Follows `docs/VECTOR_CLASSIFICATION_AND_HEATMAP_PLAN.md`: expert annotation workflow and dataset
  snapshots first; pretrained fine-tuning baseline; outputs are confidence-scored evidence for
  analyst review, never autonomous labels.
- Blocked until a labelled, reviewed image dataset exists (guardrail 4).

### Phase U — UI focus (runs alongside Phases 1–2)
- Cut list driven by a reachability audit (dead components, duplicate legacy views, showcase-only
  pages). One primary workflow: Upload → Assess → Decide → (Forecast) → Monitor, plus Preparedness,
  Community and Vector as clearly separate areas.
- Every page states its data mode (synthetic benchmark vs real retrospective) once, consistently.

Reachability audit (2026-11-27), walking imports from every `app/**` page, layout and route:

**U1 — Delete dead code with no test pins (31 files).** Not reachable from any page/route and not read by any test:
`components/charts/{ActualVsPredictedChart,ForecastTrendChart,ScenarioImpactChart,SeasonalityDriftChart,UncertaintyBandChart,ZonePriorityChart}`;
`components/dashboard/{AssumptionBanner,CsvUploadPanel,DataModeBanner,DataRefreshStatus,EthicsBanner,ForecastSummary,GisHeatmapPreview,ModelEvaluationPanel,OperationalCommandView,PipelineStatusPanel,PublicAdvisoryPreview,ScenarioExplanationCard,ScenarioImpactPanel,ScenarioSelector,SurgeScenarioSelector,UserRoleTabs,ZoneRiskTable}`;
`components/forecast/{WorkflowChoice,ForecastResultSummary}`; `components/overview/{AlertList,FacilityAttentionList,PreparednessCountCard}`;
`components/ui/{DataTable,ErrorState,MetricCard,RiskBadge}`; `lib/runtime/active-model-resolver.ts`; dead exports in `lib/demo-data.ts`.

**U2 — Dead code pinned by source-string tests (7 files).** `DatasetAssessmentOption`, `QuickForecastOption`, `UncertaintySummary`, `UncertaintyLinkageSection`, `ValidationHero`, `TechnicalValidationView`, `lib/surgeScenarios.ts`. The tests check wording in files that users never see, so they prove nothing. Move each asserted wording requirement onto the live component that actually renders that content, then delete the dead file.

**U3 — Separate synthetic history from runtime pages.**
- `/validation`: keep runtime lifecycle, assessment, monitoring, degradation; move the historical `EvidenceTabs` and "Historical Gradient Boosting" block to a clearly labelled `/validation/benchmark` (synthetic) page.
- `/preparedness`: keep the runtime table; move the bundled demo section to the same benchmark area.
- `/dashboard`: remove the unreachable "Bundled benchmark" branch and the synthetic fallback text.
- Navbar/Footer: replace the always-on "Synthetic Capability Demonstration / Benchmark Only" badges with a per-page data-mode label (synthetic benchmark / real retrospective assessment / runtime upload).

**U4 — Fix navigation dead-ends.** Link assessments to `/validation?assessmentId=` from the assessment workflow; the uploaded-assessment view is otherwise reachable only by typing the URL.

**U5 — Trim presentation-only surface.** Landing page `/` and `components/home/*`: either make `/` the product entry (logo currently skips it) or remove it. `/about`: remove stale "Phase 0 — static placeholder data only" and the old roadmap. Remove conference strings from `app/layout.tsx` metadata and the inconsistent "IEEE ICADHI 2025" note in `ValidationLimitations.tsx`. Consolidate the three limitations sections and two `DataEthicsSection` components. Strip internal phase labels ("P1.1", "P1.4", "P1.2B") from user-facing text.

Owner decisions (2026-11-27): rebuild `/` as a short product entry (governed workflow, honest real-data status, no synthetic "live" numbers) and point the logo at it; remove all IEEE ICADHI conference branding (paper venue decided separately); unversioned Community API routes have an external consumer, so keep them, mark them deprecated in the README, and remove them only after that consumer has moved to v1.

**U6 — Placeholders.** Remove the "Vector analysis — Planned" card and the "Datasets — Reserved" section until Phase 5 delivers them.

**U7 — Unused API surface.** Unversioned `api/community/{dashboard,hospitals,forecast/current}` duplicate the token-authenticated v1 API; `hospitals` duplicates `dashboard`. Decide whether to keep or deprecate the unversioned routes before removing them; they are public contracts.

### Phase P — Technical paper
- Written after Phases 1–3 produce real evidence; outline in §6.

## 4. Drift-weakness register

"Drift" here means three things: the product drifting from its core, the codebase drifting into
inconsistency, and the data/model drifting away from reality.

| # | Weakness | Drift it causes | Fix | Phase |
|---|---|---|---|---|
| W1 | Version strings and hashes hardcoded in ~36 files per policy version | Every change is expensive, so shortcuts and partial updates creep in; Python and TypeScript disagree | Policy manifest | 2 |
| W2 | Guardrails enforced only by convention | A convenience change (e.g. AutoML auto-adopt) silently erodes the core novelty | Executable invariant tests | 0.5 |
| W3 | Python environment undeclared (3.13 env gone; pandas 2.2.2 has no 3.13 wheel; only lower bounds on numpy/scipy) | Results differ by machine; golden hashes become unreproducible | Declare one reference interpreter and a fully pinned lock file; CI uses it | 0.5 |
| W4 | Golden prediction digest `b1b4f6…` reproduces only on the lost environment (now `434adb…`; fold plan still matches) | Real regressions hide behind "known failure" | Regenerate the golden once on the declared reference environment, with a recorded justification, never ad hoc | 0.5 |
| W5 | Node tests copy the untracked local `runtime/` directory | Tests pass or fail depending on whose machine runs them | Generate the required runtime state from committed fixtures | 0.5 |
| W6 | Verification logic duplicated in Python and TypeScript | The two implementations diverge (audit D4 history) | Manifest-driven checks plus shared parity fixtures | 2 |
| W7 | UI surface sprawl and mixed synthetic/real views | Product reads as a demo collection, not one governed workflow | Phase U cut list; one data-mode convention | U |
| W8 | Monitoring and drift detection exist only for synthetic scope | Real model performance can decay unnoticed | Real-data outcome and drift monitoring | 4 |
| W9 | Real data is revised retrospective, not reporting vintages; July 2024 gap; single climate point | Backtests look better than live performance would | Dataset snapshots with source/vintage metadata; limitations surfaced in every result | 1, 4 |
| W10 | AutoML repeatedly searching the same folds | Selection bias: optimistic scores, overfitted "winners" | Nested rolling-origin; declared search budget; inner/outer gap reported | 3 |
| W11 | Planning and report documents scattered at the repository root | No single source of truth; stale claims (README synthetic-only) | Move to `docs/`, mark superseded reports, keep this plan current | 0, U |
| W12 | Full Python suite takes ~25–30 minutes | Developers skip it; regressions land | Tiered suites: fast invariant tier per commit, full tier per phase gate | 0.5 |
| W14 | Model choices tuned to one dataset (Dhaka weekly) | The "engine" silently becomes a single-city model that fails on other data | Dataset contract (E1) and two-dataset generalization gate (E7) | 2.5 |
| W15 | Bundled `data/` artifacts record SHA-256 of `data/input_manifest.json` and `data/model_explainability.json` as CRLF bytes (written on Windows) while git stores LF | Provenance claims in bundled synthetic evidence do not match a clean (Linux) checkout; currently unverified by any test | Regenerate bundled evidence on LF in a declared step, or verify with line-ending-normalized hashes as `lib/runtime/assessment-policy.ts` does; decide under guardrail 3 | 0.5 |
| W13 | Operator identity is `trusted_internal_unverified`; no institutional approval | Outputs mistaken for official approval | Keep explicit labels; institutional sign-off is out of software scope and never implied | all |

## 4a. Phase 0.5 status (2026-11-27)

- Done: `tests/test_guardrail_invariants.py` (guardrails 1, 3, 4 plus frozen-document integrity);
  each test verified to fail on a deliberate violation (rogue pointer writer, one-byte policy edit,
  vector classifier without data). Frozen manifest: `tests/governance/frozen_governed_documents.json`
  (38 documents).
- Done (W3): reference environment declared — CPython 3.12.15, `.python-version`,
  `requirements-lock.txt` (43 pinned packages); README updated.
- Done (W4): golden prediction and metrics digests regenerated on the reference environment with the
  previous values recorded in the test; fold plan, technical winner and runner-up unchanged.
- Done (W12): fast guardrail tier documented.
- Open (W5): `tests/current_qualification_fixture.mjs` copies the untracked local `runtime/` directory,
  so community tests fail on a fresh clone. Needs a committed fixture generator.
- Open (machine): the `PYTHON` environment variable points to a deleted Python 3.13 folder; the
  project `.venv` must be created by the owner (sandbox blocks PyPI).

## 4b. Phase 1 status (2026-11-28)

- Decision policy `p2-v4` (`decision_policy_p2-v4.json`, SHA `b4cb9c92…`) with scope record
  `docs/DECISION_P2_V4_SCOPE.md`; additive `p2-v4` branches in the three decision schemas (existing
  branches verified unchanged).
- A p2-v4 decision is a model-selection record: `decisionScope: model_selection_record`,
  `forecastAuthorized: false`, `authorizationId: null`; no authorization is created. Approved
  forecasting refuses it (TS `forecast_authorization_unavailable`, Python unsupported policy identity).
- Fix found on the way: the decision store did not enforce the policy's `allowedDecisions`, so a
  schema-invalid `defer`/`keep_current_model` record could be written under p2-v2/v3. It now refuses
  with `decision_not_allowed_by_policy` before writing, for every policy version.
- UI: candidates expose `selectableForDecision` separately from `deployableForOneRun`; approval panel
  and workflows show honest selection-only wording and stay on the recorded decision.
- Fix found on the way: the Phase 0.5 frozen manifest hashed Windows CRLF working copies; it now uses
  line-ending-normalized hashes and was verified on a pure LF tree.

## 4c. Phase S status (2026-11-28)

- `config/scientific_basis_registry.json` (s-v1) classifies all 37 formulas in `config/formulas.json`
  and the 13 engine methods planned for Phases 2.5–4 as `standard_method`, `peer_reviewed`,
  `preprint_comparator_only` or `no_validated_method`, with sources and verification status.
  `config/formulas.json` is byte-pinned by governed policies and is not edited.
- `tests/test_scientific_basis_registry.py` enforces: every formula is classified; scientific claims are
  allowed only for validated classes; `missing` formulas are never upgraded without a source;
  institutionally gated formulas stay out of claims; web-summary sources are flagged for full-text check.
- Result: 28 of 50 entries may support scientific claims; 22 are excluded (planning arithmetic,
  growth score, priority tiers, synthetic-era model config, drift-onset threshold, preprint-only signals).
- Every source is `web_summary_only` until its full text is read — required before the paper cites it.

## 4d. Phase U status (2026-11-27)

- Done: 40 unreachable UI files removed (`d1c625a`); `/` rebuilt as product entry, `/benchmark` holds all
  synthetic evidence, `DataModeLabel` on each page, IEEE ICADHI branding and "Phase 0" text removed
  (`264d76a`). Unversioned community API kept and marked deprecated (U7, no change needed).
- Owner note: a heavy UI/application redesign is planned later; until then UI changes stay minimal.

## 4e. Phase 2 status (2026-11-27)

- `config/policy_manifest.json` holds every governed policy identity for the assessment, decision,
  quick-forecast, lifecycle, outcome-monitoring and degradation families (file, canonical SHA-256,
  LF-normalized document SHA-256, bindings, traits) plus the candidate registries (raw-byte SHA-256).
- The manifest's own SHA-256 is pinned once per language (`analytics/policy_manifest.py`,
  `lib/runtime/policy-manifest.ts`); `tests/test_policy_manifest.py` checks pin parity, every entry against
  its document, registries, bindings, fail-closed resolution and tamper refusal.
- Migrated: assessment (`0631bf0`), decision routing (`7525ae4`), approved-forecast identity
  (`2ee41e4`), outcome/lifecycle/degradation/registry hashes in both languages (`b7d0fd3`).
- Result: no policy-version hash is pinned in code any more. Still pinned on purpose, as data-contract
  hashes outside the policy families: feature order, random-forest parameters, deployment profile,
  b9.d monitoring policy, quick-forecast raw bytes (14 occurrences).
- Version literals remain where they are types (TypeScript unions) or frozen legacy validators; adding a
  new version now needs a manifest entry, two pin updates and, only if its rules differ, a validator.

## 5. Known open items at the time of writing

- Golden digest mismatch in `test_runtime_assessment_commit.py` (W4).
- `tests/community_read_model.test.mjs` previously hardcoded `py -3.13`; now honours
  `DENGUEOPS_PYTHON_EXECUTABLE`.
- `README.md` lost the Experimental Growth Score disclosure in the rewrite; restored.

## 6. Technical paper outline (Phase P)

Working title: *Governed AutoML for Public-Health Forecasting: Evidence-Bound, Human-Authorized
Model Selection for Dengue in Dhaka*.

1. Introduction — why forecasting accuracy alone is insufficient for public-health adoption.
2. Related work — dengue forecasting, AutoML, ML governance/model cards, reproducibility.
3. System design — evidence chain, fail-closed verification, policy-as-data manifest, human authorization.
4. Governed AutoML — leakage-safe nested rolling-origin search, committed search evidence, selection-bias control.
5. Case study — real retrospective DGHS surveillance, Dhaka Division 2022–2026; data limitations.
6. Results — candidate comparison, inner/outer gap, calibration and interval coverage, governance overhead.
7. Threats to validity — retrospective revisions, reporting gaps, single climate point, no prospective evaluation.
8. Extensions — vector-surveillance classification as an evidence producer; transfer to other deployments.
9. Conclusion.

The paper reports only evidence the system has committed; no result is stated that the repository cannot reproduce.
