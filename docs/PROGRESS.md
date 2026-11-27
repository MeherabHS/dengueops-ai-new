# Progress

Last updated: 2026-11-27. Branch: `recovery/b5-governance-hardening` (local only, never pushed).
How to resume: see [CHECKPOINT.md](CHECKPOINT.md).

## Phase status

| Phase | Scope | Status |
|-------|-------|--------|
| 1 | Stabilize; real-data model-selection decisions (decision policy p2-v4, no forecast authorization) | ✅ Done (`1114c14` and earlier) |
| S | Scientific basis registry: 50 formulas and methods checked, 28 allowed for claims | ✅ Done (`30e520a`) |
| U | UI cleanup: 40 dead files removed; new `/` entry page; `/benchmark`; data-mode labels; ICADHI branding removed | ✅ Done (`d1c625a`, `264d76a`) |
| 2 | Policy manifest: move hardcoded policy identities into `config/policy_manifest.json` | ✅ Done (`0631bf0`, `7525ae4`, `2ee41e4`, `b7d0fd3`) |
| 2.5 | Engine E1–E7: dataset contract, count losses, NB fix, baselines, SARIMAX, DM/HLN + Holm, WIS/coverage; evidence on Dhaka DGHS weekly + OpenDengue monthly; governed engine_assessment job, routes, UI | ✅ Done (`5bc665d`, `6c19ec6`) |
| 3 | Governed AutoML: seeded random search in nested rolling-origin evaluation, operator evidence card, proposal only | ✅ Done (`33e516c`, `7989767`) |
| 4 | Human decision authorizes exactly one real-data forecast; empirical intervals; monitoring (outcome, revisions, PSI drift); screenshots + report delivered (https://claude.ai/artifact/5oYhMhNWDQJESUMnGeY4Kx) | ✅ Done (`fc25925`) |
| 5 | Vector classification extension: expert annotation, hashed labelled-dataset snapshots, pretrained fine-tuning baseline; analyst-reviewed suggestions only. Blocked until a reviewed labelled dataset exists (guardrail 4). Datasets: `docs/VECTOR_CLASSIFICATION_AND_HEATMAP_PLAN.md` | ⏳ |
| P | Technical paper: staged workflow with owner approval, only after Phase 5 (memory: paper-writing-workflow) | ⏳ |
| UI | Complete UI redesign. Milestones 1–2 done (`02d2361`, `f27b620`, `55bcf9e`): iOS-style light/dark tokens, no capsules, one engine workflow (/forecast), tabbed assessment evidence with per-run chart captions, Overview led by the latest approved forecast, tabbed content pages, /archive for legacy. Review gallery: https://claude.ai/artifact/VcAZPdabeNhVXe97SrX1f1. Remaining: preparedness/vector page internals, legacy components' wording inside archive, mobile pass | 🔄 In progress |
| Later | DGHS ingestion from the owner's existing Python scraper (Dhaka only, permit, paced); after Phase 5 and the UI redesign. See `docs/DGHS_INGESTION_NOTES.md` | ⏳ |

## Phase 2 detail

Committed:
- `0631bf0`: manifest plus resolvers (`analytics/policy_manifest.py`, `lib/runtime/policy-manifest.ts`). The assessment subsystem migrated, with version traits replacing if/else branches.
- `7525ae4`: the decision subsystem migrated (TS). It routes by manifest binding; 8 pinned hashes removed.
- `2ee41e4`: approved forecast migrated (Python). `resolve_forecast_authorizing_decision()` replaces two duplicated identity tables; p2-v4 is still refused.

- `b7d0fd3`: quick-forecast, lifecycle, outcome and degradation families plus candidate registries added; hashes replaced in 11 Python and 7 TS modules.

Phase 2 is complete; see MASTER_PLAN_V2 §4e. 14 data-contract hashes stay pinned on purpose. Known flaky test: `test_product_v2_quick_forecast::test_p2_commit_rejects_...` can fail under 6 workers (approved-forecast job timing) but passes in isolation.

## Phase 2.5 results (engine e1, fixed defaults)

- Dhaka Division weekly (134 folds, h=2): extra trees log1p MAE 213, gradient boosting 220, random forest 229, SARIMAX 231, Poisson GLM 237; previous-week naive 327. All 13 candidates complete; winner not significantly better than runner-up (Holm).
- OpenDengue Bangladesh monthly (78 folds, h=1): NB2 MAE 3,197, SARIMAX 3,601, Ridge 3,737; previous-month naive 4,974. Not significant vs runner-up.
- Log1p lag features (Fokianos & Tjostheim 2011) were needed: without them log-link models extrapolated exponentially (MAE up to 1e100).
- Leakage: by construction + tests for features, labels, preprocessing, intervals. Residual: data vintage (lag-0 climate, revised counts), selection bias (Phase 3 nested fixes), post-hoc log1p choice (documented).
- Evidence: `evidence/engine/*.json`. Dhaka evidence contains actual weekly counts from owner-supplied data; check redistribution before any push.
- Python test workers: 10 workers were not faster than 6 (21 min); stay at 6.

## Phase 4 results

- Retrospective real-data demo: as-of cut 4 weeks before 2026-W41; tuned gradient boosting forecast 4,822 for 2026-09-21; DGHS observed 4,698 (error 124, inside 90% interval). One week; illustrative, not validation.
- Screenshots: `tmp/screenshots/phase4/` (isolated demo runtime `tmp/demo-runtime`, test session; real runtime untouched). Scripts: `tmp/screenshots/build_demo_runtime.py`, `demo_decide.mjs`, `capture.mjs` (CDP full-page capture with test session cookie).
- Known flake: `test_product_v2_quick_forecast::test_p2_commit_rejects_...` fails with WinError 5 under 6 workers (file lock), passes alone.
- Owner reminder: re-enable NetGuard gatekeeper (`netguard.cmd gate on`).

## Hardcoding audit (2026-11-27): resolved

All five audit items are fixed with new governed versions; v1 documents and the legacy workflow are untouched.
1. Upload checking for the engine is contract-driven (`analytics/runtime_engine_validate.py`, route `/api/runtime/engine-validate`, contract dc-v2: column mapping, place rule, filters, calendar labels 1-53, value ranges, minimum test periods). Assessments only accept uploads validated against the current contract.
2. Ranking metrics, DM test, loss and Holm/Bonferroni come from registry e2; the tuning selection metric from search policy a2 (`analytics/engine/settings.py`).
3. Minimum folds and coverage levels come from the contract (`evaluation`).
4. `config/engine/forecast_decision_policy.schema.json` governs ed1 (unchanged file); every field is enforced in TS and Python.
5. No place or source literal in engine-path code; the default deployment is inferred from the single governed profile.
Proof: `analytics/engine/equivalence.py` (v1 vs v2 identical incl. AutoML on real Dhaka and OpenDengue), `tests/test_engine_declared_settings.py`, `tests/test_engine_no_hardcoding.py` (incl. transfer test), `tests/test_runtime_engine_validate.py`, `tests/runtime_engine_validate_route.test.mjs`.
Significance note for reporting: proposed variant vs the three baselines (own Holm family) p <= 0.023; across all 21 variants only the moving average is significantly worse.

## Preparedness scenario (2026-11-27)

- Owner-approved scope `docs/PREPAREDNESS_SCENARIO_SCOPE.md`; policy `config/engine/preparedness_policy_pp1.json` (schema-governed, manifest-pinned); computation `lib/runtime/preparedness-scenario.ts`; page `/preparedness`.
- Little's law on the latest approved forecast: occupied beds = weekly admissions / 7 x length of stay (3/5/7 days; DMCH mean 4.9 days, PLoS NTD 2022; severe 6.45 days). City share 0.657 (**unverified assumption**: find the DGHS 2023 year-end release, about 109,743 Dhaka-city admissions, to cite it) and government share 0.74 (TBS, 5 Aug 2026).
- Reported dengue beds: Mugda 300, DNCC 500; DGHS designations 2021/2023; other dengue beds synthetic at 10% of official beds, labelled. No directives, rankings or supply figures.
- Data finding: the owner's weekly series is **Dhaka Division including Dhaka city** (matches the Kaggle DGHS division data; 8 divisions sum to national totals). Owner confirmed. The Dhaka South file is legacy and partly approximated.
- Owner CSVs `dengue_cases (1).csv` + `climate_data (1).csv` pass the contract-driven upload check (249 weeks, 134 test weeks).
- Next: local run through the Forecasting page with those CSVs; then new GitHub repo (confirm, secrets scan, DGHS redistribution check), profile, paper.

## Known open items

- **W5**: community tests depend on the untracked `runtime/` folder.
- **W15**: provenance hashes in `data/` were computed on CRLF bytes.
- The headless screenshot of `/benchmark` showed empty bar charts, probably an animation timing issue. Recheck in Phase 4.
- The owner should update the GitHub repo description eventually.
- Untracked owner scratch files (AUDIT_REPORT…, fold_predictions_*.csv, project_tree.txt, …) must **not** be committed.

## Reference results (real DGHS replay, p2-v4, 242 weeks, 68 folds)

Gradient boosting MAE 381, random forest 394, Poisson 398 (best RMSE 601, R² 0.81). Negative binomial failed 24 of 68 folds. Ridge and Elastic Net clipped negative predictions. Parameters were frozen on synthetic data, which motivates Phase 2.5 and Phase 3.
