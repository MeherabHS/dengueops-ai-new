# Governed Aedes Classification and Vector Heatmap Proposal

**Project:** DengueOps AI  
**Status:** Proposed plan; no classifier or heatmap is active  
**Prepared:** 10 August 2026  
**Audience:** Product owners, vector-domain reviewers, data stewards, ML engineers, and DengueOps Super Users

## 1. Executive summary

DengueOps AI can support an Aedes image-classification capability and protected vector-surveillance heatmaps. The existing vector-submission system is a strong governed intake foundation, but it is not yet a labelled classification dataset and must not be represented as one.

The existing system already preserves:

- an immutable server `submissionId`;
- a stable `clientSubmissionId` where supplied, providing retry idempotency;
- the original image, file type, size, and SHA-256 evidence hash;
- capture and receipt timestamps;
- validated latitude, longitude, and submitted GPS accuracy;
- protected analyst access;
- exclusion from analysis without destroying evidence;
- governed permanent deletion with a minimal tombstone; and
- a typed analytical projection that rejects excluded or malformed spatial evidence.

The principal missing asset is a sufficiently large, representative, expertly reviewed, versioned image dataset. Classification labels, label provenance, image-quality decisions, annotation history, dataset snapshots, model evaluation, protected inference, and monitoring all still need to be designed and implemented.

The recommended approach is not to train a large neural network from random weights immediately. Begin with a governed expert-annotation workflow, determine whether the submitted images contain the necessary visual detail, and fine-tune a pretrained computer-vision model as a baseline. Literal training from scratch should be considered only if the available dataset later becomes large and diverse enough to justify it.

Heatmap development should also be staged. Existing evidence can support a protected **submission activity map**. It cannot by itself support claims about Aedes prevalence, mosquito abundance, or dengue risk. A reviewed Aedes-observation heatmap requires expert classifications; an abundance or prevalence heatmap additionally requires a standardized sampling protocol and sampling-effort denominators.

## 2. Decisions required before implementation

The project owner and vector-domain lead must approve the following decisions before model development begins:

1. **Target task:** mosquito presence, Aedes/non-Aedes, Aedes species, breeding-site type, or separate models for these tasks.
2. **Permitted evidence:** adult mosquito photographs, larvae/pupae, breeding containers, or a defined combination.
3. **Taxonomy:** exact class names, definitions, exclusions, and treatment of uncertain evidence.
4. **Minimum image standard:** which anatomical features or scene characteristics must be visible.
5. **Review authority:** who is qualified to label, adjudicate, and approve ground truth.
6. **Training permission:** whether Community submissions may be used for research, training, evaluation, or only operational review.
7. **Deployment claim:** research assistance, analyst decision support, or autonomous classification. Autonomous classification is not recommended for the initial release.
8. **Heatmap claim:** submission activity, reviewed Aedes observations, model-assisted observations, or standardized vector abundance.
9. **Privacy policy:** spatial aggregation, minimum cell counts, retention, and access control.
10. **Acceptance thresholds:** class-specific recall, precision, abstention, calibration, and field-validation requirements.

These decisions should be captured in a short approved architecture/data-governance record. Changing the taxonomy after annotation begins is expensive and may invalidate earlier labels.

## 3. Current capability assessment

### 3.1 What is already suitable

The current submission contract is suitable as immutable source evidence. It provides identity, file integrity, time, optional governed location, and analytical disposition. Idempotency prevents a normal retry from creating multiple logical observations, while deletion tombstones prevent a deleted observation from being resurrected by a delayed retry.

The existing analytical representation is suitable as the starting point for a spatial dataset because it includes:

- `submissionId`;
- `clientSubmissionId`;
- `latitude` and `longitude`;
- `accuracyMeters`;
- `capturedAt` and `receivedAt`;
- `processingState`;
- `logicalObservationStatus`; and
- `analysisDisposition`.

It currently reports classification as `unreviewed`. This is accurate: no governed classification evidence exists yet.

### 3.2 What the current evidence cannot establish

The current metadata cannot establish:

- that an image contains a mosquito;
- whether a mosquito belongs to the genus *Aedes*;
- whether it is *Aedes aegypti* or *Aedes albopictus*;
- whether a breeding-site image proves the presence of either species;
- whether an image is visually adequate for taxonomic review;
- whether a label was assigned by a person or a model;
- whether two reviewers agreed;
- whether an observation is eligible for a particular training snapshot; or
- the population prevalence or abundance of vectors in an area.

Location must remain contextual evidence. It must never be used to manufacture a species label.

## 4. Recommended classification scope

### 4.1 Use a hierarchical decision process

A single flat model that attempts to identify every species from every Community image would combine several distinct problems and encourage false confidence. The recommended hierarchy is:

1. **Image usability**
   - usable;
   - poor but reviewable;
   - unusable.
2. **Relevant object presence**
   - mosquito/vector visible;
   - no mosquito/vector visible;
   - indeterminate.
3. **Genus-level classification**
   - Aedes;
   - other mosquito;
   - indeterminate.
4. **Species-level classification, only when evidence permits**
   - *Aedes aegypti*;
   - *Aedes albopictus*;
   - other Aedes;
   - indeterminate.

The production interface must allow an explicit `indeterminate` or abstained result. Low-quality evidence must not be forced into a known class.

### 4.2 Keep separate tasks separate

The following should be separate label families and, initially, separate models:

- adult mosquito taxonomic classification;
- larval/pupal evidence classification;
- mosquito-object detection or segmentation;
- breeding-site/container classification;
- image-quality assessment; and
- operational review status.

A breeding-site image can characterize habitat but ordinarily does not prove which mosquito species occupies it. Larval species identification may require anatomical detail unavailable in normal phone photographs. The vector-domain reviewer must define what is scientifically supportable for each image type.

## 5. Governed annotation contract

Classification evidence should be stored separately from immutable intake metadata and joined through `submissionId`. Correcting a review must append or supersede a review record; it must not rewrite the submitted image evidence.

A proposed logical contract is:

```ts
interface VectorClassificationReviewV1 {
  schemaVersion: "1.0";
  reviewId: string;
  submissionId: string;
  taxonomyId: string;
  taxonomyVersion: string;
  task: "image_quality" | "object_presence" | "genus" | "species" | "breeding_site";
  label: string;
  lifeStage: "adult" | "larva" | "pupa" | "egg" | "unknown";
  imageQuality: "usable" | "poor" | "unusable";
  reviewStatus: "draft" | "reviewed" | "adjudicated" | "rejected";
  reviewerId: string;
  reviewedAt: string;
  reviewerConfidence: "high" | "medium" | "low" | null;
  evidenceMethod: "visual_review" | "microscopy" | "laboratory" | "field_record";
  annotationRegions: Array<{
    kind: "bounding_box" | "polygon";
    coordinates: number[];
  }>;
  note: string | null;
  supersedesReviewId: string | null;
}
```

The exact field names can follow established project conventions, but the following properties are mandatory:

- label and taxonomy version;
- image-quality decision;
- reviewer identity and timestamp;
- evidence method;
- review/adjudication state;
- immutable link to `submissionId`;
- change history; and
- an explicit uncertain/indeterminate outcome.

Operator identifiers, annotations, and model details remain protected and must not be exposed through the public Community API.

## 6. Annotation workflow

### 6.1 Proposed workflow states

```text
submitted evidence
      |
      v
eligibility and image-quality screening
      |
      +---- unusable/rejected ----> retained or excluded under governance
      |
      v
primary expert review
      |
      +---- uncertain ------------> second review
      |
      v
agreement check
      |
      +---- disagreement ---------> expert adjudication
      |
      v
approved ground-truth annotation
      |
      v
versioned dataset snapshot
      |
      v
training / validation / locked test set
```

### 6.2 Required controls

- Only authorized reviewers can create classification evidence.
- Reviewer actions are attributable and timestamped.
- Reviewers cannot see model suggestions while constructing the initial independent test set.
- A defined proportion of apparently straightforward labels receives a second review to measure agreement.
- Every disagreement is retained, not silently overwritten.
- Adjudication is performed by a qualified vector-domain authority.
- Excluded and permanently deleted submissions are not eligible for new datasets.
- A permanent deletion invalidates future use of the image while preserving only the existing minimal tombstone.
- A model prediction is never stored as a human label.

## 7. Image acquisition requirements

### 7.1 Adult mosquito images

Species-level classification may require:

- sufficient resolution around the thorax, abdomen, and legs;
- diagnostic markings visible rather than hidden by blur or glare;
- useful dorsal and/or lateral views;
- the insect occupying a meaningful portion of the image;
- minimal motion blur;
- recorded image transformations, if any; and
- no overlays or compression that obscure diagnostic features.

### 7.2 Negative and difficult examples

The dataset must contain realistic negatives, not merely clean mosquito photographs. Examples include:

- other mosquito genera;
- flies, midges, ants, and other small insects;
- damaged or partial specimens;
- empty surfaces and containers;
- multiple insects;
- cluttered backgrounds;
- extreme lighting;
- blurry and distant images; and
- screenshots or reused images where policy permits retention but not training.

### 7.3 Capture diversity

Collect across different:

- phone models and camera pipelines;
- locations and seasons;
- indoor and outdoor settings;
- lighting and backgrounds;
- image orientations and distances;
- life stages; and
- operational users.

The dataset should not rely heavily on photographs copied from a small number of public sources. Such images may create licensing problems and unrealistic evaluation results.

## 8. Dataset size and readiness

Dataset counts are planning estimates, not acceptance guarantees. Actual sufficiency must be determined with learning curves and independent field evaluation.

### 8.1 Suggested planning ranges

For a transfer-learning feasibility pilot:

- approximately 500–1,000 usable, reviewed images per major class can reveal whether the visual task is learnable;
- approximately 2,000–5,000 diverse images per major class is a healthier production-oriented target; and
- rare classes, low-quality conditions, and species-level separation may require substantially more.

Training a vision network from random initialization would normally require much more diverse labelled evidence, potentially tens of thousands of images. It should not be the default starting strategy.

### 8.2 Dataset readiness gates

A dataset is not ready merely because it contains many files. Before training, confirm:

- the taxonomy and label guide are approved;
- training permission is recorded;
- excluded/deleted evidence is absent;
- corrupt and unsupported files are absent;
- duplicates and near-duplicates are grouped;
- class counts and imbalance are documented;
- reviewer agreement is measured;
- unresolved disagreements are excluded from ground truth;
- each record links to immutable evidence and annotation provenance;
- the split strategy prevents observation, location, and temporal leakage; and
- a locked test set is inaccessible to routine model tuning.

### 8.3 Split strategy

Never use a naive random image split where multiple views, retries, crops, or near-duplicates of the same observation can appear in different partitions.

Group splits by at least the logical observation identity. Where data permits, also isolate locations, time periods, devices, or collection campaigns. The final field-test set should represent conditions not used for training.

## 9. Dataset manifest and reproducibility

Every training, validation, and evaluation run should consume an immutable dataset manifest rather than querying the live submission directory directly.

Proposed manifest information:

```ts
interface VectorDatasetManifestV1 {
  datasetId: string;
  datasetVersion: string;
  createdAt: string;
  createdBy: string;
  taxonomyId: string;
  taxonomyVersion: string;
  eligibilityPolicyId: string;
  entries: Array<{
    submissionId: string;
    evidenceSha256: string;
    approvedReviewId: string;
    label: string;
    split: "train" | "validation" | "test";
    groupId: string;
  }>;
  manifestSha256: string;
}
```

The manifest must not duplicate raw GPS unless spatial information is explicitly required for controlled evaluation. Training code should receive only the minimum necessary evidence.

## 10. Model-development strategy

### 10.1 Recommended baseline sequence

1. Establish a non-ML majority-class and simple image-quality baseline.
2. Fine-tune a small pretrained image classifier on approved image crops.
3. Compare flat classification with the proposed hierarchy.
4. Add object detection or segmentation if mosquitoes occupy only a small portion of typical images.
5. Add an abstention threshold and calibration.
6. Perform error analysis with the vector-domain reviewer.
7. Test on unseen operational images before any protected pilot deployment.

Model selection should prioritize reproducibility, calibration, manageable inference cost, and field performance—not benchmark accuracy alone.

### 10.2 Model artifact contract

Every registered model should retain:

- `modelId` and version;
- model architecture and initialization source;
- source-code commit SHA;
- dataset manifest ID and SHA-256;
- taxonomy and preprocessing versions;
- training configuration and random seeds;
- evaluation metrics and slice results;
- approval status and approving authority;
- confidence/abstention policy;
- artifact SHA-256; and
- promotion, rollback, and retirement timestamps.

No model should become operational merely because training completed successfully.

## 11. Evaluation and acceptance

Overall accuracy is insufficient, particularly with imbalanced classes. At minimum, evaluate:

- per-class precision, recall, and F1;
- macro and weighted F1;
- confusion matrix;
- false-negative rate for each Aedes class;
- false-positive rate against other mosquitoes and insects;
- calibration error and confidence reliability;
- abstention/indeterminate rate;
- performance by image quality and life stage;
- performance by device, location, and collection period where sample sizes permit; and
- performance on an independently collected field-test set.

### 11.1 Proposed acceptance-gate process

Numerical thresholds must be approved before examining the locked test set. A reasonable governance process is:

1. Domain lead identifies safety-critical errors.
2. Product and domain owners define minimum per-class recall and precision.
3. ML lead proposes confidence and abstention thresholds using validation data.
4. The final candidate is evaluated once against the locked test set.
5. Failures trigger a new model version, not repeated tuning against the same locked set.
6. The domain lead approves or rejects protected pilot use.

The initial user-facing language should describe results as decision support, not confirmed entomological identification.

## 12. Protected inference architecture

Proposed high-level flow:

```text
protected submission reader
          |
          v
approved image preprocessing
          |
          v
versioned model inference
          |
          v
prediction record (model provenance + confidence)
          |
          +------> analyst review/adjudication
          |
          v
eligible protected analytical projection
```

Inference records should be separate from both intake metadata and human ground truth. A proposed record includes:

- prediction ID;
- submission ID;
- model ID/version;
- taxonomy version;
- predicted class probabilities;
- selected label or abstained state;
- preprocessing version;
- inference timestamp;
- image-evidence hash; and
- supersession status.

Re-running a new model must create a new prediction record rather than silently replacing the previous result.

## 13. Heatmap plan and analytical boundaries

### 13.1 Four distinct map products

1. **Submission activity map**  
   Measures where eligible reports were submitted. Existing governed GPS evidence can support this protected map.

2. **Reviewed Aedes-observation map**  
   Measures where expert-reviewed Aedes-positive evidence was captured. Requires approved classification records.

3. **Model-assisted observation map**  
   Measures eligible model predictions under a documented model/version/confidence policy. It must be visually and analytically distinguishable from human-reviewed evidence.

4. **Standardized vector abundance/prevalence map**  
   Requires survey design, negative observations, sampling effort, collection duration, trap or inspection method, and appropriate denominators. Community reports alone cannot support this claim.

### 13.2 Minimum analytical eligibility

A reviewed-observation projection should require all of the following:

```text
valid latitude and longitude
AND acceptable submitted GPS accuracy
AND analysisDisposition == included
AND active submission is not permanently deleted
AND logical observation is retry-safe or separately approved
AND capture time is valid for the selected window
AND approved review matches the requested taxonomy/version
AND image/review is eligible for the selected analytical purpose
```

Legacy observations without `clientSubmissionId` should not silently count as independent observations. They require explicit review or a separately documented legacy policy.

### 13.3 Additional fields for abundance claims

If DengueOps later needs an epidemiologically meaningful abundance or prevalence product, introduce a governed field-surveillance contract containing, as applicable:

- sampling method;
- survey protocol and version;
- trap or inspection identifier;
- collection start/end or effort duration;
- inspected sites or containers;
- positive and negative counts;
- captured specimen count;
- life stage;
- habitat/container type;
- collector organization or governed operator identity; and
- quality-control status.

These fields represent a different collection protocol and should not be inferred from ordinary Community uploads.

### 13.4 Privacy-preserving output

Raw coordinates remain restricted to authorized analysts. Any later broader visualization should use approved spatial cells or administrative areas and should enforce:

- a minimum observation count per cell;
- suppression of sparse cells;
- bounded zoom or coordinate precision;
- approved time aggregation;
- no raw household point download; and
- clear separation between report activity and inferred risk.

No external mapping, reverse-geocoding, or analytics provider should receive raw coordinates without an explicit architectural and privacy decision.

## 14. Security and governance requirements

- Annotation, model, dataset, and raw-location routes require protected Super User or narrower role-based authorization.
- Community read and vector-submit credentials must not authorize review, export, training, inference administration, or model promotion.
- Public Community responses must not expose raw coordinates, client submission IDs, reviewer identities, deletion metadata, or model internals.
- Exact coordinates and credentials must not be placed in general application or training logs.
- Training workspaces should use immutable controlled snapshots, not unrestricted access to production evidence.
- Dataset exports should be attributable, time-bounded, and revocable where policy requires.
- Exclusion and deletion decisions must flow into future manifests and analytical projections.
- A deleted image must not remain in future training caches or newly created manifests.
- Existing model artifacts trained before a privacy deletion require a documented governance decision; deletion from active evidence does not mathematically remove prior influence from a model.

## 15. Implementation work packages

### WP0 — Scientific and governance definition

**Estimated duration:** 1–2 weeks

Deliverables:

- approved problem statement;
- target taxonomy and label guide;
- image-adequacy rules;
- training permission and retention decision;
- reviewer roles;
- heatmap claim definitions; and
- proposed acceptance criteria.

Exit gate: domain, product, privacy, and technical owners approve the intended claims.

### WP1 — Protected annotation capability

**Estimated duration:** 2–4 weeks

Deliverables:

- versioned annotation contract;
- protected annotation storage and readers;
- reviewer UI;
- second-review and adjudication flow;
- audit history;
- authorization and public-exposure regression tests; and
- export-neutral dataset eligibility state.

Exit gate: a qualified reviewer can label, revise, adjudicate, and audit a submission without changing intake evidence.

### WP2 — Pilot acquisition and review

**Estimated duration:** 4–12+ weeks, partly concurrent

Deliverables:

- representative pilot collection;
- approved labels;
- reviewer-agreement report;
- image-quality and class-balance report;
- duplicate/near-duplicate groups;
- licensing/permission inventory; and
- feasibility decision for each proposed task.

Exit gate: the domain lead confirms that enough images contain diagnostic evidence to justify modelling.

### WP3 — Dataset builder and reproducibility

**Estimated duration:** 2–3 weeks

Deliverables:

- deterministic eligibility policy;
- immutable dataset manifest;
- leakage-resistant split generator;
- dataset summary and evidence hashes;
- removal/exclusion enforcement; and
- reproducibility tests.

Exit gate: two builds from the same governed inputs produce the same manifest and checksums.

### WP4 — Baseline model and evaluation

**Estimated duration:** 2–4 weeks

Deliverables:

- baseline training pipeline;
- transfer-learning candidate models;
- calibrated confidence and abstention behavior;
- per-class and slice evaluation;
- expert error analysis; and
- documented go/no-go recommendation.

Exit gate: approved performance criteria are evaluated on a locked test set.

### WP5 — Protected pilot inference

**Estimated duration:** 3–5 weeks

Deliverables:

- model registry and signed/hashed artifacts;
- protected inference service or worker;
- versioned prediction records;
- analyst review interface;
- bounded failure and rollback behavior;
- latency/capacity measurements; and
- end-to-end security tests.

Exit gate: the candidate operates only within the approved protected pilot boundary and can be disabled or rolled back safely.

### WP6 — Protected heatmap

**Estimated duration:** 2–4 weeks for an initial protected reviewed-observation map

Deliverables:

- explicit analytical eligibility policy;
- cell-based spatial aggregation;
- quality/time/review filters;
- separation of reviewed and model-assisted observations;
- privacy suppression rules;
- map legends and claim language; and
- reproducible aggregate tests.

Exit gate: every plotted count can be traced to an approved analytical snapshot and no excluded/deleted/malformed observation contributes.

### WP7 — Field validation and controlled production

**Estimated duration:** 4–12+ weeks, then continuous monitoring

Deliverables:

- prospective field-validation report;
- drift and failure monitoring;
- reviewer feedback process;
- retraining/promotion policy;
- incident and rollback runbook; and
- periodic governance review.

Exit gate: named authorities approve the model version, operational claim, users, and monitoring obligations.

## 16. Overall effort estimate

Assuming one ML/computer-vision engineer, one web/backend engineer who may be part-time, and access to a qualified vector-domain reviewer:

| Delivery level | Typical elapsed effort | Result |
|---|---:|---|
| Research feasibility prototype | 4–8 weeks | Offline baseline and initial evaluation; not production classification |
| Governed protected pilot | 2–4 months | Reviewed dataset, reproducible model, protected analyst workflow |
| Production-oriented capability | 4–9+ months | Field validation, monitoring, retraining, auditability, controlled heatmap |

The schedule is primarily determined by acquisition and expert review, not by neural-network training time. If suitable labelled images already exist with valid permissions, the pilot can move faster. If new field collection is required across seasons and locations, evidence collection may take several additional months.

## 17. Roles

Minimum responsibilities:

- **Vector-domain lead:** taxonomy, label guide, reviewer qualification, adjudication, scientific claims.
- **Data steward/privacy owner:** training permission, retention, exports, deletions, spatial privacy.
- **ML engineer:** dataset pipeline, training, evaluation, calibration, monitoring.
- **Web/backend engineer:** protected review workflow, contracts, storage, authorization, inference integration.
- **Reviewers/annotators:** independent labels under the approved guide.
- **Product/operational owner:** intended use, acceptance criteria, rollout, incident authority.

One person may hold multiple engineering roles, but model approval and ground-truth authority should not rest solely with the model developer.

## 18. Verification strategy

Focused automated and manual verification should cover:

### Annotation and storage

- only authorized reviewers can create or revise annotations;
- intake metadata and images remain immutable;
- annotation history and supersession are preserved;
- invalid labels/taxonomy versions are rejected;
- excluded and deleted evidence is ineligible;
- permanent deletion is reflected in future dataset builds; and
- public APIs expose none of the protected metadata.

### Dataset builder

- deterministic manifests and hashes;
- no duplicate group crosses a split;
- no submission appears in multiple splits;
- deleted/excluded/unresolved evidence is omitted;
- locked-test membership is protected;
- class and slice summaries are correct; and
- dataset version and source commit are recorded.

### Training and evaluation

- reproducible preprocessing and seeded runs where supported;
- corrupt input fails closed;
- metric calculations use approved definitions;
- per-class and slice metrics are retained;
- test data cannot be used for tuning; and
- artifact hashes match registered versions.

### Inference and analytical projection

- model/version provenance survives round-trip storage;
- low-confidence evidence abstains according to policy;
- model predictions do not become human labels;
- excluded/deleted observations disappear from analytical outputs;
- invalid or inaccurate GPS is filtered according to policy;
- repeat inference is idempotent or version-distinct as designed; and
- protected and public exposure boundaries remain intact.

## 19. Principal risks and mitigations

| Risk | Consequence | Mitigation |
|---|---|---|
| Images lack diagnostic detail | Species classification is scientifically unreliable | Conduct image-suitability audit before model investment; improve capture guidance |
| Small or imbalanced dataset | Inflated or unstable performance | Targeted collection, class-aware reporting, learning curves, abstention |
| Label errors or reviewer disagreement | Model learns incorrect taxonomy | Label guide, second review, agreement measurement, expert adjudication |
| Duplicate/leaked images across splits | Misleadingly high test scores | Grouped split by logical observation and near-duplicate cluster |
| Location/device shortcut learning | Poor generalization and discriminatory behavior | Do not train on GPS; use location/device only for controlled slice auditing |
| Community-reporting bias | Heatmap mistaken for prevalence | Label map as report activity; require standardized sampling for prevalence claims |
| Privacy leakage | Exposure of household locations or identities | Protected raw evidence, cell aggregation, minimum counts, export controls |
| Model overconfidence | Incorrect operational action | Calibrated probabilities, explicit abstention, human review |
| Taxonomy changes | Historical labels become inconsistent | Version taxonomy and annotations; never silently remap |
| Deletion after training | Governance and retraining ambiguity | Track manifests/model lineage and define deletion/retraining policy before training |
| Drift across phones/seasons/locations | Declining field performance | Slice monitoring, prospective validation, governed retraining |

## 20. Recommended immediate next steps

The next increment should stop before model training and produce the evidence needed for a sound go/no-go decision:

1. Appoint a vector-domain lead and data-governance owner.
2. Choose the initial task; recommended first target is `usable mosquito image` followed by `Aedes vs non-Aedes`.
3. Define and approve taxonomy version 1 and the annotation guide.
4. Review a statistically useful sample of existing submissions for visual suitability and training permission.
5. Report usable counts, classes, duplicates, devices, and reviewer agreement.
6. Decide whether mobile capture guidance must change to obtain diagnostic images.
7. Implement the protected annotation workflow only after these definitions are approved.
8. Build the first immutable dataset manifest.
9. Train a small transfer-learning baseline and perform expert error analysis.
10. Decide whether species-level classification is viable before expanding scope.

## 21. Definition of done for a governed pilot

The classification pilot is complete only when:

- the task and taxonomy are approved and versioned;
- every ground-truth label has reviewer provenance;
- the dataset manifest is immutable and reproducible;
- duplicate and leakage controls are demonstrated;
- exclusions and deletions are enforced;
- a locked, representative test set exists;
- pre-approved class-specific metrics are reported;
- an explicit abstention path works;
- model and dataset lineage are recorded;
- inference is protected and does not alter ground truth;
- raw GPS and protected metadata remain private;
- human-reviewed and model-assisted heatmap observations are distinguishable;
- the vector-domain authority approves the operational claim; and
- rollback, monitoring, and retraining responsibilities are assigned.

Until these conditions are satisfied, DengueOps should describe the capability as research or a protected feasibility pilot, not a confirmed autonomous Aedes-identification system.


## Appendix: candidate public labelled datasets (scan 2026-11-27)

Web-search summaries; licence, class definitions and labelling method must be checked on each source
page before use. Guardrail 4 is satisfied only by expert-labelled data whose provenance is recorded.

| Dataset | Content | Relevance to Dhaka | Licence / access |
|---|---|---|---|
| **AMID – Aedes Mosquito Image Dataset v1.0** (BUET / University of Dhaka; "Exploring Deep Learning Algorithms for Aedes Mosquito Detection from Smartphone Images", TechRxiv 2025 / IEEE) | Smartphone photos of adults, 8 species incl. *Ae. aegypti*, *Ae. albopictus*, *Culex*; trapped at Dhaka sites, expert-annotated, plus open web images | **Highest**: local species, local devices | GitHub `tonmoyshaha/Aedes-Mosquito-Image-Dataset-Version-1.0`; licence to confirm |
| **Mosquito Alert** (GBIF dataset `1fef1ead-3d02-495e-8ff1-6aeb01123408`; data paper GigaByte doi 10.46471/gigabyte.54) | Citizen photos 2014–2022, each validated by three entomologists; *Ae. albopictus*, *Ae. aegypti*, *Ae. japonicus*, *Ae. koreicus*, *Culex pipiens* | Mostly Europe; useful for pretraining, weak on *Ae. aegypti* | Occurrences CC0; photos CC BY (credit Mosquito Alert) |
| **AIMA operational evaluation** (PubMed 41429727) | Real-world performance of the Mosquito Alert classifier | Benchmark of field accuracy; *Ae. aegypti* remains hard | Paper |
| **Dataset of vector mosquito images** (PMC9508436) | Adults: *Ae. aegypti*, *Anopheles stephensi*, *Culex quinquefasciatus* | South-Asian vector species | Data article; check repository licence |
| **IEEE DataPort – Image Dataset of Aedes and Culex Mosquito Species** (doi 10.21227/m05g-mq78) | 810 *Aedes*, 594 *Culex* (genus level) | Genus-level only | CC BY 4.0 |
| **MosqVision-3K** (Zenodo doi 10.5281/zenodo.14238701) | 3,000 annotated adults (*Aedes*, *Culex*, *Anopheles*) merged from Mosquito Alert, Mendeley, IEEE DataPort, Dryad | Combined pretraining set; check overlap/duplication | CC BY 4.0 |
| **MLMI-2024** (PMC12155919; Mendeley `pgby6jmtp4/1`) | Microscopic larva images, *Ae. aegypti* and *Cx. quinquefasciatus*, by body region | Larval-surveillance route | Mendeley Data |
| **MosquitoLarvae-7400** (Kaggle) | ~7,400 larva images, 4 species incl. both *Aedes* | Larval route; provenance to verify | Kaggle terms |

Recommended path: pretrain on Mosquito Alert / MosqVision-3K, fine-tune and evaluate on AMID (Dhaka),
then validate on locally collected, expert-reviewed DengueOps submissions before any operational claim.
Curated-set accuracies (~94–96%) overstate field performance (31–68% reported on noisy citizen images).
