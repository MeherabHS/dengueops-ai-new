import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import PageTabs from "@/components/layout/PageTabs";
import { loadTuningSpec, type TuningSpec } from "@/lib/runtime/engine-assessment";
import { COMPLEXITY_LABEL, MODEL_DESCRIPTION, PARAM_INFO, ROLE_LABEL, formatParamValue, formatRange, modelName, paramLabel } from "@/lib/model-labels";

export const metadata: Metadata = { title: "Tuning", description: "How DengueOps AI tunes its forecasting models: every hyperparameter, the ranges searched and how tuning is kept honest." };
export const dynamic = "force-dynamic";

const GUIDANCE = [
  { title: "Test on weeks the search never saw", text: "Settings are chosen on earlier weeks and judged on later ones. Scoring the winner on the weeks used to choose it makes results look better than they are (Varma & Simon 2006; Cawley & Talbot 2010)." },
  { title: "Use a fixed, modest budget", text: "Trying more combinations raises the chance of a lucky winner. A fixed number of trials per model, declared in advance, limits that effect." },
  { title: "Random search, default first", text: "Random combinations cover wide ranges more efficiently than a grid (Bergstra & Bengio 2012). Including the default setting guarantees the search can only match or improve on it during selection." },
  { title: "Compare against defaults and simple rules", text: "Tuning only counts if the tuned model beats its own defaults and naive rules on unseen weeks, by a statistically clear margin." },
  { title: "Keep it reproducible", text: "A fixed random seed and a frozen, versioned search policy mean anyone can rerun the search and get the same results." },
];

function Overview({ spec }: { spec: TuningSpec }) {
  const tuned = spec.models.filter((m) => m.space).length;
  return (
    <div className="grid gap-8">
      <section className="card grid gap-3 p-6">
        <h2 className="text-lg font-semibold text-primary">In short</h2>
        <p className="text-secondary">
          Every model has settings that control how it learns, called hyperparameters: for example how deep a decision tree may grow or how strongly a regression is smoothed.
          The tuning search (AutoML) tries <strong className="text-primary">{spec.trialsPerFamily} combinations</strong> for each of the <strong className="text-primary">{tuned} tunable models</strong>, starting with the default,
          picks the best on earlier weeks, and then measures it on later weeks it never saw. The result is a proposal: a person still approves the model.
        </p>
      </section>
      <section className="grid gap-3">
        <h2 className="text-lg font-semibold text-primary">How one search runs</h2>
        <ol className="grid gap-3 md:grid-cols-2">
          <li className="card p-5"><p className="font-semibold text-primary">1. Split the test into {spec.nested.outer_blocks} periods</p><p className="mt-1 text-sm text-secondary">The later weeks of the data are divided into {spec.nested.outer_blocks} consecutive test periods.</p></li>
          <li className="card p-5"><p className="font-semibold text-primary">2. Tune on earlier weeks only</p><p className="mt-1 text-sm text-secondary">For each period, the {spec.trialsPerFamily} combinations are scored on the {spec.nested.inner_window_folds} weeks just before it (every {spec.nested.inner_step === 1 ? "week" : `${spec.nested.inner_step}nd week`}), using only data available at the time.</p></li>
          <li className="card p-5"><p className="font-semibold text-primary">3. Test the winner on the period</p><p className="mt-1 text-sm text-secondary">The best combination then forecasts the test period. These unseen-week results are the ones reported.</p></li>
          <li className="card p-5"><p className="font-semibold text-primary">4. Compare honestly</p><p className="mt-1 text-sm text-secondary">Tuned versus default, tuned versus simple rules, and the gap between tuning-time and unseen-week error are all reported.</p></li>
        </ol>
        <p className="text-sm text-secondary">Search policy {spec.searchPolicyVersion} · model registry {spec.registryVersion} · random seed {spec.seed}</p>
      </section>
    </div>
  );
}

function Models({ spec }: { spec: TuningSpec }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {spec.models.map((m) => (
        <section key={m.modelId} className="card grid content-start gap-3 p-5" aria-labelledby={`model-${m.modelId}`}>
          <div>
            <h2 id={`model-${m.modelId}`} className="font-semibold text-primary">{modelName(m.modelId)}</h2>
            <p className="text-xs text-secondary">{ROLE_LABEL[m.role] ?? m.role} · {COMPLEXITY_LABEL[m.complexityClass] ?? ""}</p>
            <p className="mt-2 text-sm text-secondary">{MODEL_DESCRIPTION[m.modelId] ?? ""}</p>
          </div>
          {m.space ? (
            <ul className="divide-y divide-border rounded-xl ring-1 ring-border">
              {Object.entries(m.space).map(([name, range]) => (
                <li key={name} className="grid gap-1 p-3 text-sm">
                  <p className="font-medium text-primary">{paramLabel(name)} <code className="text-xs text-muted">{name}</code></p>
                  <p className="text-xs text-secondary">{PARAM_INFO[name]?.meaning}</p>
                  <p className="text-xs text-secondary">Searched: <span className="tabular-nums text-primary">{formatRange(range)}</span> · Default: <span className="tabular-nums text-primary">{formatParamValue(m.defaults[name])}</span></p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl bg-surface-muted p-3 text-sm text-secondary">
              {m.role === "naive_baseline" ? "A fixed rule with no settings. It is the yardstick the other models must beat." : "No settings are tuned: its parameters are estimated directly from the data."}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

function Guidance() {
  return (
    <div className="grid gap-6">
      <ol className="grid gap-3">
        {GUIDANCE.map((g, i) => (
          <li key={g.title} className="card p-5"><p className="font-semibold text-primary">{i + 1}. {g.title}</p><p className="mt-1 text-sm text-secondary">{g.text}</p></li>
        ))}
      </ol>
      <section className="card grid gap-2 p-5 text-sm text-secondary">
        <h2 className="font-semibold text-primary">Changing the settings</h2>
        <p>The app shows tuning settings but never edits them. Ranges, the number of trials and the seed live in a frozen, versioned search policy. A change is made by adding a new policy version in the project repository (for example <code className="text-xs">config/engine/search_policy_a2.json</code>), which is reviewed, fingerprinted and then used for new assessments. Earlier assessments keep the version they were run with, so their results stay reproducible.</p>
      </section>
    </div>
  );
}

export default async function TuningPage() {
  let spec: TuningSpec | null = null;
  try { spec = await loadTuningSpec(process.cwd()); } catch { spec = null; }
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Tuning" description="How the AutoML search tunes each forecasting model, which settings exist, and how tuning is kept honest." />
      {spec ? (
        <PageTabs label="Tuning sections" sections={[
          { id: "overview", label: "How it works", content: <Overview spec={spec} /> },
          { id: "models", label: "Models and settings", content: <Models spec={spec} /> },
          { id: "guidance", label: "Tuning it right", content: <Guidance /> },
        ]} />
      ) : (
        <p className="card p-5 text-secondary">The tuning settings could not be verified, so they are not shown. See the <Link href="/methodology" className="font-medium text-accent hover:underline">methodology</Link>.</p>
      )}
    </div>
  );
}
