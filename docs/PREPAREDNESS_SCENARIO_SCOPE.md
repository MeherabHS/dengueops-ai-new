# Scope record: forecast-driven bed-occupancy planning scenarios

## Authorization

The owner approved this scope on 2026-11-27, in these words:

> "i approve your propositions"

The approved propositions were:

- Keep and rebuild bed demand as forecast admissions × average length of stay (Little's law), with the
  forecast's ranges giving a bed range.
- Keep projected beds against capacity.
- Show the division-level total first; show per-hospital figures only as a labelled
  "proportional to capacity" assumption.
- Drop supply stock and supply-depletion horizons, the growth score, the priority score and tiers, and the
  directive triggers.
- Frame every output as a planning scenario, not a directive.

This record extends, and does not edit, `docs/DECISION_ENGINE_FORECAST_SCOPE.md`. That record still governs
the forecasts themselves.

## What is authorized

For the latest approved engine forecast, the system may compute a **bed-occupancy planning scenario**. The forecast covers
Dhaka Division including Dhaka city (the DGHS division series; its eight divisions sum to the national total). The
capacity comparison uses Dhaka city public hospitals, so a declared city share is applied first:

- **Method: Little's law.** Expected occupied beds equal the admission rate multiplied by the average length
  of stay (Little 1961). DGHS weekly counts are hospitalized dengue cases, so the forecast is already a
  weekly admission count, and no admission fraction is applied.
- **Range.** Three bounds are reported:
  - the 90% forecast interval combined with the declared lower and upper length of stay gives the
    planning range;
  - the point forecast combined with the central length of stay gives the central scenario.
- **Length of stay.** The low, central and high values are declared in a versioned, fingerprinted
  preparedness policy. Each value cites published Dhaka studies whose full text was checked.
- **Capacity.**
  - Hospital beds come from the existing official capacity reference where one exists.
  - Dengue-allocated beds and occupancy are synthetic, because hospital data are not publicly available.
  - Every synthetic value is labelled as synthetic wherever it appears.
- **Comparison.** Projected beds are compared with declared capacity, first as a division-level total and
  then per hospital only under the labelled assumption that patients spread in proportion to capacity.

## What is not authorized

- No directives, instructions or priority rankings ("prioritize", "prepare surge", tiers, scores).
- No supply-stock or depletion calculations; no per-admission consumption data exist.
- No automatic action of any kind; outputs are planning scenarios for human discussion.
- No claim of validated accuracy. Validation against observed occupancy is future work pending data
  access. The CHIME model is the cautionary precedent.

## Governing documents

- Preparedness scenario policy, a new versioned document pinned in `config/policy_manifest.json`.
- Scientific-basis registry, a new version. OPS.BED.DEMAND and OPS.BED.DEFICIT move to `standard_method`
  for the method with `validation_status: not_locally_validated`. The dropped formulas stay excluded.
