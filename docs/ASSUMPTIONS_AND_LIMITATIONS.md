# DengueOps AI — Current Assumptions and Limitations

## Evidence maturity

- The bundled Dhaka South profile is a deterministic synthetic capability demonstration.
- Repository tests verify software contracts; they do not establish epidemiological validity, real-world calibration, hospital approval, or institutional authorization.
- The two-week target is a preparedness-planning horizon, not a clinical-prediction horizon.
- The exact historical basis for the rolling-plan constants and per-model hyperparameter values was not recoverable.

## Data and feature assumptions

- Runtime uploads must satisfy exact aggregate weekly dengue/climate contracts, one geography, chronological order, aligned periods, and the governed 18-feature order.
- The 18 features cover recent dengue burden, lagged climate, short-term trend/rolling behavior, and seasonal/calendar effects. They are not exhaustive or scientifically optimal.
- Input validation detects contract violations; it does not repair unknown source defects or prove source truth.
- Missing hospital capacity remains unavailable. A registry zero is not accepted as operational capacity without evidence.

## Model and validation limitations

- Assessment compares 2 baselines and 9 learned candidates on one expanding-window fold plan. Candidate failures cannot shrink that plan.
- Frozen configurations prevent runtime tuning; the registry is not an exhaustive or optimal model search.
- MAE-first deterministic ranking creates a technical winner only. It does not assign a model.
- Qualification reuses validated labelled data to test the governed publication path; it is not an untouched scientific holdout.
- Quick Forecast refits the current assigned configuration on current validated data. It does not compare, rerank, or reassign candidates.

## Uncertainty and monitoring limitations

- A candidate-specific 90%-nominal interval is published only with sufficient compatible OOF residuals; otherwise the forecast is point-only.
- Nominal level, minimum residual count, PSI thresholds, performance ratios, confidence weights, and confidence bands are provisional project controls.
- Historical OOF coverage is not a guarantee of prospective real-world probability coverage.
- Evidence confidence is not forecast accuracy or probability of correctness.
- Monitoring may recommend review; it cannot reassess or change assignment automatically.

## Preparedness limitations

- Formula registry status `approved` means internally activated/governed active, not hospital, institutional, regulatory, or clinical approval.
- `resourcePerCase = 0.050000` is a demonstration/operational-planning coefficient, not an admission or hospitalization rate.
- Capacity reference is not current live availability. Current available beds are not reported by this repository.
- Formula-derived gaps are planning estimates, not hospital-approved requirements or clinical recommendations.
- Four participating hospitals currently lack verified selected capacity; affected preparedness fields remain unavailable.

## Runtime and deployment limitations

- Deployment is single-host: one Next.js process, one Python worker, local file-backed queue/evidence storage, and PM2 supervision.
- The repository defines no distributed queue, horizontal worker scaling, database authority store, object-store replication, backup automation, IaC, or reverse-proxy/TLS configuration.
- SHA-256, schema validation, commit records, and pointer verification provide logical/content integrity. Read-only permissions are not universal WORM storage.
- Model-assignment publication uses different permission treatment from run/assessment bundles.

## Community and vector limitations

- `/api/community/v1/...` is the preferred Community integration contract. Unversioned Community routes are deprecated temporary compatibility interfaces; retirement requires dependency verification and client migration.
- Community responses are curated projections and omit internal runtime paths, model authority details, raw vector images, and GPS metadata.
- Vector image/GPS evidence is stored privately and protected by technical access controls. The repository does not establish encryption at rest, consent management, retention policy, or legal compliance.
- Legacy vector submissions without `clientSubmissionId` are marked `legacy_unverified` and are not retry-deduplicated.
- Governed vector deletion removes active evidence and retains a minimal private tombstone.

## Authority limitations

- Super User or trusted-service authentication is technical identity, not institutional approval.
- Repository-local formula activation and model-use decisions do not grant clinical, hospital, regulatory, or official public-health authority.
- Human review remains required before operational interpretation.
