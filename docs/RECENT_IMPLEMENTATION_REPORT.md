# Recent Implementation Report: Governed Quick Forecast P2

**Report date:** 2026-07-22  
**Repository state reviewed:** `recovery/b5-governance-hardening` at `2c19a59`, with uncommitted implementation changes  
**Primary acceptance result:** `18 passed, 8 subtests passed in 1132.93s (0:18:52)`

## Executive summary

The recent implementation closes the governed Quick Forecast Phase 2 artifact and commit path. A Quick Forecast P2 run now resolves its model from the active lifecycle assignment, supports all eight learned candidates, publishes a consistent version 2 contract across its governed artifacts, and revalidates assignment, registry, policy, calibration, and artifact identities immediately before commit.

The implementation deliberately preserves two safety boundaries:

- Quick Forecast consumes the active lifecycle assignment but does not create, modify, publish, or adopt an assignment.
- An interval is published only when exact governed calibration evidence exists. Otherwise, the forecast is explicitly point-only with reason code `model_calibration_unavailable`.

Historical Quick Forecast P1 artifacts remain on schema version `1.0` and are covered by a compatibility test.

## Scope of implementation

The reviewed working-tree change affects 10 tracked files: 462 insertions and 118 deletions.

### Runtime generation

`analytics/runtime_quick_forecast.py` now:

- Carries the active assignment's preprocessing identity into runtime validation and output artifacts.
- Rejects candidate-registry records whose preprocessing identity does not match the assignment.
- Emits schema version `2.0` for P2 calibration, forecast, uncertainty, dashboard, model-card, and run-record artifacts while retaining `1.0` for P1.
- Binds P2 artifacts to assignment ID, assignment commit hash, active model ID and family, parameter hash, preprocessing identity, candidate-registry hash, feature-order hash, and lifecycle-policy identity.
- Records `deploymentModelAdopted: false` for the one-run Quick Forecast workflow.
- Makes uncertainty presentation explicit:
  - Random Forest with exact governed calibration: `governed_available`, `point_and_interval`, 68 residual folds.
  - Other learned candidates without exact model calibration: `unavailable`, `point_only`, zero residuals, no interval bounds, and reason code `model_calibration_unavailable`.

### Commit-time enforcement

`analytics/runtime_commit.py` now:

- Prohibits mixed P1/P2 versions across the run record and the five governed JSON artifacts.
- Re-resolves the active P2 lifecycle assignment immediately before commit.
- Reconciles the assignment against the canonical candidate registry, including model family, parameter hash, preprocessing identity, and feature-order hash.
- Recomputes and validates the canonical Quick Forecast policy identity.
- Requires forecast, calibration, uncertainty, model card, dashboard, and run record to agree on policy and authority provenance.
- Recomputes governed calibration folds, residuals, summaries, quantiles, and uncertainty bounds rather than accepting mutually consistent hashes alone.
- Rejects residual evidence or interval values when calibration is unavailable.
- Rejects lifecycle-policy provenance changes and any claim that a one-run Quick Forecast adopted the deployment model.
- Preserves pointer publication safety: invalid or tampered bundles do not update the deployment's latest Quick Forecast pointer.

### Schema contracts

Six schemas now use explicit P1/P2 alternatives:

- `runtime_dashboard_summary.schema.json`
- `runtime_forecast_calibration.schema.json`
- `runtime_forecast_output.schema.json`
- `runtime_forecast_uncertainty.schema.json`
- `runtime_model_card.schema.json`
- `runtime_run.schema.json`

The P2 branches require the new source-family, assignment, model, preprocessing, registry, feature-order, lifecycle-policy, presentation-mode, calibration-status, uncertainty-reason, and non-adoption fields. Conditional rules couple calibration state to the permitted presentation:

| Calibration state | Presentation | Residuals | Bounds | Reason code |
|---|---|---:|---|---|
| `governed_available` | `point_and_interval` | 68 | Required | `null` |
| `unavailable` | `point_only` | 0 | `null` | `model_calibration_unavailable` |

## Supported learned candidates

The end-to-end test executes real assignment resolution, training, artifact generation, validation, and commit for:

1. Random Forest
2. Ridge Regression
3. Poisson Regression
4. Gradient Boosting
5. Elastic Net
6. Negative Binomial Regression
7. Extra Trees
8. Histogram Gradient Boosting

Each candidate is asserted against its registry-defined model family, parameter hash, preprocessing identity, registry hash, and feature-order hash.

## Verification results

### Product acceptance suite

Command:

```powershell
$env:PYTHONDONTWRITEBYTECODE='1'
$py='C:\Users\CUBE\AppData\Local\Programs\Python\Python313\python.exe'
& $py -m pytest tests/test_product_v2_quick_forecast.py -vv -x
```

Result:

```text
18 passed, 8 subtests passed in 1132.93s (0:18:52)
```

The eight subtests correspond to the eight learned candidates. The suite also covers unassigned and historical-only authority, client-supplied model rejection, baseline/diagnostic model rejection, pointer and assignment tampering, registry/feature/model-family/parameter mismatches, point-only and interval uncertainty behavior, assignment immutability, and historical P1 readability.

Earlier network stream disconnects affected the Codex session display, not the final pytest process result; the suite was resumed and produced the complete passing summary above.

### Focused commit-integrity test

Command targeted:

```text
test_p2_commit_rejects_mixed_contracts_artifact_tampering_fold_tampering_and_authority_change
```

Result:

```text
1 passed in 71.10s (0:01:11)
```

This test confirms rejection of recomputation-invalid residual tampering, mixed contract versions, cross-artifact model-family tampering, and active assignment authority changes. It also confirms that the latest pointer remains unchanged after rejection.

### Additional report-time checks

- `git diff --check`: passed; only line-ending conversion warnings were reported.
- Python compilation of both modified runtime modules: passed.
- JSON parsing of all six modified schemas: passed.

## Compatibility and operational assessment

- **Backward compatibility:** Explicitly preserved for historical P1 Quick Forecast output and schema contracts.
- **Fail-closed behavior:** Strengthened at both generation and commit boundaries.
- **Authority isolation:** Quick Forecast reads the lifecycle assignment but cannot mutate or adopt it.
- **Uncertainty honesty:** Models lacking exact governed calibration cannot inherit Random Forest intervals or emit fallback uncertainty.
- **Publication integrity:** Commit occurs only after schema, identity, provenance, calibration, and hash reconciliation.

## Remaining considerations

- The recorded acceptance run covers the complete 18-test Quick Forecast P2 product file, not the repository's entire test suite.
- The implementation is still uncommitted in the reviewed working tree.
- PowerShell reported LF-to-CRLF conversion warnings for the modified tracked files; no whitespace errors were detected.
- Untracked audit/planning documents and `tmp/` content were outside this implementation report's scope.

## Conclusion

The implementation meets its demonstrated acceptance target: governed Quick Forecast P2 succeeds for all eight learned candidates, publishes uncertainty only when its provenance is exact, rejects mixed or tampered evidence before pointer publication, and keeps the historical P1 workflow readable and unchanged. Based on the supplied product-suite result and the additional static checks, the feature is technically ready for repository-wide regression testing and commit review.
