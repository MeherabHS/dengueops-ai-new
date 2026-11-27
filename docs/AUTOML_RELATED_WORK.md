# AutoML for dengue forecasting: related work and design basis (Phase 3)

Searched 2026-11-27. Verification: "abstract/record" means the bibliographic record and abstract were
checked through the web, not the full text. Comparator for LLM-guided search: see `docs/RELATED_WORK.md`
(arXiv 2605.16238).

## 1. What exists

| Work | What it does | Relevance to DengueOps | Verification |
|------|--------------|------------------------|--------------|
| Shchur et al. 2023, *AutoGluon-TimeSeries: AutoML for Probabilistic Time Series Forecasting*, AutoML Conf., PMLR 224 ([arXiv 2308.05566](https://arxiv.org/abs/2308.05566), [PMLR](https://proceedings.mlr.press/v224/shchur23a.html)) | Ensembles statistical, ML and deep models; point and quantile forecasts; 29 datasets | State of the art for general time-series AutoML. It optimises accuracy automatically, with no human-approval step, and is not built for count data or governance | abstract/record |
| Sreedhara & Vanschoren 2024, *Can time series forecasting be automated? A benchmark and analysis* ([arXiv 2407.16445](https://arxiv.org/html/2407.16445v2)) | Benchmarks AutoGluon-TS and sktime on the Monash repository | Shows AutoML gains vary by dataset, which supports evaluating on several datasets (our E7) | abstract/record |
| Hyndman & Khandakar 2008, *Automatic Time Series Forecasting: the forecast Package for R*, JSS 27(3) ([JSS](https://www.jstatsoft.org/article/view/v027i03)) | auto.arima stepwise order search and automatic ETS | Classical "automatic forecasting"; supports SARIMAX order search *inside* the training window | abstract/record |
| Bergstra & Bengio 2012, *Random Search for Hyper-Parameter Optimization*, JMLR 13:281–305 ([JMLR](https://jmlr.org/papers/v13/bergstra12a.html)) | Random search beats grid search at equal budget; few hyperparameters matter | A **seeded random search** is a defensible, simple, reproducible search strategy and the required baseline for any smarter optimizer | abstract/record |
| Akiba et al. 2019, *Optuna* ([arXiv 1907.10902](https://arxiv.org/pdf/1907.10902)); [Optuna FAQ](https://optuna.readthedocs.io/en/v4.5.0/faq.html) | Define-by-run HPO with TPE; reproducible only with a seeded sampler, sequential execution and a deterministic objective | Possible later upgrade (TPE). Its reproducibility conditions match our evidence-hash rule | abstract/record + docs |
| Varma & Simon 2006, *Bias in error estimation when using cross-validation for model selection*, BMC Bioinformatics 7:91 ([PMC1397873](https://pmc.ncbi.nlm.nih.gov/articles/PMC1397873)) | Reporting the error of the tuned model on the tuning folds is optimistically biased; proposes nested CV | **Core justification for nested rolling-origin** (inner tuning, outer reporting) | abstract/record |
| Cawley & Talbot 2010, *On over-fitting in model selection and subsequent selection bias in performance evaluation*, JMLR 11:2079–2107 ([JMLR](https://www.jmlr.org/papers/v11/cawley10a.html)) | Over-fitting the selection criterion can be as large as the differences between algorithms | Same; also argues for low-variance criteria and bounded search budgets | abstract/record |
| Bergmeir, Hyndman & Koo 2018, CSDA 120:70–83 ([RePEc](https://ideas.repec.org/a/eee/csdana/v120y2018icp70-83.html)) | K-fold CV is valid for purely autoregressive models with uncorrelated errors | We still use rolling-origin, the conservative choice, because our models use exogenous lags and multi-step targets | abstract/record |
| Lindauer & Hutter 2020, *Best Practices for Scientific Research on NAS*, JMLR 21 ([JMLR](https://jmlr.org/papers/v21/20-056.html), [checklist](https://www.automl.org/nas_checklist.pdf)) | Release the search space, seeds and budget; compare against random search; repeat runs; report tuning effort | **Reporting checklist** for our search evidence | abstract/record |

### Dengue and infectious-disease specific

- No peer-reviewed **AutoML system for dengue** was found. Dengue papers tune models ad hoc, with grid search or TPE inside a single study:
  - Bangladesh early warning with tree models and HPO ([PMC12063067](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12063067/));
  - Singapore ML models ([arXiv 2407.00332](https://arxiv.org/pdf/2407.00332));
  - a reservoir-computing preprint using TPE ([arXiv 2607.11272](https://arxiv.org/pdf/2607.11272));
  - a scalecast-based pipeline ([project page](https://cirrolytix.github.io/aedesproject-uif/dengue_forecasting)), which is not peer reviewed.
- Closest infectious-disease systems:
  - an automated forecasting framework that picks the best model per scenario ([JMIR Public Health 2025](https://publichealth.jmir.org/2025/1/e59971));
  - **Mosqlimate**, an arbovirus model registry and data platform ([arXiv 2410.18945](https://arxiv.org/html/2410.18945v1));
  - dengue ensemble work finding that no single model is best across horizons and locations ([medRxiv 2024.10.22.24315925](https://medrxiv.org/content/10.1101/2024.10.22.24315925v1.full)).

## 2. Gap DengueOps fills

Existing AutoML systems optimise and adopt automatically. Dengue studies tune once inside a paper. None
combines all of the following:

- a policy-declared, hashed search space, budget and seed, fixed before the search;
- nested rolling-origin evaluation with the inner/outer gap reported;
- every trial committed as fingerprinted evidence;
- significance-tested comparison against the untuned defaults and naive baselines;
- **a person approving** the proposal inside an auditable decision workflow.

The novelty is the governance of the search, not a new optimizer.

## 3. Phase 3 design implications (all from the sources above)

1. **Search strategy:** a seeded random search (Bergstra & Bengio) over a small, declared space per model family. Random search is both the baseline and the method; TPE (Optuna) is a later, separately versioned option.
2. **Nested rolling-origin** (Varma & Simon; Cawley & Talbot):
   - inner folds select the configuration;
   - outer folds the search never saw report its performance;
   - the leaderboard shows the inner/outer gap;
   - the untuned e1 defaults are scored on the same outer folds, with a DM test to show whether tuning helped.
3. **Bounded budget:** a fixed number of trials per family, declared in policy, to limit selection over-fitting (Cawley & Talbot).
4. **Reproducibility** (Optuna FAQ; Lindauer & Hutter): fixed seed, sequential deterministic objective, model seeds fixed, and the search space, budget, seed and environment hashed into the evidence. The same seed must give the same evidence hash.
5. **Reporting checklist:**
   - search space;
   - budget;
   - seed;
   - trials run and failed;
   - runtime, recorded outside the hash;
   - comparison against random-search defaults;
   - repeated-seed sensitivity, as optional extra evidence.
6. **Output:** a proposal that enters the human decision workflow. No automatic adoption (guardrail 1).
