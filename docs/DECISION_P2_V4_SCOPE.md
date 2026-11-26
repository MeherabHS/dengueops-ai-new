# Decision p2-v4 scope record

Owner authorization, 2026-11-27 (selected option in the scope question):

> Stabilize + unlock real-data decisions — add a new authorized policy version so you can choose and
> approve a model on real DGHS data (forecasting still off).

## What this authorizes

Decision policy `p2-v4` (`config/deployments/dhaka_south/decision_policy_p2-v4.json`) lets a Super User
record a **model-selection decision** against a committed assessment made under assessment policy
`p2-v4` (real retrospective DGHS surveillance, Dhaka Division, 2022–2026):

- `approve_technical_winner`, or
- `approve_eligible_non_winner` with the existing override requirements (reason, technical-winner-not-
  selected acknowledgement, uncertainty acknowledgement, original winner preserved).

Selection rules are unchanged from decision policy `p2-v3`: only learned, selection-eligible candidates
that completed every planned fold with zero failures; no baselines, diagnostics, arbitrary parameters or
deployment-wide adoption.

## What this does not authorize

- **No forecast authorization.** A p2-v4 decision has `decisionScope: "model_selection_record"`,
  `forecastAuthorized: false` and `authorizationId: null`. No authorization record is created, so no
  approved forecast can be run from it.
- No Quick Forecast, model-lifecycle promotion, outcome monitoring or degradation evidence. Those
  subsystems accept only their existing synthetic-scope policy identities and refuse p2-v4 decisions.
- No institutional, clinical or public-health approval. Operator identity remains
  `trusted_internal_unverified`.

Extending real data to forecasting and monitoring is Phase 4 of `docs/MASTER_PLAN_V2.md` and requires a
separate owner authorization.

## Governance

- Guardrail 3: every existing decision policy (`p1.4d-3-e-v1`, `p2-v1`, `p2-v2`, `p2-v3`) is unchanged;
  `tests/test_guardrail_invariants.py` verifies their bytes. Schemas gain an additive `p2-v4` branch only.
- The committed p2-v4 assessment summary keeps its original `decisionCompatibilityStatus`
  (`phase2_decision_policy_not_yet_available`), which was true when it was committed. Immutable evidence
  is not rewritten; the decision policy accepts that status for p2-v4 assessments.
- Assessment validity: the existing 30-day assessment validity window applies. Older p2-v4 assessments
  must be re-run before a decision can be recorded.
