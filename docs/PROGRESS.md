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
| 2.5 | 🔄 **Current.** Engine: dataset contract E1–E7 (count losses, NB fix, previous-period naive, SARIMAX, DM/HLN + Holm, WIS/coverage; Dhaka DGHS + OpenDengue monthly) | ⏳ Next |
| 3 | Governed AutoML (nested rolling-origin, committed search evidence, human approval) | ⏳ |
| 4 | Real-data forecasting and monitoring, then **screenshots and final report to the owner** | ⏳ |
| 5 | Technical paper and wrap-up, then the paper workflow (see memory: paper writing only after Phase 5) | ⏳ |
| Later | Heavy UI and application redesign (owner-planned; keep UI changes minimal until then) | ⏳ |

## Phase 2 detail

Committed:
- `0631bf0`: manifest plus resolvers (`analytics/policy_manifest.py`, `lib/runtime/policy-manifest.ts`). The assessment subsystem migrated, with version traits replacing if/else branches.
- `7525ae4`: the decision subsystem migrated (TS). It routes by manifest binding; 8 pinned hashes removed.
- `2ee41e4`: approved forecast migrated (Python). `resolve_forecast_authorizing_decision()` replaces two duplicated identity tables; p2-v4 is still refused.

- `b7d0fd3`: quick-forecast, lifecycle, outcome and degradation families plus candidate registries added; hashes replaced in 11 Python and 7 TS modules.

Phase 2 is complete; see MASTER_PLAN_V2 §4e. 14 data-contract hashes stay pinned on purpose. Known flaky test: `test_product_v2_quick_forecast::test_p2_commit_rejects_...` can fail under 6 workers (approved-forecast job timing) but passes in isolation.

## Known open items

- **W5**: community tests depend on the untracked `runtime/` folder.
- **W15**: provenance hashes in `data/` were computed on CRLF bytes.
- The headless screenshot of `/benchmark` showed empty bar charts, probably an animation timing issue. Recheck in Phase 4.
- The owner should update the GitHub repo description eventually.
- Untracked owner scratch files (AUDIT_REPORT…, fold_predictions_*.csv, project_tree.txt, …) must **not** be committed.

## Reference results (real DGHS replay, p2-v4, 242 weeks, 68 folds)

Gradient boosting MAE 381, random forest 394, Poisson 398 (best RMSE 601, R² 0.81). Negative binomial failed 24 of 68 folds. Ridge and Elastic Net clipped negative predictions. Parameters were frozen on synthetic data, which motivates Phase 2.5 and Phase 3.
