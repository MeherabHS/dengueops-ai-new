# Scope record: real-data engine forecasts (Phase 4)

## Authorization

The owner authorized autonomous work through Phase 4 (2026-11-27), in these words:

> "you are authorized to do until phase 4 by your own while strictly maintaining the rules and all and
> after you do phase 4 take screenshots of the working sections and all."

The master plan (`docs/MASTER_PLAN_V2.md`, Phase 4) lists real-data forecasting and monitoring as Phase 4
work requiring owner authorization "as p2-v4 did". This record is that authorization's scope.

## What is authorized

- A Super User may approve **one variant** from a committed, hash-verified engine assessment of real
  retrospective Dhaka Division DGHS data. The approved variant is either the AutoML proposal or a
  justified alternative.
- Each approval authorizes **exactly one forecast**: the approved variant is fitted on all labelled
  weeks of that assessment's validated upload. It forecasts the contract horizon beyond the latest
  observed week, with empirical intervals from its own outer-fold errors.
- Monitoring may score a committed forecast against a newer validated upload:
  - the outcome at the target week and whether the intervals held;
  - revisions to overlapping weeks (data vintage);
  - descriptive covariate and target drift (Population Stability Index).

## What is not authorized

- No automatic adoption or model switching (guardrail 1). Every forecast traces to a recorded human
  decision (the reason is optional).
- No changes to the synthetic p2-v3 workflow, the p2-v4 model-selection-record policy, or any frozen
  document (guardrail 3).
- No bed-demand, bed-deficit or supply directives from these forecasts. The scientific basis registry
  marks `OPS.BED.DEMAND` and `OPS.BED.DEFICIT` as `no_validated_method`.
- PSI thresholds are descriptive (Yurdakul & Naranjo show the conventional cut-offs are arbitrary). They
  never trigger automatic actions.
- Outputs are research evidence, not clinical or operational guidance.

## Governing documents

- Forecast decision policy: `config/engine/forecast_decision_policy_ed1.json`, hashed and pinned in
  `config/policy_manifest.json`.
- Engine contract, registry and search policy: `config/engine/*`.
