"use client";

import { COMPLEXITY_LABEL, featureName, modelName } from "@/lib/model-labels";

type Dm = { pValue: number | null; meanDifference: number | null };
type Variant = {
  variantId: string; modelId: string; role: string; tuned: boolean; complexityClass: number; status: string; rank?: number;
  metrics: { meanAbsoluteError: number; weightedIntervalScore: number | null; coverage90: number | null } | null;
  behaviour?: { outbreakMae: number | null; quietMae: number | null; blockRanks: number[]; topThreeBlockShare: number };
};
type Family = { modelId: string; tuned: boolean; meanChosenInnerMae?: number | null; outerMae?: number | null; innerOuterGap?: number | null };
type Interpretation = {
  variantId: string; method: string; note?: string;
  importance?: Array<{ feature: string; maeIncreaseMean: number }>;
  rateRatios?: Array<{ feature: string; rateRatioPerSd: number }> | null;
};
export type AutomlSummary =
  | { status: "skipped"; reason: string }
  | {
      status: "complete";
      evidenceSha256: string;
      searchPolicy: { version: string; seed: number; trialsPerFamily: number; strategy: string };
      nestedPlan: { outerFoldCount: number; blocks: unknown[]; totalFolds: number };
      families: Family[];
      variants: Variant[];
      ranking: string[];
      significance: {
        winnerVersusBaselines: Array<{ variantId: string; dm: Dm; adjustedPValue?: number | null; holmAdjustedPValue?: number | null; winnerSignificantlyBetter: boolean }>;
        notSignificantlyWorseThanWinner: string[];
      };
      tuningEffect: Array<{ modelId: string; tunedMae: number; defaultMae: number; adjustedPValue?: number | null; holmAdjustedPValue?: number | null; verdict: string }>;
      evidenceCard: { phaseThreshold: number; simplestAdequateVariant: string; interpretability: Interpretation[] };
      proposal: { proposedVariant: string; simplestAdequateVariant: string; statement: string };
    };

const n = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));
const p = (v: number | null | undefined) => (v == null ? "—" : v < 0.001 ? "< 0.001" : v.toFixed(3));
const VERDICT: Record<string, string> = {
  tuning_significantly_better: "Improved",
  tuning_significantly_worse: "Worse",
  no_significant_difference: "No clear difference",
};
const th = "px-3 py-2.5 font-medium";
const num = "px-3 py-2.5 text-right tabular-nums";
const td = "px-3 py-2.5";

function Table({ caption, head, children }: { caption: string; head: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto card">
      <table className="min-w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border text-left text-xs text-secondary">{head}</thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

function SubHeading({ id, title, text }: { id: string; title: string; text: string }) {
  return (
    <div>
      <h3 id={id} className="text-base font-semibold text-primary">{title}</h3>
      <p className="mt-1 text-sm text-secondary">{text}</p>
    </div>
  );
}

export default function AutomlProposalSection({ automl, part = "tuning" }: { automl: AutomlSummary; part?: "tuning" | "drivers" }) {
  if (automl.status === "skipped") {
    return <p className="card p-4 text-sm text-secondary">The tuning search did not run because this dataset has too few weeks for held-out testing.</p>;
  }
  if (part === "drivers") {
    const items = automl.evidenceCard.interpretability.filter((item) => item.method !== "not_applicable");
    if (!items.length) return <p className="card p-5 text-sm text-secondary">The recommended model has no input features to explain (it forecasts from past counts alone).</p>;
    return (
      <section aria-label="What drives the forecast" className="grid gap-6">
        <p className="max-w-3xl text-sm text-secondary">What this shows: which inputs the model relies on most. Recent case counts usually dominate; climate and season add smaller effects.</p>
      {automl.evidenceCard.interpretability.filter((item) => item.method !== "not_applicable").map((item) => (
        <div key={item.variantId} className="grid gap-3">
          <SubHeading id={`drivers-${item.variantId}`} title={`What drives ${modelName(item.variantId)}?`} text="How much the error grows when each input is scrambled on held-out weeks. Larger means more important." />
          <div className="grid gap-4 card p-4 text-sm md:grid-cols-2">
            <ul className="grid gap-2">
              {(() => {
                const rows = item.importance?.slice(0, 8) ?? [];
                const max = Math.max(1, ...rows.map((r) => r.maeIncreaseMean));
                return rows.map((f) => (
                  <li key={f.feature} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                    <span className="text-primary">{featureName(f.feature)}</span>
                    <span className="tabular-nums text-secondary">+{n(f.maeIncreaseMean)}</span>
                    <span className="col-span-2 h-1.5 rounded-sm bg-surface-muted" aria-hidden="true">
                      <span className="block h-1.5 rounded-sm bg-accent" style={{ width: `${Math.max(2, (Math.max(0, f.maeIncreaseMean) / max) * 100)}%` }} />
                    </span>
                  </li>
                ));
              })()}
            </ul>
            {item.rateRatios ? (
              <div>
                <p className="text-xs text-secondary">Change in expected cases for a one-standard-deviation increase in each input.</p>
                <ul className="mt-2 grid gap-1.5">
                  {[...item.rateRatios].sort((a, b) => Math.abs(Math.log(b.rateRatioPerSd)) - Math.abs(Math.log(a.rateRatioPerSd))).slice(0, 8).map((r) => (
                    <li key={r.feature} className="flex justify-between gap-3"><span className="text-primary">{featureName(r.feature)}</span><span className="tabular-nums text-secondary">×{n(r.rateRatioPerSd, 2)}</span></li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      ))}
      </section>
    );
  }
  const byId = new Map(automl.variants.map((v) => [v.variantId, v]));
  const adequate = new Set(automl.significance.notSignificantlyWorseThanWinner);
  const top = automl.ranking.slice(0, 8).map((id) => byId.get(id)).filter((v): v is Variant => Boolean(v));
  const proposed = automl.proposal.proposedVariant;
  const simplest = automl.proposal.simplestAdequateVariant;
  const status = (v: Variant) => v.variantId === proposed ? "Recommended"
    : v.variantId === simplest ? "Simplest comparable"
    : adequate.has(v.variantId) ? "Comparable" : "Worse";

  return (
    <section aria-labelledby="automl-heading" className="grid gap-6">
      <div>
        <h2 id="automl-heading" className="text-lg font-semibold text-primary">Tuning search and held-out test</h2>
        <p className="mt-1 max-w-3xl text-sm text-secondary">
          What this shows: whether tuning made the models better, and whether the result holds on weeks the search never saw. Select a model on the Models tab to see its settings, or read <a href="/tuning" className="font-medium text-accent hover:underline">how tuning works</a>.{" "}
          Each model was tuned with {automl.searchPolicy.trialsPerFamily} settings (its default included) and then tested on {automl.nestedPlan.outerFoldCount} later weeks that the search never saw.
          The recommendation is the model with the lowest error on those weeks. {modelName(simplest)} is the simplest model with comparable accuracy.
        </p>
      </div>

      <div className="grid gap-3">
        <SubHeading id="baselines-heading" title="Does it beat simple rules?" text="A useful model must do better than simply repeating recent counts." />
        <Table caption="Recommended model compared with baseline rules" head={<tr><th className={th}>Baseline rule</th><th className={`${th} text-right`}>Baseline error</th><th className={`${th} text-right`}>Adjusted p-value</th><th className={th}>Result</th></tr>}>
          {automl.significance.winnerVersusBaselines.map((b) => (
            <tr key={b.variantId}>
              <td className={td}>{modelName(b.variantId)}</td><td className={num}>{n(byId.get(b.variantId)?.metrics?.meanAbsoluteError)}</td>
              <td className={num}>{p(b.adjustedPValue ?? b.holmAdjustedPValue ?? null)}</td>
              <td className={`${td} ${b.winnerSignificantlyBetter ? "text-success" : "text-secondary"}`}>{b.winnerSignificantlyBetter ? "Recommended model is better" : "No clear difference"}</td>
            </tr>
          ))}
        </Table>
      </div>

      <div className="grid gap-3">
        <SubHeading id="behaviour-heading" title="How the leading models behave" text={`Errors on held-out weeks, split into outbreak weeks (${n(automl.evidenceCard.phaseThreshold, 0)} cases or more) and quieter weeks, and each model's rank in each period of the test.`} />
        <Table caption="Behaviour of the leading models" head={<tr><th className={th}>Model</th><th className={th}>Complexity</th><th className={`${th} text-right`}>Mean abs. error</th><th className={`${th} text-right`}>Outbreak weeks</th><th className={`${th} text-right`}>Quieter weeks</th><th className={th}>Rank by period</th><th className={th}>Status</th></tr>}>
          {top.map((v) => (
            <tr key={v.variantId} className={v.variantId === proposed ? "bg-accent-soft" : undefined}>
              <td className={`${td} font-medium text-primary`}>{modelName(v.variantId)}</td>
              <td className={`${td} text-secondary`}>{COMPLEXITY_LABEL[v.complexityClass] ?? v.complexityClass}</td>
              <td className={num}>{n(v.metrics?.meanAbsoluteError)}</td>
              <td className={num}>{n(v.behaviour?.outbreakMae)}</td>
              <td className={num}>{n(v.behaviour?.quietMae)}</td>
              <td className={`${td} tabular-nums text-secondary`}>{v.behaviour?.blockRanks.join(", ")}</td>
              <td className={`${td} text-secondary`}>{status(v)}</td>
            </tr>
          ))}
        </Table>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-3">
          <SubHeading id="tuning-heading" title="Did tuning help?" text="Tuned settings compared with each model's defaults on the same held-out weeks." />
          <Table caption="Tuned compared with default settings" head={<tr><th className={th}>Model</th><th className={`${th} text-right`}>Default</th><th className={`${th} text-right`}>Tuned</th><th className={th}>Result</th></tr>}>
            {automl.tuningEffect.map((t) => (
              <tr key={t.modelId}><td className={td}>{modelName(t.modelId)}</td><td className={num}>{n(t.defaultMae)}</td><td className={num}>{n(t.tunedMae)}</td><td className={`${td} text-secondary`}>{VERDICT[t.verdict] ?? t.verdict}</td></tr>
            ))}
          </Table>
        </div>
        <div className="grid content-start gap-3">
          <SubHeading id="optimism-heading" title="Overfitting check" text="Error during tuning compared with error on unseen weeks. A large gap means tuning results were optimistic." />
          <Table caption="Tuning error compared with held-out error" head={<tr><th className={th}>Model</th><th className={`${th} text-right`}>During tuning</th><th className={`${th} text-right`}>Unseen weeks</th><th className={`${th} text-right`}>Gap</th></tr>}>
            {automl.families.filter((f) => f.tuned).map((f) => (
              <tr key={f.modelId}><td className={td}>{modelName(f.modelId)}</td><td className={num}>{n(f.meanChosenInnerMae)}</td><td className={num}>{n(f.outerMae)}</td><td className={num}>{n(f.innerOuterGap)}</td></tr>
            ))}
          </Table>
        </div>
      </div>

    </section>
  );
}
