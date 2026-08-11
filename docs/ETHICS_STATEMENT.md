# DengueOps AI — Ethics and Data-Use Boundaries

## Current purpose

DengueOps AI is a research and capability-demonstration system for dengue forecasting and preparedness planning. It is not authorized for diagnosis, triage, clinical care, official public-health action, or automatic resource allocation.

## Data handled

- The bundled Dhaka South profile uses deterministic synthetic demonstration data.
- Governed runtime uploads may persist aggregate weekly dengue and climate datasets in configured runtime evidence roots.
- Vector intake may persist private raster images, capture timestamps, notes, GPS coordinates, and accuracy metadata in a configured private upload root.
- Current input contracts do not require patient records, names, diagnoses, or other patient-level clinical fields.

Raw vector images and GPS metadata are excluded from the public Community read model. They are available only through protected review routes. Analytical projection uses validated coordinates only when the submission remains included.

## Storage and deletion

Runtime evidence uses content hashes, schemas, commit records, and verified pointers. Some committed evidence trees also receive read-only filesystem permissions; this is not universal physical WORM storage.

Vector evidence supports governed permanent deletion. Deletion removes active image and metadata files and retains a minimal private tombstone to prevent deleted-ID resurrection.

The repository does not establish encryption at rest, a consent workflow, a retention schedule, or legal/regulatory compliance. Those controls require separate operational governance.

## Human authority

Technical authentication identifies a Super User or configured service. It does not establish hospital, institutional, clinical, regulatory, or public-health approval.

Model assessment, technical ranking, human decision, qualification, assignment, forecasting, monitoring, and preparedness remain separate authority states. Monitoring can recommend review but cannot change the assigned model.

## Responsible use

- Validate data provenance and local suitability before use.
- Treat prediction intervals, monitoring thresholds, evidence-confidence bands, and preparedness coefficients as project-governed provisional controls.
- Treat capacity references as planning inputs, not current live availability.
- Keep private vector/GPS evidence outside public responses.
- Require accountable human review for every operational interpretation.
