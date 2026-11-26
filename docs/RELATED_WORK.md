# Related Work Scan (2026-11-27)

Purpose: check novelty before Phase 1+ implementation. Web search only; primary papers were not
read in full, so every item below must be re-verified against the full text before it is cited.

## 1. Dengue forecasting in Bangladesh (crowded — not our contribution)

- Forecasting dengue in Bangladesh with meteorological variables, hybrid DWT-SARMA-LSTM, weekly cases.
  https://www.researchgate.net/publication/387536328
- Data-driven ML forecasting of dengue in Bangladesh, XGBoost vs ARIMA, annual projections (Health Science Reports, 2026).
  https://onlinelibrary.wiley.com/doi/10.1002/hsr2.72147
- District-level dengue early warning, Bangladesh, MLP/ConvLSTM + SHAP, 64 districts 2017–2024.
  https://pubmed.ncbi.nlm.nih.gov/41893409/
- Bayesian hybrid statistical/ML models for dengue in Bangladesh, monthly DGHS 2000–2025 (medRxiv preprint).
  https://www.medrxiv.org/content/10.1101/2025.09.14.25335716v1.full
- Comparative evaluation of ML approaches for dengue outbreaks in Bangladesh.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC12521351/
- Interpretable tree-based dengue early warning tool, Bangladesh.
  https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12063067/
- Public repos: DGHS monthly 2001–2024 + NASA POWER (fouziaOS/bangladesh-dengue-prediction);
  2000–2025 ML/Bayesian (selimmondol/Bangladesh-Dengue-Research).

Implication: model accuracy on Bangladesh dengue is not a novel claim. Weekly division-level DGHS
forecasting with governed evaluation is less common but should be positioned as the case study.

## 2. Model comparison practice in dengue

- Western Nepal: SARIMA vs SARIMAX vs XGBoost with rolling-origin CV; SARIMAX best out-of-sample.
  https://link.springer.com/article/10.1186/s12889-026-29291-z
- Systematic review of global dengue forecasting models (RF generally beats ARIMA/Poisson).
  https://www.researchgate.net/publication/393737695
- Rio de Janeiro: ARIMA, SARIMAX, RF, XGBoost, SVM, LSTM, Prophet compared.
  https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11984044/
- Monthly dengue, BiLSTM vs mechanistic and count-model baselines, expanding-window rolling origin,
  explicit leakage warning. https://www.medrxiv.org/content/10.1101/2025.10.20.25338419.full.pdf
- Infectious disease forecasting review: DM test is the standard pairwise comparison.
  https://arxiv.org/pdf/2006.00073
- Dengue neural-ensemble paper uses Friedman + Holm-corrected post-hoc and MCB instead of pairwise DM.
  https://arxiv.org/pdf/2212.08323

Implication: rolling-origin evaluation, SARIMAX references and DM tests are expected good practice,
not novelty. Adopt them (Phase 2.5) and correct for multiple comparisons.

## 3. Automated model search for disease forecasting (closest to governed AutoML)

- **Prospective multi-pathogen forecasting with autonomous LLM-guided tree search** (arXiv
  2605.16238, May 2026, Google Research with Reich et al.). MCTS guided by an LLM edits forecasting
  code; ensemble matched or beat CDC hub ensembles prospectively for flu, COVID-19, RSV.
  https://arxiv.org/abs/2605.16238 — https://research.google/pubs/prospective-multi-pathogen-disease-forecasting-using-autonomous-llm-guided-tree-search/
- AutoML for malaria public-health data (2021). https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8565284/
- Expert-integrated AutoML cycle (bioRxiv). https://www.biorxiv.org/content/10.1101/2021.09.27.461544.full.pdf
- Nested (outer estimation / inner selection) CV for time-series forecasting.
  https://arxiv.org/html/2611.08252

Implication: the "autonomous search" side is advancing fast and is strong. Our differentiator must
not be search quality; it is that the search is **governed**: precommitted fold plan, every attempt
committed as evidence, measured selection bias, and mandatory human authorization. The LLM tree-search
paper is the key comparator and must be cited and contrasted.

## 4. Governance, provenance and fail-closed AI

- Atlas: ML lifecycle provenance and transparency framework (integrity, tamper detection).
  https://arxiv.org/pdf/2502.19567
- Sentry: authenticating ML artifacts on the fly. https://arxiv.org/pdf/2510.00554
- Clinical MLOps preprint: governance built into the pipeline, tamper-evident logs.
- Systematic review: operationalizing responsible AI in MLOps (2026). https://arxiv.org/pdf/2611.06961
- US patent publication 12724920, "Medical data governance and deterministic arbitration system for
  evidence-bound artificial intelligence outputs" (CIP of 18/520,430, priority to 2020): cryptographically
  protected governed records and a compliance-controlled display gate for AI outputs. Legal status and
  claim scope not checked. https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/12724920
- Patent 12664307: bedside AI permit-before-finalization gate. https://patents.justia.com/patent/12664307
- Feasibility-first deterministic risk management for clinical AI (release / restricted / monitoring /
  rollback / HOLD states). https://www.dovepress.com/feasibility-first-risk-management-for-clinical-ai-a-deterministic-syst-peer-reviewed-fulltext-article-RMHP

Implication: hash-bound provenance and gating of AI outputs exist, mainly for clinical AI and LLM
outputs. Literature distinguishes tamper-*evident* (detect) from fail-closed (block); DengueOps is
fail-closed. "Evidence-bound" wording overlaps the patent title; avoid presenting the general idea of
evidence-bound outputs as new, and do not use it as a product claim without legal review.

## 5. Operational dengue early-warning systems

- WHO EWARS operational guide (web dashboard). https://www.who.int/publications/i/item/9789240003750
- Narrative review of dengue forecasting and early warning (InfoDengue Brazil linked to municipal and
  state decisions; EWARS-TDR in Mexico's national surveillance since 2014).
  https://pmc.ncbi.nlm.nih.gov/articles/PMC12810927
- Bengaluru government dengue forecasting dashboard (ARTPARK, IISc).
- First global dengue early-warning system launch (2026). https://medicalxpress.com/news/2026-03-global-early-dengue.html

Implication: operational dengue systems exist, but the scan found no documented formal model
approval/validation workflow inside them. That gap is where DengueOps fits.

## 6. Positioning (draft)

Not claimed as novel: dengue forecasting accuracy, ML model families, rolling-origin evaluation, DM
tests, artifact hashing, AutoML itself.

Candidate contribution: an end-to-end **fail-closed, human-authorized governance layer for
public-health forecast model selection**, including governed AutoML with committed search evidence and
measured selection bias, a dataset contract that transfers across datasets of different shape, and
evidence that the governance blocks real defects (e.g. the OOF residual reconciliation defect caught on
real DGHS data). Contrast explicitly with autonomous search (2605.16238), tamper-evident provenance
(Atlas) and operational EWS (EWARS, InfoDengue).

## 7. Housekeeping found during the scan

The public GitHub repository `MeherabHS/dengueops-ai` is indexed with an older description
("simulation-based prototype ... synthetic data"). Update the repository description when the
checkpoint is pushed.
