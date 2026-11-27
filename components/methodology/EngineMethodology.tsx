// Methodology content for the forecasting engine. Every statement here mirrors the governed configuration
// (config/engine/*, config/policy_manifest.json) and the committed real-data evidence
// (evidence/engine/dhaka_division_dghs_weekly_a1.json). Update both together.
import type { ReactNode } from "react";
import Link from "next/link";
import ArchitectureDiagram from "./ArchitectureDiagram";

function Section({ title, children, intro }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-xl font-semibold text-primary">{title}</h2>
      {intro ? <p className="max-w-3xl text-secondary">{intro}</p> : null}
      {children}
    </section>
  );
}

function Cards({ items, cols = 2 }: { items: Array<{ title: string; text: ReactNode }>; cols?: 2 | 3 }) {
  return (
    <ul className={`grid gap-3 ${cols === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
      {items.map((item) => (
        <li key={item.title} className="card p-5">
          <p className="font-semibold text-primary">{item.title}</p>
          <div className="mt-1.5 text-sm text-secondary">{item.text}</div>
        </li>
      ))}
    </ul>
  );
}

function Steps({ items }: { items: Array<{ title: string; text: ReactNode }> }) {
  return (
    <ol className="grid gap-3">
      {items.map((item, i) => (
        <li key={item.title} className="card grid grid-cols-[2rem_minmax(0,1fr)] gap-3 p-5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">{i + 1}</span>
          <div><p className="font-semibold text-primary">{item.title}</p><div className="mt-1 text-sm text-secondary">{item.text}</div></div>
        </li>
      ))}
    </ol>
  );
}

/* ---------------------------------------------------------------- Architecture */

export function Architecture() {
  return (
    <div className="grid gap-8">
      <Section title="System architecture" intro="DengueOps AI has three parts: a web app people use, a Python worker that does the analysis, and a governance engine that every analysis step runs under. Results move between them only as stored, fingerprinted evidence.">
        <div className="card p-4 sm:p-6"><ArchitectureDiagram /></div>
      </Section>
      <Section title="The parts, in order">
        <Steps items={[
          { title: "Upload", text: "An analyst uploads two CSV files in the Forecasting page: weekly dengue cases and weekly climate. The web app stores them and starts a job; it does not analyse anything itself." },
          { title: "Validation engine", text: "Checks the files: layout, dates, gaps, ranges and whether cases and climate line up, then checks the data against the dataset contract. A failed check stops here with a plain explanation." },
          { title: "Forecasting engine", text: "Thirteen candidate models forecast past weeks as if in real time, each using only data that existed then. Errors are compared and tested for significance." },
          { title: "AutoML search", text: "Each tunable model gets a fixed number of setting combinations, tuned on earlier weeks and tested on later weeks it never saw. The result is a proposal." },
          { title: "A person decides", text: "A signed-in public-health officer reviews the evidence and approves the proposal or an alternative. Nothing is adopted automatically." },
          { title: "Forecast and monitoring", text: "The approved model issues exactly one forecast with its ranges. When newer data arrive, the forecast is scored, revisions to past weeks are listed and input drift is described." },
        ]} />
      </Section>
      <Section title="Technology">
        <Cards cols={3} items={[
          { title: "Web app", text: "Next.js and React with TypeScript. Server routes check every stored record before showing it. Sign-in uses signed session cookies." },
          { title: "Analytics worker", text: "Python 3.12 with pandas, scikit-learn and statsmodels, pinned in a lock file so results can be reproduced." },
          { title: "Storage", text: "Plain files: each result is a JSON record written once, named by its fingerprint, with a verified pointer to the latest one." },
        ]} />
      </Section>
    </div>
  );
}

/* ---------------------------------------------------------------- Validation engine */

export function ValidationEngine() {
  return (
    <div className="grid gap-8">
      <Section title="What the validation engine does" intro="It decides whether an upload can be trusted for forecasting, and then whether a model's results can be trusted. Every rule it applies comes from the governed dataset contract, not from code. It works in three layers; each must pass before the next runs.">
        <Steps items={[
          { title: "File and column check", text: (
            <ul className="grid list-disc gap-1 pl-5">
              <li>The files are readable UTF-8 CSV; byte-order marks and Windows line endings are normalized and the normalized copy is fingerprinted.</li>
              <li>Every column the contract maps is present: the date column, the case count, the place column, period labels and climate inputs. The upload screen lists them from the same contract.</li>
              <li>Rows are kept or rejected by the contract&apos;s place rule (all rows must be the place, or only that place&apos;s rows are selected) and any declared filters.</li>
            </ul>
          ) },
          { title: "Dataset contract check", text: (
            <>
              <p>The dataset contract is a small, versioned rule file that describes what the engine expects: the target column, weekly or monthly data, the forecast horizon (2 weeks), the place, the inputs and how far back each may look. The contract itself is checked first (schema, fingerprint, season length matching the frequency, horizon shorter than a season).</p>
              <p className="mt-2">The data must then match it: dates in order without duplicates or gaps (7-day steps, or consecutive months), period labels in range (weeks 1–53, so years with a 53rd week are handled), whole non-negative counts, no missing climate values, and climate inside the declared physical ranges (for example humidity 0–100%). Every problem is reported in plain language. The cleaned data receive their own fingerprint, so every later result names exactly which data it used.</p>
            </>
          ) },
          { title: "Leakage-safe test plan", text: (
            <p>Before any model runs, the engine fixes one test plan for all models. Each test week is forecast from an &ldquo;origin&rdquo; week, using only data up to that origin. Training starts after the contract&apos;s minimum history (104 weeks, two seasons, for Dhaka) and moves forward one period at a time; the plan must give at least the contract&apos;s minimum number of test periods (10). Too little history is refused at upload, with the number needed. Inputs are built only from earlier weeks, so a model can never see the week it is forecasting.</p>
          ) },
        ]} />
      </Section>
      <Section title="How models are then validated">
        <Cards items={[
          { title: "Same test for every model", text: "All 13 models forecast the same test weeks under the same plan, so their errors are directly comparable." },
          { title: "Honest errors", text: "Average error (MAE), large-miss error (RMSE), the interval score (WIS) and how often the 50% and 90% ranges contained the real count." },
          { title: "Ranges from real mistakes", text: "A forecast's range comes from the model's own earlier test errors (at least 20 of them), not from an assumed distribution." },
          { title: "Is the difference real?", text: "Each model is compared with the best one using the Diebold–Mariano test with the Harvey–Leybourne–Newbold small-sample correction, and p-values are Holm-adjusted for the many comparisons. If the best model is not clearly better, the app says so." },
        ]} />
        <p className="text-sm text-secondary">Every check result is saved as a validation record with its fingerprint. The forecasting step refuses data whose record is missing or does not match.</p>
      </Section>
    </div>
  );
}

/* ---------------------------------------------------------------- Governance engine */

export function GovernanceEngine() {
  return (
    <div className="grid gap-8">
      <Section title="What the governance engine does" intro="It makes sure that every forecast can be traced, reproduced and justified, and that nothing happens without a person's approval. It is not one program but a set of rules enforced at every step.">
        <Cards items={[
          { title: "Rules are data, not code", text: "Thresholds, model lists, search settings and decision rules live in versioned JSON policy files. A rule is never edited in place: a change is a new version, and older results keep the version they used." },
          { title: "Every rule file is fingerprinted", text: "A policy manifest lists every rule file with its SHA-256 fingerprint. The manifest's own fingerprint is pinned in the Python and TypeScript code, so changing one byte of any rule is detected." },
          { title: "Fail-closed", text: "If a rule file or record is missing, fails its schema, or does not match its fingerprint, the step stops with an explanation. There is no silent fallback to a default." },
          { title: "Write once, verify on read", text: "Every result (validation record, assessment, decision, forecast, outcome) is written once and never overwritten. Each names the fingerprints of the records it depends on, and is re-verified whenever it is read." },
          { title: "A person approves", text: "The AutoML result is only a proposal. A signed-in officer approves the proposal or an alternative; each approval issues exactly one forecast and is recorded permanently." },
          { title: "Claims need a validated method", text: "A scientific-basis registry classifies every method. Only validated methods may support claims; for example, bed-demand and bed-deficit figures are marked as having no validated method, so forecasts never produce them." },
        ]} />
      </Section>
      <Section title="How a step is governed">
        <Steps items={[
          { title: "Resolve the rules", text: "The step asks the manifest for the exact policy version it needs; the manifest's fingerprint is checked first." },
          { title: "Verify them", text: "The policy file is checked against its schema and its fingerprint. Any mismatch stops the step." },
          { title: "Verify the inputs", text: "Upstream records (for example the validation record and the assessment) are re-read and their fingerprints checked." },
          { title: "Run and record", text: "The step runs, and its result is written once with its own fingerprint and links to everything it used." },
        ]} />
      </Section>
      <Section title="Guardrails, enforced by tests" intro="Four guardrails are written as executable tests. Each test was checked to fail when the guardrail is deliberately broken.">
        <Cards items={[
          { title: "1. Nothing is adopted automatically", text: "AutoML proposes; a person approves." },
          { title: "2. Everything is recorded once", text: "Every tuning attempt and decision is saved once and fingerprinted." },
          { title: "3. Frozen rules stay frozen", text: "Earlier policies and the synthetic workflow stay byte-identical; new features get new versions." },
          { title: "4. No feature without data", text: "A capability waits until real data exist for it (for example, mosquito image classification waits for labelled images)." },
        ]} />
      </Section>
      <Section title="Nothing in the engine is hardcoded" intro="An audit (November 2026) listed the settings that were still fixed in code. Each now lives in a new, fingerprinted version of a rule file, and the code reads it:">
        <ul className="card grid list-disc gap-2 p-5 pl-9 text-sm text-secondary">
          <li><strong className="text-primary">Upload rules</strong> (columns, calendar with weeks 1–53, place, value ranges, minimum history) come from dataset contract dc-v2.</li>
          <li><strong className="text-primary">Ranking and significance</strong> (ranking metrics, the test, the loss and the multiple-comparison correction) come from model registry e2; the tuning selection metric comes from search policy a2.</li>
          <li><strong className="text-primary">Minimum test periods and reported coverage levels</strong> come from the contract.</li>
          <li><strong className="text-primary">The decision policy</strong> now has a schema, and every field (allowed decisions, acknowledgement, one forecast per decision, interval method, place) is enforced.</li>
          <li><strong className="text-primary">No place or data source is named in engine code</strong>; the deployment is inferred from the governed deployment profile.</li>
        </ul>
        <Cards cols={3} items={[
          { title: "Proof: identical results", text: "Running the old and the new rule versions side by side gives identical data, model results and AutoML results on the real Dhaka series and on OpenDengue." },
          { title: "Proof: transfer without code", text: "A test runs a different place, a monthly calendar and different column names through the engine with only a new contract." },
          { title: "Proof: tests guard it", text: "Tests fail if a place name or a former fixed value reappears in engine code, or if a rule file names a method that is not implemented." },
        ]} />
        <p className="text-sm text-secondary">Two limits are deliberate. A rule file can only choose among methods the code implements and that are validated, so an unknown method stops the system rather than being guessed. The archived prototype workflow stays bound to its original deployment, because its frozen policies must not change.</p>
      </Section>
    </div>
  );
}

/* ---------------------------------------------------------------- Data and models */

const FAMILIES = [
  { family: "Baselines", models: "Same as last week · Recent 4-week average · Same week last year", why: "The yardsticks. A model is only useful if it beats all three." },
  { family: "Linear and count regression", models: "Ridge · Elastic net · Poisson regression · Negative binomial regression", why: "Simple, explainable effects of each input." },
  { family: "Additive and time-series", models: "Poisson spline model · Seasonal time-series model (SARIMAX)", why: "Smooth non-linear effects; classical seasonal dynamics." },
  { family: "Tree ensembles", models: "Random forest · Extra trees · Gradient boosting · Histogram gradient boosting", why: "Flexible interactions between inputs." },
];

export function DataAndModels() {
  return (
    <div className="grid gap-8">
      <Section title="Data">
        <Cards items={[
          { title: "Weekly hospitalized dengue cases", text: "Dhaka Division, compiled by the project owner from Directorate General of Health Services (DGHS) reports. The current real series has 249 weeks." },
          { title: "Weekly climate", text: "Rainfall, average temperature and humidity for the same weeks, from NASA POWER, aggregated over 7 days." },
          { title: "A second dataset, to test generality", text: "OpenDengue (version 1.3, CC-BY 4.0) monthly national counts for Bangladesh. Every engine change must work on both datasets; a change that helps one and breaks the other is rejected." },
          { title: "What is not used", text: "No patient-level or personal data. Hospital bed and supply figures in the planning demonstration are synthetic." },
        ]} />
      </Section>
      <Section title="Inputs each model sees" intro="All inputs are derived from the dataset contract, so another contract (for example monthly data) changes them without code changes. For Dhaka weekly data, forecasting two weeks ahead:">
        <Cards cols={3} items={[
          { title: "Recent cases", text: "Cases in the latest week and the three weeks before, and the 8-week average. Counts enter on a log scale so that outbreak peaks do not dominate." },
          { title: "Season", text: "Two smooth yearly waves (sine and cosine terms) that let models learn the dengue season." },
          { title: "Climate", text: "Rainfall and temperature in the latest week and 4 and 8 weeks earlier; humidity in the latest week and 4 weeks earlier, reflecting mosquito breeding and virus development delays." },
        ]} />
      </Section>
      <Section title="The 13 candidate models" intro="Models are listed in a versioned registry with their default settings. Count models predict counts directly; the others work on log-scaled counts and convert back, so no model can forecast a negative number of cases.">
        <div className="card overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs text-secondary"><tr><th className="px-4 py-3 font-medium">Family</th><th className="px-4 py-3 font-medium">Models</th><th className="px-4 py-3 font-medium">Why it is included</th></tr></thead>
            <tbody className="divide-y divide-border">
              {FAMILIES.map((f) => (
                <tr key={f.family} className="align-top"><td className="px-4 py-3 font-medium text-primary">{f.family}</td><td className="px-4 py-3 text-secondary">{f.models}</td><td className="px-4 py-3 text-secondary">{f.why}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-secondary">The settings each model can be tuned over are listed on the <Link href="/tuning#models" className="font-medium text-accent hover:underline">Tuning page</Link>.</p>
      </Section>
    </div>
  );
}

/* ---------------------------------------------------------------- Testing and results */

const RESULTS = [
  { model: "Gradient boosting, tuned (proposed)", mae: 218, note: "lowest average error" },
  { model: "Random forest, tuned", mae: 228, note: "not significantly worse" },
  { model: "Poisson regression", mae: 233, note: "not significantly worse; the simplest such model" },
  { model: "Seasonal time-series (SARIMAX)", mae: 256, note: "not significantly worse" },
  { model: "Same as last week (baseline)", mae: 359, note: "worse in the baseline test (p = 0.023)" },
  { model: "Same week last year (baseline)", mae: 594, note: "worse in the baseline test (p = 0.018)" },
  { model: "Recent 4-week average (baseline)", mae: 595, note: "worse in both tests (p ≤ 0.008)" },
];

export function TestingAndResults() {
  return (
    <div className="grid gap-8">
      <Section title="How models are tested" intro="Testing imitates real use: each week is forecast using only what was known at the time, and tuning never sees the weeks used to judge it.">
        <Steps items={[
          { title: "Rolling-origin backtest", text: "Starting after 104 weeks of history, every model forecasts two weeks ahead, the origin moves forward one week, and models are refitted. On the real Dhaka data this gives 134 test weeks." },
          { title: "Nested tuning", text: "The later 107 test weeks are split into 4 consecutive periods. For each period, 10 setting combinations per model (the default first, fixed random seed 20261127) are scored on the 13 tuning points before it, and only the winner forecasts the period. Reported results come from these unseen weeks." },
          { title: "Significance", text: "Two tests at the 5% level (Diebold–Mariano with small-sample correction, Holm-adjusted): the best model against the three baselines, and the best model against every other variant. Models not significantly worse than the best are reported as a group, with the simplest of them highlighted." },
          { title: "Interpretability", text: "Permutation importance (10 repeats) shows which inputs each model relies on; for regression models, effects can be read as rate ratios." },
        ]} />
      </Section>
      <Section title="Results on real Dhaka data" intro="107 unseen test weeks; an average week had about 1,247 hospitalized cases.">
        <div className="card overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <caption className="sr-only">Average error by model on unseen weeks</caption>
            <thead className="border-b border-border text-xs text-secondary"><tr><th className="px-4 py-3 font-medium">Model</th><th className="px-4 py-3 text-right font-medium">Average error (cases/week)</th><th className="px-4 py-3 font-medium">Compared with the best</th></tr></thead>
            <tbody className="divide-y divide-border">
              {RESULTS.map((r) => (
                <tr key={r.model}><td className="px-4 py-3 text-primary">{r.model}</td><td className="px-4 py-3 text-right tabular-nums text-primary">{r.mae}</td><td className="px-4 py-3 text-secondary">{r.note}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <Cards cols={3} items={[
          { title: "Beats the simple rules", text: "Tested against the three baselines (Holm-adjusted across those three), the proposed model is significantly better than each (adjusted p ≤ 0.023), with 39% less error than repeating last week." },
          { title: "But not a clear single winner", text: "When all 21 variants are compared at once, the stricter adjustment finds 20 not significantly worse, including two baselines. The evidence against “same as last week” is therefore moderate. That is why a person chooses, and why the app points out the simplest adequate model (Poisson regression)." },
          { title: "Ranges slightly narrow", text: "The 90% range held the real count in 81% of unseen weeks, so ranges are somewhat too narrow, which the app reports with each assessment." },
        ]} />
        <p className="text-sm text-secondary">One retrospective check: with data cut four weeks earlier, the approved model forecast 4,822 cases for the week of 21 September 2026; DGHS later reported 4,698 (off by 124, inside the 90% range). One week is an illustration, not proof; forward-looking (prospective) testing is the next step.</p>
      </Section>
    </div>
  );
}

/* ---------------------------------------------------------------- Limitations */

export function EngineLimitations() {
  return (
    <div className="grid gap-8">
      <Section title="Limitations">
        <Cards items={[
          { title: "Retrospective evidence", text: "Results come from replaying past data as if in real time. Prospective testing, forecasting weeks before they happen, has only started." },
          { title: "Reported hospitalizations only", text: "DGHS counts hospitalized cases reported by hospitals. Mild cases, reporting delays and later corrections are not modelled; monitoring lists revisions when they appear." },
          { title: "One place, one horizon", text: "The governed contract covers Dhaka Division, two weeks ahead. Other places or horizons need their own contract and their own evidence." },
          { title: "Ranges are approximate", text: "Ranges come from past errors and held 81% of the time at the 90% level. They do not cover changes the past has not shown, such as a new serotype." },
          { title: "Climate is broad", text: "Weekly climate is a division-level average; it cannot capture local water storage or neighbourhood conditions." },
          { title: "No planning directives", text: "Forecasts do not produce bed-demand, bed-deficit or supply instructions; no validated method exists for that here. The planning page is a synthetic demonstration." },
        ]} />
      </Section>
      <Section title="How it should be used">
        <Cards items={[
          { title: "Advisory, not diagnostic", text: "Forecasts support planning discussions. They are not clinical guidance and do not replace epidemiological judgement." },
          { title: "People stay in charge", text: "The system proposes; qualified public-health staff decide. Every decision is recorded with the evidence it was based on." },
        ]} />
        <p className="text-sm text-secondary">See the <Link href="/assumptions" className="font-medium text-accent hover:underline">assumptions</Link> and the <Link href="/ethics" className="font-medium text-accent hover:underline">ethics statement</Link>.</p>
      </Section>
    </div>
  );
}
