# DengueOps AI

**Governed AutoML for dengue forecasting.** DengueOps AI forecasts weekly dengue hospitalizations for Dhaka Division, Bangladesh, two weeks ahead. It compares 13 forecasting models and tunes them automatically, then proves the chosen model beats simple rules. A public-health officer approves the model before any forecast is issued. Every rule it follows lives in versioned, fingerprinted files, and every result is recorded once and re-verified before it is shown.

> [!CAUTION]
> DengueOps AI is a research system. Forecasts come from retrospective DGHS surveillance and are advisory: they are not clinical guidance and must be reviewed by qualified public-health staff. The preparedness page is a planning scenario, not an instruction, and parts of its hospital data are synthetic because hospital data are not public.

<p align="center"><img src="docs/screenshots/assessment.png" alt="Assessment summary: the approved forecast with its uncertainty range, and how the model did on past weeks" width="900"></p>

| | |
| --- | --- |
| **Contents** | [What it does](#what-it-does) · [Screenshots](#screenshots) · [System architecture](#system-architecture) · [Results](#results-on-real-dhaka-data) · [Nothing hardcoded](#nothing-in-the-engine-is-hardcoded) · [Preparedness](#preparedness-scenario) · [Getting started](#getting-started) · [Tests](#tests) · [Data sources](#data-sources) |
| **Stack** | Next.js 16 · React 19 · TypeScript · Tailwind 4 · Recharts · Python 3.12 · pandas · scikit-learn · statsmodels · JSON Schema |
| **Data** | DGHS weekly admissions, Dhaka Division 2022–2026 · OpenDengue V1.3 · NASA POWER climate |

## What it does

1. **Upload.** An analyst uploads weekly dengue admissions and weekly climate (rainfall, temperature, humidity) as CSV files.
2. **Check.** The *validation engine* checks the files against a versioned **dataset contract**: columns, calendar (weeks 1–53), place, value ranges and enough history. Every problem comes back in plain language.
3. **Compare and tune.** Thirteen models, from "same as last week" to tree ensembles and a seasonal time-series model, forecast past weeks using only data that existed at the time. A seeded, nested **AutoML search** tunes each model on earlier weeks and tests it on later weeks it never saw.
4. **Prove it.** Diebold–Mariano tests (Harvey–Leybourne–Newbold correction, Holm-adjusted) show whether the best model is really better than the others and than simple rules.
5. **A person approves.** The result is a *proposal*. A signed-in officer approves it or an alternative, and each approval issues exactly one forecast with 50% and 90% ranges.
6. **Check against reality.** When newer data arrive, the forecast is scored, revisions to past weeks are listed and input drift is described.
7. **Plan.** The preparedness page turns the approved forecast into a bed-occupancy planning scenario (Little's law) with every number sourced.

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/home.png"><img src="docs/screenshots/thumbs/home.png" alt="Home" width="100%"></a><br><b>Home.</b> The main message, four steps and why to trust it.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/forecasting.png"><img src="docs/screenshots/thumbs/forecasting.png" alt="Forecasting" width="100%"></a><br><b>Forecasting.</b> Guided upload; the required columns come from the dataset contract.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/assessment.png"><img src="docs/screenshots/thumbs/assessment.png" alt="Evidence: summary" width="100%"></a><br><b>Evidence: summary.</b> The approved forecast with 50%/90% ranges and how the model did on past weeks.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/model-card.png"><img src="docs/screenshots/thumbs/model-card.png" alt="Model card" width="100%"></a><br><b>Model card.</b> Click any model: accuracy on unseen weeks, its own backtest, how it was tuned.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/tuning.png"><img src="docs/screenshots/thumbs/tuning.png" alt="Tuning (view only)" width="100%"></a><br><b>Tuning (view only).</b> How the AutoML search works, every hyperparameter and range.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/overview-dark.png"><img src="docs/screenshots/thumbs/overview-dark.png" alt="Overview, dark theme" width="100%"></a><br><b>Overview, dark theme.</b> The latest approved forecast for everyone.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/preparedness.png"><img src="docs/screenshots/thumbs/preparedness.png" alt="Preparedness" width="100%"></a><br><b>Preparedness.</b> Expected occupied beds (Little's law) against listed dengue beds.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/preparedness-hospitals.png"><img src="docs/screenshots/thumbs/preparedness-hospitals.png" alt="Hospitals" width="100%"></a><br><b>Hospitals.</b> DGHS dengue designations and bed counts, each with its source.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/validation-engine.png"><img src="docs/screenshots/thumbs/validation-engine.png" alt="Methodology: validation engine" width="100%"></a><br><b>Methodology: validation engine.</b> Three layers, each driven by the dataset contract.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/governance.png"><img src="docs/screenshots/thumbs/governance.png" alt="Methodology: governance engine" width="100%"></a><br><b>Methodology: governance engine.</b> Rules as data, fingerprints, fail-closed, guardrails.</td>
  </tr>
</table>

<sub>Click a screenshot for the full page.</sub>

## Results on real Dhaka data

Weekly hospitalized dengue cases for Dhaka Division (including Dhaka city), 2022–2026: 249 weeks, of which 107 are unseen test weeks. An average week had about 1,247 admissions.

| Model | Average error (cases/week) | Compared with the best |
| --- | ---: | --- |
| Gradient boosting, tuned (proposed) | **218** | lowest average error |
| Random forest, tuned | 228 | not significantly worse |
| Poisson regression | 233 | not significantly worse; simplest such model |
| Same as last week (baseline) | 359 | significantly worse in the baseline test (p = 0.023) |
| Same week last year (baseline) | 594 | significantly worse (p = 0.018) |
| Recent 4-week average (baseline) | 595 | significantly worse (p ≤ 0.008) |

- The proposed model is significantly better than all three simple rules, with 39% less error than repeating last week.
- Across all 21 model variants, 20 are not significantly worse, so a person chooses. The app points out the simplest adequate model.
- The 90% range contained the real count in 81% of unseen weeks: the ranges are somewhat too narrow, and the app says so.
- In a retrospective check, with data cut four weeks earlier, the approved model forecast 4,822 admissions for the week of 21 September 2026; DGHS later reported 4,698, inside the 90% range. That is one week, an illustration rather than proof. Prospective testing is the next step.

## System architecture

<p align="center"><img src="docs/screenshots/architecture.png" alt="DengueOps AI system architecture" width="900"></p>

```mermaid
flowchart LR
  A["Weekly cases and climate CSV"] --> B["Web app: upload"]
  B --> C["Validation engine: dataset contract"]
  C --> D["Forecasting engine: 13 models, rolling origin"]
  D --> E["AutoML search: nested, seeded"]
  E --> F[("Evidence store: write once, SHA-256")]
  F --> G["Officer approves one model"]
  G --> H["One forecast with ranges"]
  H --> I["Monitoring: outcome, revisions, drift"]
  H --> J["Preparedness: bed-occupancy scenario"]
  P["Governance engine: versioned, fingerprinted policy files"]
  P -.-> C
  P -.-> D
  P -.-> E
  P -.-> G
  P -.-> J
```

| Component | Technology | Responsibility | Key code |
| --- | --- | --- | --- |
| Web app | Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Recharts | Pages, sign-in, upload, verified reads of every record, approval | `app/`, `components/`, `lib/runtime/` |
| Validation engine | Python, pandas, JSON Schema | Upload checks driven by the dataset contract; leakage-safe rolling-origin plan | `analytics/runtime_engine_validate.py`, `analytics/engine/contract.py`, `analytics/engine/features.py` |
| Forecasting engine | scikit-learn, statsmodels, SciPy | 13 candidates on one plan; MAE, RMSE, WIS, coverage; Diebold–Mariano tests | `analytics/engine/assess.py`, `candidates.py`, `scoring.py` |
| AutoML search | Seeded random search, nested rolling origin | Tunes on earlier weeks, reports on unseen weeks; proposal plus evidence card | `analytics/engine/automl.py` |
| Forecast and monitoring | Python | One forecast per approval with empirical ranges; outcome, revisions, PSI drift | `analytics/engine/forecast.py`, `analytics/runtime_engine_forecast.py` |
| Preparedness | TypeScript | Little's law bed scenario from the approved forecast | `lib/runtime/preparedness-scenario.ts` |
| Governance engine | Versioned JSON policies + schemas, SHA-256 manifest | Declares every rule; fingerprints; fail-closed resolution | `config/engine/`, `config/policy_manifest.json`, `analytics/engine/settings.py` |
| Evidence store | Files, written once | Assessments, decisions, forecasts, outcomes, each fingerprinted and re-verified | `runtime/` (not in git), `evidence/engine/` |
| Worker | One long-lived Python process | Takes queued jobs from the file queue | `analytics/runtime_worker.py` |

The web app never analyses data itself; it queues a job and later reads only verified results. The **governance engine** is the set of rules every step runs under:

- **Rules are data, not code.** Contracts, model registry, search policy, decision policy and preparedness policy are versioned JSON documents with JSON schemas. A rule is never edited in place; a change is a new version, and earlier results keep the version they used.
- **Fingerprinted.** A policy manifest lists every rule file and schema with its SHA-256; the manifest's own fingerprint is pinned in the Python and TypeScript code. Editing one byte of any rule is detected.
- **Fail-closed.** A missing, invalid or altered rule or record stops the step with an explanation. Nothing silently falls back.
- **Write once, verify on read.** Every validation record, assessment, decision, forecast and outcome is written once, names the fingerprints of what it used, and is re-verified whenever it is read.
- **People decide.** AutoML proposes; nothing is adopted automatically. Guardrails are executable tests.

### Nothing in the engine is hardcoded

| Setting | Where it is declared |
| --- | --- |
| Columns, place, calendar, value ranges, minimum history, horizon, lags, seasonality | Dataset contract [`dc-v2`](config/engine/contract_dhaka_division_dghs_weekly_dc-v2.json) |
| Candidate models and defaults; ranking metrics; significance test, loss and multiple-comparison correction | Model registry [`e2`](config/engine/candidate_registry_e2.json) |
| Tuning ranges, budget, seed, nested plan, selection metric | Search policy [`a2`](config/engine/search_policy_a2.json) |
| Who may approve, acknowledgement, one forecast per decision, interval method, data scope | Decision policy [`ed1`](config/engine/forecast_decision_policy_ed1.json) + [schema](config/engine/forecast_decision_policy.schema.json) |
| Length of stay, city and government shares, hospitals, bed sources | Preparedness policy [`pp1`](config/engine/preparedness_policy_pp1.json) |

A policy can only choose methods the code implements; an unknown method stops the system. The repository includes the proofs:

- [`analytics/engine/equivalence.py`](analytics/engine/equivalence.py) shows the declared (v2) settings reproduce the earlier results exactly, AutoML included, on the real Dhaka series and on OpenDengue.
- [`tests/test_engine_no_hardcoding.py`](tests/test_engine_no_hardcoding.py) forbids place or source names in engine code. Its transfer test runs a different place, a monthly calendar and other column names with only a new contract.

### Preparedness scenario

**Occupied beds = (weekly admissions ÷ 7) × average length of stay** (Little's law). The inputs are:

- **Length of stay:** 3, 5 and 7 days. The central value comes from a Dhaka Medical College Hospital study (mean 4.9 days, PLoS NTD 2022), and the upper value from severe cases (6.45 days).
- **City share:** 0.657, used before comparing with Dhaka city public hospitals. It is labelled an unverified assumption until a DGHS release is cited.
- **Government-hospital share:** 0.74, from a dated DGHS report.
- **Dengue beds:** reported where they exist (Mugda 300, DNCC 500), with their source and confidence. Remaining beds are labelled synthetic.
- **DGHS designations:** dengue-dedicated hospitals from 2021 and 2023.

No directives, priority rankings or supply figures are produced. See the [scope record](docs/PREPAREDNESS_SCENARIO_SCOPE.md).

## Pages

| Page | What it shows |
| --- | --- |
| `/` | What DengueOps AI does |
| `/dashboard` | Overview: the latest approved forecast with its chart and outcome |
| `/forecast` | Upload, check, assess, approve and monitor (sign-in required) |
| `/validation` | Evidence: assessment summary, models (click one for its card), tuning, drivers, method |
| `/preparedness` | Bed-occupancy planning scenario with sources |
| `/tuning` | View-only: every model's hyperparameters, ranges and how tuning is kept honest |
| `/methodology` | Architecture, validation and governance engines, data, models, results, limitations |
| `/assumptions`, `/ethics`, `/about` | Boundaries of use |
| `/archive` | The earlier prototype workflows, kept for reproducibility |

The light and dark themes follow the system setting or a toggle.

**Public API:** `GET /api/public/latest-forecast` returns the latest approved forecast without approver details. Set `DENGUEOPS_PUBLIC_FORECAST=off` to disable it. The Community read and vector-submission APIs are described in [`docs/DOCUMENTATION.md`](docs/DOCUMENTATION.md).

## Getting started

### Requirements

- Node.js 20.9 or newer, and npm
- Python 3.12 (see `.python-version`; pinned pandas has no 3.13 wheel)

```bash
npm ci
python -m venv .venv
# Linux:   source .venv/bin/activate
# Windows: .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-lock.txt
```

`requirements-lock.txt` pins the exact versions the regression suite passed on; reproducible evidence hashes are guaranteed only on that environment.

### Configure

Put local values in an ignored `.env.local`; never commit credentials.

| Variable | Purpose |
| --- | --- |
| `DENGUEOPS_RUNTIME_ROOT` | Absolute path for runtime records, outside `data/` |
| `DENGUEOPS_PYTHON_EXECUTABLE` | Absolute path to the virtual-environment Python |
| `PYTHONDONTWRITEBYTECODE` | `1` |
| `DENGUEOPS_SUPER_USER_USERNAME` / `DENGUEOPS_SUPER_USER_PASSWORD_HASH` | Sign-in name and scrypt hash (never a plaintext password) |
| `DENGUEOPS_SESSION_SECRET` | Random secret, at least 32 characters |
| `DENGUEOPS_COMMUNITY_READ_API_KEY` / `DENGUEOPS_VECTOR_SUBMIT_API_KEY` | Two different API credentials, at least 16 characters |
| `DENGUEOPS_COMMUNITY_UPLOAD_ROOT` | Private upload path outside `public/` |
| `DENGUEOPS_DEFAULT_DEPLOYMENT_ID` | Optional; inferred when exactly one deployment profile exists |

Timeouts and size limits (`DENGUEOPS_MAX_UPLOAD_BYTES`, `DENGUEOPS_VALIDATION_TIMEOUT_MS`, `DENGUEOPS_ASSESSMENT_TIMEOUT_SECONDS` and others) have safe defaults; see [`lib/runtime/config.ts`](lib/runtime/config.ts).

### Run

The web app and the worker are separate processes sharing one runtime root.

```powershell
# Windows PowerShell
New-Item -ItemType Directory -Force -Path '.\runtime' | Out-Null
$env:DENGUEOPS_RUNTIME_ROOT = (Resolve-Path '.\runtime')
$env:DENGUEOPS_PYTHON_EXECUTABLE = (Resolve-Path '.\.venv\Scripts\python.exe')
$env:PYTHONDONTWRITEBYTECODE = '1'
npm run dev               # terminal 1
npm run runtime:worker    # terminal 2
```

```bash
# Linux
mkdir -p runtime
export DENGUEOPS_RUNTIME_ROOT="$(pwd)/runtime" DENGUEOPS_PYTHON_EXECUTABLE="$(pwd)/.venv/bin/python" PYTHONDONTWRITEBYTECODE=1
npm run dev               # terminal 1
npm run runtime:worker    # terminal 2
```

Open <http://localhost:3000>, sign in, and go to **Forecasting**. The upload screen lists the columns the current dataset contract needs.

## Tests

```bash
# Python (from the 3.12 virtual environment)
python -m pytest tests -q -n 6 --dist=loadfile

# Fast guardrails (under a second)
python -m pytest tests/test_guardrail_invariants.py -q

# Node: server-only files need the React Server condition
node --conditions=react-server --import=tsx --test --test-concurrency=1 \
  tests/product_v2_cross_version_routing.test.mjs tests/runtime_active_model_resolver.test.mjs \
  tests/runtime_degradation_cross_version.test.mjs tests/request_body_security.test.mjs \
  tests/preparedness_scenario.test.mjs
# then every other tests/*.test.mjs with: node --import=tsx --test --test-concurrency=1

npm run typecheck && npm run lint && npm run build
```

On Windows, two legacy quick-forecast tests can hit a file lock under parallel workers; they pass when run alone.

## Production

Run two supervised processes with PM2 ([`ecosystem.config.cjs`](ecosystem.config.cjs)): `dengueops-web`, bound to `127.0.0.1` behind a reverse proxy, and `dengueops-runtime-worker`.

```bash
export DENGUEOPS_PYTHON_EXECUTABLE=/abs/venv/bin/python DENGUEOPS_RUNTIME_ROOT=/abs/runtime DENGUEOPS_COMMUNITY_UPLOAD_ROOT=/abs/uploads
"$DENGUEOPS_PYTHON_EXECUTABLE" -c "import numpy, pandas, scipy, sklearn, statsmodels, jsonschema"
npm ci && npm run build && pm2 start ecosystem.config.cjs && pm2 save
```

Before calling a deployment ready, confirm:

- Both processes survive a restart and a reboot.
- The runtime and upload roots are private to the service user.
- Logs contain no credentials.
- TLS, proxy limits and rollback pass smoke tests.

## Security

- Super User passwords use a fixed scrypt contract with timing-safe comparison.
- Sessions are HMAC-signed with `HttpOnly`, `SameSite=Strict` and, in production, `Secure` cookies.
- Mutations require a valid session and a same-origin request.
- Credentials fail closed; there is no development fallback.
- Request bodies are read with bounded readers, and runtime paths are containment-checked.
- Responses carry CSP and other security headers, and public errors are sanitized.
- Vector images are raster-only, checked by MIME type and magic bytes, and stored outside `public/`.

## Data sources

- **Dhaka Division weekly admissions** (`evidence/engine/dhaka_division_dghs_weekly_*.json`) are compiled from publicly released DGHS daily dengue reports (Directorate General of Health Services, Bangladesh). The 2022–2023 weeks come from a public compilation of those reports; the same figures appear in the public Kaggle DGHS division dataset. Credit DGHS when reusing them; DGHS remains the authoritative source.
- **OpenDengue V1.3** (Clarke et al., *Scientific Data* 2024, CC BY 4.0) supplies the monthly Bangladesh series used to test that the engine generalizes.
- **NASA POWER** supplies the climate covariates.
- **Hospital bed figures** cite their sources in the preparedness policy; values that are not public are labelled synthetic.

## Repository layout

```text
app/                   Pages and API route handlers (Next.js App Router)
components/            UI: forecasting workflow, evidence, charts, methodology
lib/runtime/           Verified readers, stores, contracts, preparedness computation
lib/auth/              Super User sign-in and sessions
analytics/engine/      Dataset contracts, candidates, scoring, AutoML, forecast, settings
analytics/             Runtime jobs (validation, assessment, forecast, monitoring) and the worker
config/engine/         Contracts, registries, search/decision/preparedness policies and schemas
config/policy_manifest.json   Fingerprints of every governed document
evidence/engine/       Committed engine evidence for Dhaka DGHS and OpenDengue
data/                  Bundled synthetic data for the archived prototype; OpenDengue raw file
tests/                 Python and Node regression, guardrail and equivalence tests
docs/                  Scope records, methodology, ethics, plans and screenshots
```

## Archived prototype

The earlier Dhaka South prototype has quick forecasts, policy p2 assessments, lifecycle and degradation evidence, synthetic hospital inventory and operational directives. It remains under `/archive` and `/benchmark` with its frozen policies unchanged, so its evidence stays reproducible. Its zone-level planning used an Experimental Growth Score, a provisional analytical indicator only. That score and the related planning-priority outputs are not a probability or validated risk score, and are not institution-approved for clinical or operational decision-making. The new preparedness scenario replaces them.

## Documentation

- [Methodology summary](docs/METHODOLOGY_SUMMARY.md) and the in-app `/methodology` page
- [Master plan v2](docs/MASTER_PLAN_V2.md): goals, guardrails and phases
- [Forecast scope record](docs/DECISION_ENGINE_FORECAST_SCOPE.md) and [preparedness scope record](docs/PREPAREDNESS_SCENARIO_SCOPE.md)
- [AutoML related work](docs/AUTOML_RELATED_WORK.md)
- [Scientific basis registry](config/scientific_basis_registry.json): which methods have a validated basis
- [Assumptions and limitations](docs/ASSUMPTIONS_AND_LIMITATIONS.md) and the [ethics statement](docs/ETHICS_STATEMENT.md)
- [Technical documentation](docs/DOCUMENTATION.md)

## Ownership and responsible use

DengueOps AI is developed and owned by Research and Management Consultants Ltd. (RMCL).

Human review is required for every output. Do not use this repository for patient-level diagnosis, automated clinical decisions, official public-health action, or real-world resource allocation without authorized data, local validation, institutional governance, and accountable operational approval.
