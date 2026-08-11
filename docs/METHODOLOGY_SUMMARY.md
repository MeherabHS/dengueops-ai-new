# DengueOps AI — Current Methodology Summary

Historical methodology versions are preserved in Git. This document describes the current web/backend workflow.

## Authority sequence

```text
Dataset
→ Validation
→ Candidate assessment
→ Deterministic ranking
→ Technical winner
→ Human decision
→ Qualification
→ Assignment
→ Operational forecast
```

Each transition creates separate evidence. Assessment and technical winner evidence do not authorize assignment or operational forecasting.

## Dataset validation

Runtime intake accepts bounded dengue and climate CSV uploads. Validation checks exact columns, values, chronology, geography, period continuity, cross-source alignment, and canonical source handling before model execution.

Accepted originals and deterministic canonical CSVs are stored in an isolated workspace. Validation evidence binds workspace, dataset, canonical files, and SHA-256 identities. Invalid data does not enter assessment or forecasting.

## Forecast target and features

The target is aggregate dengue cases two weeks ahead. The 18-feature contract contains:

- case lags;
- lagged rainfall, temperature, and humidity;
- rolling case means and growth rates;
- epidemiological-week and monsoon indicators.

Features use information available before prediction. The feature-order SHA binds model evidence to one exact column order. The historical basis for the exact rolling-plan constants remains unresolved.

## Temporal validation

Assessment uses an expanding training window, one validation row per fold, a target-availability embargo, and no shuffle. Preprocessing is fitted separately on each fold's training rows.

The active policy precomputes one common fold plan. Every selectable candidate must complete every planned fold; candidate failure cannot remove folds or change another candidate's evaluation conditions.

## Candidate assessment

The current registry contains 11 candidates:

- 2 non-deployable comparison baselines;
- 9 selectable learned candidates.

Candidates span baseline, linear, count, tree/ensemble, and smooth nonlinear assumptions. IDs, families, fixed parameters, preprocessing, feature order, and library identities are governed by the registry. Runtime tuning and browser-supplied parameters are rejected. The historical basis for exact per-model hyperparameter values remains unresolved.

Assessment records fold predictions, failures, MAE, RMSE, WAPE, median absolute error, maximum absolute error, eligibility, and provenance. Its commit does not update current forecast or model-assignment pointers.

## Ranking and technical winner

Eligible learned candidates rank by MAE, followed by the governed deterministic tie sequence. The resulting technical winner is assessment evidence only.

A trusted human decision may approve the technical winner or an eligible learned non-winner. Overrides require reason and acknowledgements and preserve the original technical winner.

## Qualification and assignment

A final decision creates at most one one-run authorization. Qualification refits only the selected governed model and verifies that the decision-bound forecast publication path completes. Qualification is not persistent assignment and is not an untouched scientific holdout.

Persistent assignment is a separate lifecycle action. Assignment evidence binds model ID, family, parameter SHA, preprocessing identity, feature-order SHA, registry SHA, source assessment, qualification, and prior assignment. A verified assignment pointer defines the current operational model.

## Operational forecast

Quick Forecast validates the current dataset, resolves the exact current assignment, constructs a fresh assigned estimator, and refits that configuration on current validated labelled rows.

Quick Forecast does not compare candidates, rerank, reassign, or trigger reassessment. After schema/hash checks, the run is committed and the deployment current-forecast pointer is updated atomically.

## Prediction interval

Intervals are separate from ranking. The engine uses only the assigned candidate's rolling-origin OOF absolute residuals from its bound assessment.

With at least nine compatible residuals, it applies the governed 90%-nominal finite-sample order statistic, clips the lower bound at zero, and publishes integer bounds. Otherwise the point forecast remains valid with a point-only reason. This is not a claim of prospectively validated real-world coverage.

## Outcomes and monitoring

Mature observations are committed separately and bound to exact forecast evidence. Monitoring evaluates feature PSI, mature performance ratios, and later reassessment ranking changes under the active monitoring policy.

Evidence-confidence scores summarize available monitoring components; they are not accuracy probabilities. Monitoring may recommend review but cannot reassess, assign, or change current authority.

## Preparedness relationship

Preparedness is downstream of forecast authority and independent of model ranking. Operational preparedness binds the current forecast, governed-active formula, current inventory, and planning policy. Formula changes can be activated without retraining the forecasting model.

Capacity references are not live availability. Formula-derived resource gaps are planning estimates, not hospital-approved requirements.
