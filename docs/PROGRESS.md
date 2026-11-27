# Progress

Last updated: 2026-11-27. Branch: `recovery/b5-governance-hardening` (local only, never pushed).
How to resume: see [CHECKPOINT.md](CHECKPOINT.md).

## Phase status

| Phase | Scope | Status |
|-------|-------|--------|
| 1 | Stabilize; real-data model-selection decisions (decision policy p2-v4, no forecast authorization) | ✅ Done (`1114c14` and earlier) |
| S | Scientific basis registry: 50 formulas and methods checked, 28 allowed for claims | ✅ Done (`30e520a`) |
| U | UI cleanup: 40 dead files removed; new `/` entry page; `/benchmark`; data-mode labels; ICADHI branding removed | ✅ Done (`d1c625a`, `264d76a`) |
| 2 | Policy manifest: move hardcoded policy identities into `config/policy_manifest.json` | 🔄 In progress |
| 2.5 | Engine: dataset contract E1–E7 (count losses, NB fix, previous-period naive, SARIMAX, DM/HLN + Holm, WIS/coverage; Dhaka DGHS + OpenDengue monthly) | ⏳ Next |
| 3 | Governed AutoML (nested rolling-origin, committed search evidence, human approval) | ⏳ |
| 4 | Real-data forecasting and monitoring, then **screenshots and final report to the owner** | ⏳ |
| 5 | Technical paper and wrap-up, then the paper workflow (see memory: paper writing only after Phase 5) | ⏳ |
| Later | Heavy UI and application redesign (owner-planned; keep UI changes minimal until then) | ⏳ |

## Phase 2 detail

Committed:
- `0631bf0`: manifest plus resolvers (`analytics/policy_manifest.py`, `lib/runtime/policy-manifest.ts`). The assessment subsystem migrated, with version traits replacing if/else branches.
- `7525ae4`: the decision subsystem migrated (TS). It routes by manifest binding; 8 pinned hashes removed.
- `2ee41e4`: approved forecast migrated (Python). `resolve_forecast_authorizing_decision()` replaces two duplicated identity tables; p2-v4 is still refused.

**Uncommitted (in the working tree, under verification):**
- Manifest gains families `quick_forecast_policy`, `model_lifecycle_policy`, `forecast_outcome_policy` and `model_degradation_evidence_policy`, plus `candidate_registries` (raw-byte SHA). The pin was updated in both languages.
- Python: pinned policy and registry hashes replaced by `policy_sha256()`, `policy_identity()` and `candidate_registry_sha256()` in model_factory, model_degradation_metrics, runtime_active_model, runtime_forecast_outcome_{commit,policy,source}, runtime_model_degradation_{policy,source}, runtime_model_lifecycle_{policy,source}.
- TS: the synchronous `manifestPolicySha256()` and `manifestRegistrySha256()` (repo root = `process.cwd()`) replace constants in outcome-policy, outcome-store, model-degradation-{policy,store}, model-lifecycle-{policy,store} and active-model. tsc is clean, and no client component imports these modules.
- The full Python suite was running with **2 failures (not yet inspected)**. Next: inspect, fix, run the Node partitions, commit.

Remaining for Phase 2 after that:
- Leftover version literals in the quick-forecast and active-model code paths.
- Legacy routing literals stay for frozen versions: TS type unions can't come from a runtime manifest.
- Hashes not covered by the manifest (feature order, profile, RF parameters, b9.* policies) stay pinned for now. Decide whether to add them as families.
- Update the Phase 2 status in `docs/MASTER_PLAN_V2.md`, run the full gate, then start Phase 2.5.

## Known open items

- **W5**: community tests depend on the untracked `runtime/` folder.
- **W15**: provenance hashes in `data/` were computed on CRLF bytes.
- The headless screenshot of `/benchmark` showed empty bar charts, probably an animation timing issue. Recheck in Phase 4.
- The owner should update the GitHub repo description eventually.
- Untracked owner scratch files (AUDIT_REPORT…, fold_predictions_*.csv, project_tree.txt, …) must **not** be committed.

## Reference results (real DGHS replay, p2-v4, 242 weeks, 68 folds)

Gradient boosting MAE 381, random forest 394, Poisson 398 (best RMSE 601, R² 0.81). Negative binomial failed 24 of 68 folds. Ridge and Elastic Net clipped negative predictions. Parameters were frozen on synthetic data, which motivates Phase 2.5 and Phase 3.
