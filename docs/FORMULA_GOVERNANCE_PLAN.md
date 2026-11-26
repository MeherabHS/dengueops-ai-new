# Formula Governance Plan — Scientist-Curated Formulas as Governed Objects

- Status: **design only.** Build begins after stabilization is green (`docs/STABILIZATION_PLAN.md`) and B7/B8 are complete. The inventory-gap formula (`docs/HOSPITAL_INVENTORY_GOVERNED_WORKFLOW.md` §3/§5) is the first concrete instance of this general subsystem.
- Purpose: make **every domain formula in the product a versioned, hashed, governed object** that a data scientist can author/curate as *data* — with the developer side providing a fixed, safe evaluation substrate — without silently breaking reproducibility or governance.

This is the "formulas can be changed [must-have]" and "reusable for future RMCL AutoML" requirement, treated as a first-class subsystem rather than a per-feature afterthought.

---

## 1. The core idea (one pattern, applied everywhere)

A **formula** = declarative data with an identity hash, evaluated by a safe interpreter, activated by an explicit policy pin, and recorded in provenance.

```
formula registry (data, hashed)  ──┐
    formula_id + formula_sha256     │
policy pin (activeFormulaId +       │   safe evaluator (whitelisted AST)
            activeFormulaSha256) ───┼──▶  bind named inputs → evaluate ──▶ result
variable binding (per slot, dev) ───┘                         │
                                                              ▼
                              evidence records the formula_sha256 that produced the result
```

Three roles, cleanly separated:
- **Developer** defines *formula slots* (a fixed input namespace + expected output domain per slot) and maintains the safe evaluator and the validation harness. Done once per slot.
- **Data scientist** authors/edits formulas as registry entries (data PRs) and proposes activation.
- **Governance** pins exactly one formula per slot by id + sha; activation is explicit and audited; historical evidence keeps the sha it used.

**Non-negotiable invariants:**
1. A formula is **never arbitrary code**. Declarative expression over a whitelist (primary), or a sha-pinned reviewed named function (gated escape hatch only).
2. A formula change is **never silent**. Editing a formula changes its `formula_sha256`; a pinned deployment fails closed on sha mismatch until activation is explicitly updated.
3. Every output **binds the exact formula sha** used → full reproducibility and provenance.
4. **Historical isolation** (p2-v1) is preserved: past evidence records the formula it used and is never recomputed with a new formula.

---

## 2. Formula representation

### 2a. Declarative expression (primary)
A restricted arithmetic/statistical expression string over a fixed named namespace, e.g. `max(0, forecast_upper + safety_stock - available)`.

Safe evaluator (`analytics/safe_formula.py`, new — shared by all slots):
- Parse with `ast.parse(expr, mode="eval")`.
- Walk the tree; allow only: `Expression, BinOp, UnaryOp, Constant(number), Name(from the slot's declared inputs), Call(to a whitelisted function set), Compare, IfExp (ternary), BoolOp`, and operators `Add Sub Mult Div Pow Mod, USub, Lt LtE Gt GtE Eq NotEq, And Or`.
- Whitelisted functions: `min, max, abs, round, sqrt, log, exp, mean` (implemented internally, not Python builtins by reference).
- **Reject** attribute access, subscripts, comprehensions, lambdas, names outside the binding, and any call to a non-whitelisted name. Injection attempts (`__import__`, `().__class__`, attribute chains) must raise.
- Deterministic: no randomness, no I/O, no time.

### 2b. Registered named function (gated escape hatch — defer until needed)
For a formula that genuinely exceeds arithmetic (e.g. a bespoke statistical procedure): a Python function whose **source is sha-pinned** in the registry and code-reviewed. Never an inline callable; never dynamic import of untrusted paths. Recommend not building this until a real formula demands it — the declarative path covers the common cases and is safer/reproducible/diffable.

---

## 3. Formula slot catalog (where formulas plug in)

A **slot** is a governed extension point. The developer defines each slot's input namespace and output contract once; scientists fill it. Current hardcoded touchpoints that become slots:

| Slot id | What it computes | Currently hardcoded in | Input namespace (draft) | Output domain | Phase |
|---|---|---|---|---|---|
| `metric.point_error` | Point-forecast error used to rank candidates | `analytics/validation_backtest.py:107` `compute_mae`, `:112` `compute_rmse`, `:117` `compute_mape` | `actual[]`, `predicted[]` | non-negative scalar | later |
| `metric.skill_score` | Skill vs baseline (winner selection) | comparison logic in `runtime_assessment*` / `runtime_assessment_commit.py` | `candidate_error`, `baseline_error` | scalar | later |
| `eligibility.threshold` | Whether a candidate is eligible (min rows, failed-fold rule) | registry `minimum_training_rows` + `failure_policy` in `config/candidate_models.json` | `training_rows`, `failed_folds`, `total_folds` | boolean | later |
| `uncertainty.interval` | Prediction interval construction | `analytics/empirical_range.py:30/43`, `analytics/uncertainty_engine.py:174/178` | `point`, `residuals[]`, `nominal_coverage` | `{lower, upper}` | later |
| `inventory.gap` | Hospital inventory gap | (new) | `forecast_mean`, `forecast_upper`, `available`, `safety_stock`, `catchment_weight` | non-negative scalar | after B8 (first instance) |
| `degradation.trigger` | Degradation evidence threshold (p2-v2, B8) | `analytics/model_degradation_metrics.py` | recent vs baseline error | boolean/score | B8 |

Guidance: **do not convert every slot at once.** Start with `inventory.gap` (greenfield, no legacy evidence to protect), then migrate `uncertainty.interval` and the metrics, each behind its own registry + policy pin, each proving byte-identical results to the current hardcoded implementation before flipping authority (see §6).

---

## 4. Registry, policy, and activation

### Registry (per slot family)
`config/formulas/<slot>.json` (e.g. `config/formulas/inventory_gap.json`, `config/formulas/metrics.json`). Same shape as `config/candidate_models.json`:
```json
{
  "registryVersion": "p2-v2",
  "registrySha256": "<canonical sha excluding this field>",
  "formulas": [
    {
      "slot": "inventory.gap",
      "formula_id": "gap_safety_stock_v1",
      "formula_version": "1.0",
      "selection_role": "selectable",
      "description": "…",
      "inputs": ["forecast_upper", "safety_stock", "available"],
      "expression": "max(0, forecast_upper + safety_stock - available)",
      "parameters": { "safety_stock_factor": 0.2 },
      "parameters_sha256": "<sha>",
      "formula_sha256": "<sha of the entry excluding formula_sha256>"
    }
  ]
}
```

### Policy pin (activation)
Each workflow's p2-v2 policy declares the authoritative formula(s) by **id + sha**:
```json
"formulaBindings": {
  "inventory.gap": { "activeFormulaId": "gap_safety_stock_v1", "activeFormulaSha256": "…" }
},
"allowedFormulaIds": { "inventory.gap": ["gap_safety_stock_v1", "gap_conservative_v2"] }
```
Resolution at runtime: load registry → recompute `registrySha256` → find `activeFormulaId` → assert `formula_sha256 == activeFormulaSha256` (else fail closed `formula_sha_mismatch`) → assert id ∈ `allowedFormulaIds`. This is the exact analogue of the model-assignment pointer: **explicit, hashed, and never auto-changed.**

### Changing a formula (the scientist workflow)
1. Scientist edits/adds a registry entry (data PR). CI recomputes `parameters_sha256` and `formula_sha256` and fails if the author's declared hashes are wrong.
2. CI runs the formula against **golden fixtures** for that slot (known inputs → expected outputs) and the safe-evaluator injection tests.
3. To activate: update the policy pin (`activeFormulaId` + `activeFormulaSha256`) in a separate, explicit governance change. Until then the deployment keeps using the previously pinned formula.
4. All evidence produced afterward records the new `formula_sha256`; old evidence is untouched.

---

## 5. Provenance & historical isolation

- Every evidence commit that used a formula records `{slot, formula_id, formula_version, formula_sha256, registry_sha256, policy_sha256}` in its `metadata/commit.json`. Given the run id, anyone can reconstruct exactly which formula produced which number.
- **p2-v1 historical evidence is frozen**: it keeps whatever computation it used and is never recomputed with a p2-v2 formula. The version-routing discipline from B6 applies — current p2 paths use the current formula registry; historical resolvers do not consult it. No silent cross-version formula fallback.

---

## 6. Migration strategy for existing hardcoded formulas (parity-first)

For each legacy slot (metrics, uncertainty, eligibility), do **not** replace the hardcoded code with the interpreter in one step. Instead:
1. Register the *current* behavior as formula `…_v1` (its expression reproduces today's math).
2. Add a parity test: for a fixture, the interpreter-evaluated `…_v1` result equals the existing hardcoded function's result **bit-for-bit** (within a defined float tolerance).
3. Only once parity passes, route the workflow through the pinned formula and delete the hardcoded branch. This guarantees no accuracy regression at the moment authority flips, and gives scientists a known-good baseline to fork from.

This mirrors the stabilization rule ("every fix must reduce hardcoded model/formula assumptions") and the B6 "prove parity before flipping authority" pattern.

---

## 7. Tests (all executable)

- Safe-evaluator: accepts the whitelist; rejects `__import__`, attribute access, subscripts, non-whitelisted calls, undefined names; deterministic.
- Hash discipline: authoring a formula with a wrong declared `formula_sha256`/`parameters_sha256` fails CI.
- Activation fail-closed: pinned sha mismatch, unknown formula id, registry drift, policy drift all refuse and never publish.
- Golden fixtures per slot: known inputs → expected outputs for every registered formula.
- Parity (migration): interpreter `…_v1` == legacy hardcoded function on fixtures.
- Provenance: evidence records the exact formula sha used.
- No-auto-activation: producing evidence never edits a policy pin; Quick Forecast/monitoring/degradation never change any `activeFormulaSha256`.
- Historical isolation: p2-v1 evidence is not recomputed by current formulas.

---

## 8. Developer surface to build (once)

- `analytics/safe_formula.py` — the shared safe evaluator + injection guard.
- `analytics/formula_registry.py` — load/validate registries, recompute `formula_sha256`/`registrySha256`, resolve a pinned formula for a slot (fail closed).
- `config/schemas/formula_registry.schema.json` — strict (`additionalProperties:false`, camelCase digests where p2-v2, required fields).
- Slot bindings: a small module per slot that assembles the input namespace from evidence and calls the resolved formula (e.g. `inventory.gap` binding lives in `analytics/runtime_inventory_gap.py`).
- A validation CLI/harness that scientists (and CI) run before proposing activation.

After this substrate exists, adding or changing a formula is a **data change plus an explicit activation** — no new developer code — which is exactly the "scientists curate formulas, we implement easily" goal.

---

## 9. Sequencing

1. Finish stabilization (`docs/STABILIZATION_PLAN.md`) → green regression gate.
2. B6 → B7 → B8.
3. Build the formula substrate (§8) and land the **first** slot, `inventory.gap`, together with `docs/HOSPITAL_INVENTORY_GOVERNED_WORKFLOW.md`.
4. Migrate legacy slots (`uncertainty.interval`, `metric.*`, `eligibility.threshold`) parity-first (§6), one at a time.

Do not build the formula substrate before stabilization is green: it depends on the same fail-closed evidence/provenance discipline that stabilization is restoring.
