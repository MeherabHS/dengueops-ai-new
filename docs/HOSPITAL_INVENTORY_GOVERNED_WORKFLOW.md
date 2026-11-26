# Hospital Inventory — Governed Workflow Design (design-now, build-after-B8)

- Status: **design only.** Build begins after stabilization is green (`docs/STABILIZATION_PLAN.md`) and B7/B8 are complete.
- Design goals it must satisfy:
  1. Compute **hospital inventory gaps** = f(forecasted demand, available stock) per hospital.
  2. **Formulas are curated by data scientists** and swappable without a developer rewrite — formulas are versioned, hashed, governed objects, evaluated by a safe interpreter (never arbitrary code).
  3. **One manually-authored JSON** holds all hospital inventory data, filled before deployment.
  4. Full governance parity with the existing p2-v2 workflows: immutable hash-chained evidence, explicit policy, fail-closed, and **never auto-changes the active model assignment.**
  5. Reusable as the general template for RMCL AutoML formula curation.

This design intentionally mirrors the repo's existing governed-workflow shape (see `AUDIT_REPORT_DENGUEOPS_AI.md` Appendix B): **entry route → policy → resolver/inputs → worker → immutable evidence + commit → latest pointer → schema validation → tests.**

---

## 1. Where inventory sits in the pipeline

Inventory is a **downstream consumer** of forecast evidence. It reads, it never writes upstream authority.

```
active model assignment (p2-v2 pointer)  ──read-only──┐
quick/approved forecast evidence (immutable)  ────────┤
hospital_inventory.json (manual, validated+hashed) ───┤
inventory_gap_policy.json (p2-v2)  ───────────────────┤
inventory_gap_formulas.json (registry, hashed) ───────┤
                                                       ▼
                              runtime_inventory_gap.py (worker)
                                 - resolve authoritative formula by id+sha
                                 - allocate forecast demand to hospitals (governed rule)
                                 - evaluate gap formula per hospital (safe interpreter)
                                       ▼
        inventory-assessments/<id>/artifacts/inventory_gap.json  (+ metadata/commit.json)
                                       ▼
             deployments/dhaka_south/inventory/latest.json  (pointer)
                                       ▼
                     dashboard export → UI gap table / (later) heatmap GeoJSON
```

**Hard invariant:** inventory computation must be read-only with respect to the model lifecycle. It must never write `deployments/<dep>/model-assignment/latest.json`. This is the same "no auto-mutation" guarantee monitoring/degradation must honor — enforce it with a test.

---

## 2. The manual input JSON (single source, pre-deployment)

Path: `config/deployments/dhaka_south/hospital_inventory.json` (per-deployment, so multi-hospital / multi-region later is just more deployments or more entries).

Treat this file as a **governed input**, exactly like an uploaded dataset: it is schema-validated and hashed. Its canonical sha256 (`inventoryInputSha256`) is bound into every inventory evidence record. Runtime code never edits it; a change means a new hand-authored version + a new hash.

Sketch (author fills this manually before deployment):

```json
{
  "schemaVersion": "2.0",
  "deploymentId": "dhaka_south",
  "inventoryVersion": "2026-07-22",
  "source": "manual_entry",
  "authoredBy": "ops",
  "authoredAt": "2026-07-22T00:00:00Z",
  "capacityUnits": {
    "beds": "count",
    "iv_fluid": "units",
    "platelets": "units",
    "test_kits": "count"
  },
  "hospitals": [
    {
      "hospitalId": "dhaka_south_h001",
      "name": "Example Medical College Hospital",
      "geo": { "lat": 23.72, "lon": 90.40, "thana": "Ramna" },
      "catchmentWeight": 0.18,
      "resources": {
        "beds_total": 400,
        "beds_available": 60,
        "iv_fluid_units": 1200,
        "platelet_units": 90,
        "test_kits": 500,
        "staff_on_call": 25
      },
      "lastUpdated": "2026-07-21"
    }
  ]
}
```

Design notes:
- `catchmentWeight` per hospital drives **demand allocation** (see §4). The weights across hospitals should sum to 1.0; the schema/validator enforces this and fails closed otherwise. This keeps "how forecasted city-level demand maps to each hospital" an explicit, auditable governed rule rather than hidden logic.
- `resources` keys are the named variables the gap formula may reference. Adding a resource type = adding a key here + declaring it in the schema; no code change to the interpreter.
- Keep it flat and diffable; no computed fields. All derived numbers live in the *evidence*, not the input.

Schema: `config/schemas/hospital_inventory.schema.json` — `additionalProperties:false`, required fields, numeric ranges (non-negative), `catchmentWeight` in [0,1], and a documented rule that weights sum to 1.0 (validated in the worker since JSON Schema can't sum).

---

## 3. The formula registry (the scientist-curation hook)

Path: `config/inventory_gap_formulas.json` — modeled on `config/candidate_models.json` (a registry of versioned, hashed objects with selection roles).

```json
{
  "registryVersion": "p2-v2",
  "registrySha256": "<canonical sha of this file excluding the digest field>",
  "formulas": [
    {
      "formula_id": "gap_safety_stock_v1",
      "formula_version": "1.0",
      "selection_role": "selectable",
      "description": "Gap = forecast upper demand + safety stock - available stock.",
      "inputs": ["forecast_upper", "safety_stock", "available"],
      "expression": "max(0, forecast_upper + safety_stock - available)",
      "parameters": { "safety_stock_factor": 0.2 },
      "parameters_sha256": "<sha>",
      "formula_sha256": "<sha of the formula object excluding formula_sha256>"
    }
  ]
}
```

**Curation model — this is the key architectural decision.** A formula is *declarative data*, not code:
- `expression` is a **restricted arithmetic expression** over a whitelisted set of names and functions.
- A developer-provided **safe evaluator** (see §5) parses and evaluates it with a fixed operator/function whitelist (`+ - * / min max abs round`, no attribute access, no calls to arbitrary Python). This is what lets scientists "bring their own formula" while the developer side only maintains the interpreter and the variable bindings.
- Each formula carries its own `formula_sha256`; the authoritative formula is pinned by id **and** sha in the policy (§4), so a formula cannot silently change under a running deployment.

Why declarative expressions rather than plugged-in Python functions:
- **Reproducibility & provenance:** the exact formula text is hashed and stored in evidence.
- **Safety:** no code injection; the mobile/community app and multi-hospital future never execute untrusted code.
- **Diff/review:** scientists submit a formula as a data PR; review is trivial.
- **Escape hatch (optional, gated):** if a formula genuinely needs richer logic, allow a *registered named function* whose Python **source is sha-pinned** and code-reviewed — never an inline callable. Recommend deferring this until a real formula demands it.

This same "governed formula object + safe interpreter" pattern is the reusable RMCL template: later it can express scoring metrics, eligibility thresholds, and uncertainty rules the same way.

---

## 4. The policy (authority + fail-closed rules)

Path: `config/deployments/dhaka_south/inventory_gap_policy.json` — p2-v2 conventions (camelCase digests: `policyId`, `policyVersion`, `policySha256`), `schemaVersion "2.0"`.

Declares:
- `policyId`: `RUNTIME.INVENTORY_GAP.DECISION`, `policyVersion`: `p2-v2`.
- **Authoritative formula pin:** `activeFormulaId` + `activeFormulaSha256` (must match the registry entry; mismatch → fail closed). This is how a formula is "activated" — an explicit, hashed choice, analogous to the model assignment pointer.
- `allowedFormulaIds`: the eligible set (like `learned_selectable`).
- `coverageHorizonWeeks`: must equal the forecast horizon (2) — cross-check against forecast evidence.
- `demandAllocationRule`: `catchment_weight` (references the input's `catchmentWeight`).
- Fail-closed flags: `failIfHospitalMissingWeight`, `failIfWeightsNotNormalized`, `failIfForecastStale`, `failIfForecastTampered`, `failIfInventoryInputTampered`.
- `automaticAction: false` (documents that inventory never mutates lifecycle).

Schema: `config/schemas/inventory_gap_policy.schema.json`.

---

## 5. The worker

Path: `analytics/runtime_inventory_gap.py`. Reuse existing primitives: `runtime_context.ROOT/require_within`, `runtime_commit.atomic_json/commit_runtime_run/sha256_file`, `runtime_policy.canonical_policy_sha256`, and the resolver `runtime_active_model.resolve_active_model_p2_v2` (read-only).

Steps (all fail-closed):
1. Load + schema-validate `hospital_inventory.json`; compute `inventoryInputSha256`; verify `catchmentWeight` sums to 1.0 within tolerance.
2. Load + validate `inventory_gap_policy.json`; recompute `policySha256`.
3. Load `inventory_gap_formulas.json`; recompute `registrySha256`; resolve the formula by `policy.activeFormulaId`; assert `formula_sha256 == policy.activeFormulaSha256` (else `inventory_formula_sha_mismatch`); assert id ∈ `allowedFormulaIds`.
4. Resolve the **forecast evidence** to consume (the committed quick/approved forecast run). Verify its artifact hashes against its own `metadata/commit.json` (reuse the WP2 tamper-verification approach). Fail closed on missing/stale/tampered forecast (`forecast_evidence_missing|stale|tampered`).
5. Read the active assignment (read-only) purely to record provenance (`assignmentPointerSha256`); do **not** write it.
6. **Allocate demand:** for each hospital, `demand_hospital = forecast_value * catchmentWeight`. Expose `forecast_mean`, `forecast_upper` (interval upper), `available` (per-resource), `safety_stock` (from formula params) as named variables.
7. **Evaluate the pinned formula** per hospital per tracked resource via the safe evaluator → `gap` (clamped non-negative by the formula itself).
8. Write immutable evidence `inventory-assessments/<id>/artifacts/inventory_gap.json` and `metadata/commit.json` binding: `forecastRunId`, `forecastOutputSha256`, `inventoryInputSha256`, `formulaSha256`, `registrySha256`, `policySha256`, `assignmentPointerSha256`, `computedAt`. Use atomic writes.
9. Publish `deployments/dhaka_south/inventory/latest.json` **last** (atomic rename), after evidence is written and verified. Schema-validate the pointer before publishing.

**Safe evaluator** (`analytics/safe_formula.py`, new): parse `expression` with Python's `ast` in `eval` mode; walk the tree and reject any node not in a whitelist (`Expression, BinOp, UnaryOp, Num/Constant(number), Name(from allowed vars), Call(only to min/max/abs/round), Add/Sub/Mult/Div, USub`). No attributes, subscripts, comprehensions, or names outside the provided binding. Evaluate against the per-hospital variable dict. Unit-test the rejector against injection attempts (`__import__`, attribute access, calls to non-whitelisted names).

---

## 6. API route, dashboard, UI

- Route: `app/api/runtime/inventory/route.ts` (trigger a governed inventory computation job) and `app/api/runtime/inventory/latest/route.ts` (read pointer). Follow the existing route pattern: allow-list request fields, reject untrusted authority fields, dispatch to the worker via the existing `runtime_worker.py` job mechanism (respect the single global lock).
- Dashboard: extend `analytics/dashboard_exporter.py` to include an inventory gap section; the UI renders a per-hospital gap table with the metrics scientists need (forecast mean/upper, allocated demand, current stock, safety stock, computed gap, and the formula id+version that produced it). The `geo` fields are already GeoJSON-ready for the future 2D/3D heatmap.

---

## 7. Schemas to add

- `config/schemas/hospital_inventory.schema.json`
- `config/schemas/inventory_gap_policy.schema.json`
- `config/schemas/inventory_gap_formulas.schema.json`
- `config/schemas/inventory_gap_output.schema.json`
- `config/schemas/inventory_latest.schema.json` (pointer; `additionalProperties:false`, camelCase digests, requires `inventoryCommitSha256`)

Match p2-v2 conventions exactly (camelCase digest fields, `additionalProperties:false`, explicit `required`) so this workflow is consistent with the rest of the governed system and its producer never writes fields its schema rejects.

---

## 8. Tests (all executable, per stabilization ground rules)

- Schema strictness for each new schema.
- Gap computation correctness for each registry formula against a fixture (known inputs → known gaps).
- **Fail-closed matrix:** unknown formula id; formula sha mismatch; registry sha drift; policy sha drift; missing hospital `catchmentWeight`; weights not normalized; missing/stale/tampered forecast evidence; tampered inventory input.
- **No-auto-mutation:** after an inventory run, `model-assignment/latest.json` is byte-unchanged.
- Provenance binding: evidence commit references the exact forecast/inventory/formula/policy hashes used.
- Safe-evaluator injection tests (rejects `__import__`, attributes, non-whitelisted calls).

---

## 9. Why this fits the end goal

- **Formulas can be changed [must-have]:** scientists edit `inventory_gap_formulas.json` (data), activate one via the policy pin — no developer code change, full provenance.
- **Reusable for RMCL AutoML:** the governed-formula-object + safe-interpreter + hashed-pin pattern generalizes beyond dengue inventory.
- **Governance integrity:** inventory is immutable, hash-chained, fail-closed, and read-only w.r.t. the model lifecycle — the same guarantees stabilization is restoring for the forecast path.
- **Manual pre-deployment data:** a single `hospital_inventory.json`, validated and hashed, is the operator's only hand-authored surface.

**Do not start building this until the stabilization regression gate is green and B8 is complete.** Building inventory on top of a forecast path that can't fail closed would inherit the exact governance holes stabilization exists to remove.
