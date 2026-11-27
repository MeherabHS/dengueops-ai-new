# DengueOps AI

DengueOps AI is a governed dengue forecasting and preparedness research platform for Dhaka South. It combines a Next.js application with a separately supervised Python analytics worker, content-bound committed runtime evidence, model lifecycle controls, Community-facing read APIs, and protected vector-surveillance intake.

> [!CAUTION]
> DengueOps AI is a research and capability-demonstration system. The bundled Dhaka South dashboard and all forecasting, monitoring and preparedness workflows use deterministic synthetic data. Since assessment policy `p2-v4`, **Dataset Assessment** accepts real retrospective DGHS surveillance for Dhaka Division (2022–2026), and decision policy `p2-v4` lets a Super User record which model they select on that evidence. No forecast is authorized from real data. This is a software scope extension, not empirical validation. The system is not locally calibrated, epidemiologically validated, hospital-approved, or authorized for clinical care, official public-health action, or automatic resource allocation.

## What is included

- A two-week dengue case forecasting workflow.
- CSV validation in isolated runtime workspaces.
- Governed comparison of 11 frozen candidate models.
- Commit-once, hash-bound assessment, decision, authorization, forecast, monitoring, degradation, and lifecycle evidence.
- Exact-current runtime authority with hash-bound commits and pointers.
- Operational preparedness and hospital-inventory projections.
- Super User authentication and protected operational routes.
- Scoped Community read and vector-submit APIs.
- Raster-only vector image intake with bounded storage outside `public/`.
- A file-backed queue consumed by exactly one long-lived analytics worker.
- A PM2 ecosystem definition for independently supervised web and worker processes.

## System boundary

The product separates bundled demonstration evidence from mutable runtime evidence:

```text
Governed policies and schemas
          |
          +--> Bundled synthetic pipeline --> data/ --> public dashboard
          |
          +--> Runtime API --> isolated workspace / file-backed queue
                                  |
                                  v
                         Python runtime worker
                                  |
                                  v
                  hash-bound commits and verified pointers
                                  |
                                  +--> Super User workflows
                                  +--> curated Community read model
```

The browser never chooses model parameters, filesystem paths, authority hashes, or deployment policy. Runtime jobs become current only after their artifacts and commit bindings pass verification.

## Technology

| Layer | Stack |
| --- | --- |
| Web | Next.js 16.2.6 App Router, React 19.2, TypeScript 5 |
| UI | Tailwind CSS 4, Recharts 3, Lucide React |
| Analytics | Python, NumPy, pandas, SciPy, scikit-learn, statsmodels |
| Validation | JSON Schema Draft 2020-12, Python `unittest`, Node test runner |
| Runtime storage | File-backed workspaces/queues, content-bound commits, atomic verified pointers |
| Production supervision | PM2 with separate web and runtime-worker processes |

## Requirements

- Node.js 20.9 or newer
- npm
- Python 3.12 (reference environment; `.python-version`). The pinned pandas 2.2.2 has no Python 3.13 wheel.
- A Python virtual environment

Install the dependencies:

```bash
npm ci
python -m venv .venv
```

Activate the virtual environment and install Python packages:

```bash
# Linux
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements-lock.txt
```

```powershell
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements-lock.txt
```

`requirements-lock.txt` pins the exact versions the full regression passed on. Governed golden hashes are only guaranteed reproducible on that environment; `requirements.txt` lists the direct dependencies.

## Configuration

Keep local values in an ignored `.env.local`. Production values must be supplied through a restrictive server-side environment or secret store. Never commit credentials.

### Required operational values

| Variable | Requirement |
| --- | --- |
| `DENGUEOPS_RUNTIME_ROOT` | Absolute path outside the governed `data/` tree |
| `DENGUEOPS_PYTHON_EXECUTABLE` | Absolute path to the approved virtual-environment interpreter; no PATH fallback |
| `PYTHONDONTWRITEBYTECODE` | Set to `1` for runtime and release execution |
| `DENGUEOPS_SUPER_USER_USERNAME` | Super User sign-in name |
| `DENGUEOPS_SUPER_USER_PASSWORD_HASH` | Governed scrypt hash, never a plaintext password |
| `DENGUEOPS_SESSION_SECRET` | Random secret of at least 32 characters |
| `DENGUEOPS_COMMUNITY_READ_API_KEY` | Community read credential of at least 16 characters |
| `DENGUEOPS_VECTOR_SUBMIT_API_KEY` | Distinct vector-submit credential of at least 16 characters |
| `DENGUEOPS_COMMUNITY_UPLOAD_ROOT` | Absolute private upload path outside `public/` |

The Community credentials must be different. Identical, missing, or undersized keys fail closed.

### Optional runtime controls

| Variable | Default | Purpose |
| --- | ---: | --- |
| `DENGUEOPS_DEFAULT_DEPLOYMENT_ID` | `dhaka_south` | Active deployment |
| `DENGUEOPS_MAX_UPLOAD_BYTES` | `10485760` | Maximum bytes per CSV |
| `DENGUEOPS_VECTOR_IMAGE_MAX_BYTES` | `8388608` | Maximum vector image bytes |
| `DENGUEOPS_VALIDATION_TIMEOUT_MS` | `60000` | CSV validation timeout |
| `DENGUEOPS_QUICK_FORECAST_TIMEOUT_SECONDS` | `600` | Quick Forecast timeout |
| `DENGUEOPS_ASSESSMENT_TIMEOUT_SECONDS` | `1800` | Assessment timeout |
| `DENGUEOPS_APPROVED_FORECAST_TIMEOUT_SECONDS` | `600` | Approved forecast timeout |
| `DENGUEOPS_FORECAST_OUTCOME_TIMEOUT_SECONDS` | `120` | Outcome-processing timeout |
| `DENGUEOPS_WORKSPACE_MAX_AGE_SECONDS` | `86400` | Maximum accepted workspace age |
| `DENGUEOPS_DECISION_VALIDITY_SECONDS` | `2592000` | Assessment decision validity |
| `DENGUEOPS_DECISION_REASON_MAX_LENGTH` | `1000` | Maximum decision-reason length |

Internal decision, monitoring, and lifecycle ingress are disabled by default. When enabled, each requires a distinct server-only credential of at least 16 characters and a bounded operator identifier:

- `DENGUEOPS_INTERNAL_DECISION_ENABLED`
- `DENGUEOPS_INTERNAL_DECISION_SECRET`
- `DENGUEOPS_INTERNAL_OPERATOR_ID`
- `DENGUEOPS_INTERNAL_MONITORING_ENABLED`
- `DENGUEOPS_INTERNAL_MONITORING_SECRET`
- `DENGUEOPS_INTERNAL_MONITORING_OPERATOR_ID`
- `DENGUEOPS_INTERNAL_MODEL_LIFECYCLE_ENABLED`
- `DENGUEOPS_INTERNAL_MODEL_LIFECYCLE_SECRET`
- `DENGUEOPS_INTERNAL_MODEL_LIFECYCLE_OPERATOR_ID`

## Run locally

The web application and analytics worker are separate processes and must share the same runtime root.

PowerShell:

```powershell
New-Item -ItemType Directory -Force -Path '.\runtime' | Out-Null
$env:DENGUEOPS_RUNTIME_ROOT = (Resolve-Path '.\runtime')
$env:DENGUEOPS_PYTHON_EXECUTABLE = (Resolve-Path '.\.venv\Scripts\python.exe')
$env:PYTHONDONTWRITEBYTECODE = '1'

# Terminal 1
npm run dev

# Terminal 2
npm run runtime:worker
```

Linux:

```bash
mkdir -p runtime
export DENGUEOPS_RUNTIME_ROOT="$(pwd)/runtime"
export DENGUEOPS_PYTHON_EXECUTABLE="$(pwd)/.venv/bin/python"
export PYTHONDONTWRITEBYTECODE=1

# Terminal 1
npm run dev

# Terminal 2
npm run runtime:worker
```

Open [http://localhost:3000](http://localhost:3000).

The launcher refuses missing or relative Python paths. For a bounded development check that consumes at most one queued job:

```bash
"$DENGUEOPS_PYTHON_EXECUTABLE" analytics/runtime_worker.py --once
```

## Main workflows

### Quick Forecast

Validates an uploaded dengue/climate dataset against the current deployment and model authority, then queues a governed forecast. The web layer publishes no result until the worker commits an internally consistent artifact set.

### Dataset Assessment

Evaluates every current registry candidate on one precommitted rolling-origin plan. The current registry contains two comparison baselines and nine selectable learned models. Assessment evidence does not change the active model by itself.

#### Real-data assessment (policy `p2-v4`)

The current assessment policy accepts real retrospective DGHS dengue surveillance for Dhaka Division (`BGD-DHAKA-DIVISION`, 2022–2026) with NASA POWER climate covariates. Fold, candidate, comparison and recommendation rules are unchanged from `p2-v3`, which is archived in `config/deployments/dhaka_south/assessment_policy_p2-v3.json`. Known data limitations:

- Observations are revised retrospective values, not historical reporting vintages.
- 2022–2023 cases come from a public compilation of DGHS reports.
- Climate uses a single NASA POWER point for the division.
- The July 2024 reporting gap is not filled; approximated rows remain prohibited and contiguous-history checks still apply.

#### Data sources in this repository

- `evidence/engine/dhaka_division_dghs_weekly_*.json` contain weekly hospitalized dengue counts for Dhaka Division (including Dhaka city), 2022–2026, as used in the committed engine evidence. They are compiled from publicly released DGHS daily dengue reports (Directorate General of Health Services, Bangladesh); 2022–2023 come from a public compilation of those reports (the same figures appear in the public Kaggle DGHS division dataset). Credit DGHS when reusing them; DGHS remains the authoritative source.
- `evidence/engine/opendengue_bgd_national_monthly_*.json` and `data/opendengue_bangladesh_raw.csv` use OpenDengue V1.3 (Clarke et al., *Scientific Data* 2024), CC BY 4.0.
- Climate covariates come from NASA POWER.
- Hospital bed figures used by the preparedness scenario cite their sources in `config/engine/preparedness_policy_pp1.json`; values not publicly reported are labelled synthetic.

A `p2-v4` assessment may receive a **model-selection decision** under decision policy `p2-v4` (approve the technical winner or an eligible non-winner, with the usual acknowledgements). That decision creates no forecast authorization: approved forecasts, Quick Forecast, lifecycle promotion and monitoring still refuse real-data evidence. See the [assessment scope record](docs/ASSESSMENT_P2_V4_SCOPE.md), [decision scope record](docs/DECISION_P2_V4_SCOPE.md) and [implementation report](docs/ASSESSMENT_P2_V4_REPORT.md).

### Decision and approved forecast

A Super User or explicitly enabled trusted service may record a bounded decision against a committed assessment. An approval reserves a one-run authorization; it does not silently adopt a deployment-wide model.

### Monitoring, degradation, and lifecycle

Observed outcomes, monitoring summaries, degradation evidence, and lifecycle decisions are stored as separate content-bound committed evidence families. Current pointers are version-aware and fail closed on tampering or stale authority.

### Operational preparedness

Preparedness publication binds the current forecast, governed formulas, hospital inventory, and planning policy. Qualification preparedness and current operational preparedness remain distinct.

Zone-level planning outputs include an Experimental Growth Score, used only as a provisional analytical indicator. The Experimental Growth Score and related planning-priority outputs are not a probability or validated risk score, and are not institution-approved for clinical or operational decision-making.

Repository-local formula status `approved` means internally activated/governed active. It does not mean hospital, institutional, regulatory, or clinical approval; governed identifiers remain unchanged for evidence compatibility.

### Community and vector surveillance

- Community read access uses a dedicated bearer credential.
- Vector submission uses a different bearer credential and a lower rate limit.
- JPEG, PNG, and WebP are accepted only when MIME and magic bytes agree.
- SVG and arbitrary bytes are rejected.
- Uploads use server-generated UUID paths, bounded metadata, `0700` directories, and `0600` files.
- Images remain outside `public/` and are retrieved only through an authenticated, `nosniff` response.

## Routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Project overview |
| `/dashboard` | Public curated view | Latest verified operational summary |
| `/forecast` | Super User | Upload, Quick Forecast, assessment, and approval workflow |
| `/validation` | Super User | Validation, comparison, monitoring, and lifecycle evidence |
| `/vector-surveillance` | Super User | Protected vector submission review |
| `/preparedness` | Public curated view | Preparedness presentation |
| `/methodology` | Public | Methods and governance |
| `/assumptions` | Public | Assumptions and limitations |
| `/ethics` | Public | Responsible-use boundaries |
| `/sign-in` | Public | Super User authentication |

Versioned integration endpoints:

| Method and route | Credential | Purpose |
| --- | --- | --- |
| `GET /api/community/v1/current` | Community read bearer | Curated current forecast and preparedness |
| `POST /api/community/v1/vector-submissions` | Vector-submit bearer | Raster evidence intake |
| `GET /api/vector-surveillance/submissions` | Super User session | Protected submission listing |
| `GET /api/vector-surveillance/submissions/:id/image` | Super User session | Protected image retrieval |
| `PATCH /api/vector-surveillance/submissions/:id` | Super User session + same origin | Exclude evidence from analysis |
| `DELETE /api/vector-surveillance/submissions/:id` | Super User session + same origin | Confirmed permanent deletion with tombstone |

Deprecated temporary compatibility routes remain at `GET /api/community/forecast/current`, `GET /api/community/dashboard`, and `GET /api/community/hospitals`. `/api/community/v1/...` is the preferred integration contract. No compatibility route is removed in this phase; retirement requires dependency verification and client migration, with no fixed date.

Vector image intake uses `multipart/form-data`. The image field is `image`; optional evidence fields are `latitude`, `longitude`, `locationAccuracyM`, `capturedAt`, `note`, and `clientSubmissionId`. Latitude and longitude must be supplied together as finite JSON-format decimal numbers within valid coordinate bounds. `locationAccuracyM`, when supplied, must be finite and nonnegative. `capturedAt`, when supplied, must be an ISO-8601 timestamp with a timezone.

`clientSubmissionId` is a UUID generated once when the mobile app creates its local logical report. The app must persist it with the queued report and reuse it across timeout retries, background synchronization, and app restarts. Repeating the same evidence with that UUID returns the original receipt; reusing it for different evidence returns `409 idempotency_conflict`. It is temporarily optional for compatibility with clients deployed before this contract, but submissions without it are analytically marked `legacy_unverified` and are not retry-deduplicated.

Super Users may exclude a submission from analytical eligibility while retaining its image and commit-once intake metadata. Permanent deletion is a governed exception: it requires an explicit reason and confirmation, removes active image and metadata files, and retains only a minimal private tombstone. A later retry carrying the deleted `clientSubmissionId` receives `410 submission_deleted`; tombstones contain no coordinates, image, or original note.

Runtime evidence integrity uses SHA-256 bindings, schemas, commit records, and verified pointers. Some run and assessment bundles also receive read-only filesystem permissions; assignment publication has different permission treatment. These controls are not universal physical WORM storage and do not prevent governed vector deletion.

Runtime mutation routes require a valid Super User session and same-origin request unless an explicitly enabled, distinct trusted-service credential applies.

## Tests and release checks

Python regression:

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
python -m pytest tests -q -n 4 --dist=loadfile   # from the activated 3.12 reference venv
```

Fast guardrail tier (under one second; run on every commit). It fails if any module other than the lifecycle commit can write the model-assignment pointer, if a frozen governed document is edited, or if vector classification appears without a labelled dataset:

```bash
python -m pytest tests/test_guardrail_invariants.py -q
```

Focused route tests:

```bash
npm run test:runtime-routes
```

Type, lint, and production build:

```bash
npm run typecheck   # generates Next route types, then runs tsc --noEmit
npm run lint
npm run build
```

The complete Node regression contains server-only and general test partitions. Run the four server-only files with the React Server condition:

```bash
node --conditions=react-server --import=tsx --test --test-concurrency=1 \
  tests/product_v2_cross_version_routing.test.mjs \
  tests/runtime_active_model_resolver.test.mjs \
  tests/runtime_degradation_cross_version.test.mjs \
  tests/request_body_security.test.mjs
```

Run every other `tests/*.test.mjs` file serially with `node --import=tsx --test --test-concurrency=1`. Do not apply the React Server condition globally because several client contracts intentionally run without it.

## Production with PM2

Production requires two independently supervised processes:

1. `dengueops-web`
2. `dengueops-runtime-worker`

The committed [`ecosystem.config.cjs`](ecosystem.config.cjs) pins each process to one PM2 fork instance, enables restart supervision, binds Next.js to `127.0.0.1`, and passes the explicit Python/runtime environment to the worker.

Before starting PM2:

```bash
export DENGUEOPS_PYTHON_EXECUTABLE=/absolute/path/to/venv/bin/python
export DENGUEOPS_RUNTIME_ROOT=/absolute/private/runtime/path
export DENGUEOPS_COMMUNITY_UPLOAD_ROOT=/absolute/private/upload/path
export DENGUEOPS_WEB_PORT=3000

"$DENGUEOPS_PYTHON_EXECUTABLE" -c "import numpy, pandas, scipy, sklearn, statsmodels, jsonschema"
npm ci
npm run build
pm2 start ecosystem.config.cjs
pm2 status
pm2 save
```

Inspect the existing PM2 owner and installation before configuring startup. Review the command produced by `pm2 startup` before running it with elevated privileges. On a multi-site server, do not change global firewall, SSH, Fail2ban, aaPanel, OpenResty, or Nginx settings until unrelated services and ownership are understood.

Production acceptance requires evidence that:

- one web process and one worker are online without an SSH session;
- the worker auto-restarts after a controlled crash and does not crash-loop;
- PM2 restores both processes after reboot or its startup integration is structurally verified;
- the internal Node port is reachable only through the reverse proxy;
- runtime and upload roots are owned by the service user and are not world-writable;
- the selected virtual environment imports all required analytics dependencies;
- the idle worker does not hold `analytics.lock`;
- logs are bounded and contain no credentials;
- TLS, proxy limits, rollback, current runtime authority, Community API, and vector upload all pass production smoke tests.

Passing tests and `next build` alone does not make the deployment production-ready.

## Security model

- Super User passwords are verified with the configured scrypt contract.
- Sessions are HMAC-signed and use Secure, HttpOnly, SameSite=Strict cookies in production.
- Mutations enforce same-origin checks where browser sessions apply.
- Authentication and API credentials fail closed; there is no development fallback.
- Credential comparisons are timing-safe.
- Sign-in and Community APIs apply bounded in-memory rate limits; production should add reverse-proxy limits.
- JSON and multipart bodies are read through application-level bounded readers.
- Security headers include CSP, nosniff, Referrer-Policy, Permissions-Policy, frame protection, and production HSTS.
- Runtime and upload paths are containment-checked and kept outside public assets.
- Public errors are sanitized and correlation identifiers do not reveal credentials or filesystem paths.

## Repository layout

```text
app/                  Next.js pages and route handlers
components/           Dashboard and workflow UI
lib/auth/             Super User credentials, sessions, and authorization
lib/community/        Scoped API authentication and vector storage
lib/http/             Bounded request-body handling
lib/runtime/          Runtime contracts, readers, stores, and authority resolution
analytics/            Governed pipeline stages and long-lived worker
config/               Schemas, registries, policies, and deployment configuration
data/                 Bundled synthetic evidence and dashboard artifacts
scripts/              Process launchers
tests/                Python and Node regression suites
docs/                 Technical, methodological, ethics, and planning documents
```

## Documentation

- [Technical documentation](docs/DOCUMENTATION.md)
- [Methodology summary](docs/METHODOLOGY_SUMMARY.md)
- [Assumptions and limitations](docs/ASSUMPTIONS_AND_LIMITATIONS.md)
- [Ethics statement](docs/ETHICS_STATEMENT.md)
- [Assessment p2-v4 scope record](docs/ASSESSMENT_P2_V4_SCOPE.md)
- [Scientific basis registry](config/scientific_basis_registry.json) — which formulas and methods have a validated basis
- [Analytics pipeline reference](analytics/README.md)
- [Data reference](data/README.md)

## Ownership and responsible use

DengueOps AI is developed and owned by Research and Management Consultants Ltd. (RMCL).

Human review is required for every output. Do not use this repository for patient-level diagnosis, automated clinical decisions, official public-health action, or real-world resource allocation without authorized data, local validation, institutional governance, and accountable operational approval.
