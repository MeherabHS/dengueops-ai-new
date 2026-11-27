"use client";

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
        winnerVersusBaselines: Array<{ variantId: string; dm: Dm; holmAdjustedPValue: number | null; winnerSignificantlyBetter: boolean }>;
        notSignificantlyWorseThanWinner: string[];
      };
      tuningEffect: Array<{ modelId: string; tunedMae: number; defaultMae: number; holmAdjustedPValue: number | null; verdict: string }>;
      evidenceCard: { phaseThreshold: number; simplestAdequateVariant: string; interpretability: Interpretation[] };
      proposal: { proposedVariant: string; simplestAdequateVariant: string; statement: string };
    };

const n = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));
const p = (v: number | null | undefined) => (v == null ? "—" : v < 0.001 ? "<0.001" : v.toFixed(3));
const VERDICT: Record<string, string> = {
  tuning_significantly_better: "Tuning helped (significant)",
  tuning_significantly_worse: "Tuning hurt (significant)",
  no_significant_difference: "No significant difference",
};
const COMPLEXITY = ["Naive", "Linear / GLM", "Additive or state-space", "Tree ensemble"];
const th = "px-3 py-2";
const num = "px-3 py-2 text-right tabular-nums";

export default function AutomlProposalSection({ automl }: { automl: AutomlSummary }) {
  if (automl.status === "skipped") {
    return <p className="rounded-xl border border-border bg-surface p-4 text-sm text-secondary">Governed AutoML search was not run: {automl.reason}</p>;
  }
  const byId = new Map(automl.variants.map((v) => [v.variantId, v]));
  const adequate = new Set(automl.significance.notSignificantlyWorseThanWinner);
  const top = automl.ranking.slice(0, 8).map((id) => byId.get(id)).filter((v): v is Variant => Boolean(v));
  const status = (v: Variant) => v.variantId === automl.proposal.proposedVariant ? "Proposed"
    : v.variantId === automl.proposal.simplestAdequateVariant ? "Simplest adequate"
    : adequate.has(v.variantId) ? "Not significantly worse" : "Significantly worse";
  return (
    <section className="space-y-4" aria-labelledby="automl-heading">
      <div className="rounded-xl border border-accent/30 bg-accent/5 p-5">
        <h3 id="automl-heading" className="text-lg font-bold text-primary">Governed AutoML proposal</h3>
        <p className="mt-2 font-medium text-primary">{automl.proposal.statement}</p>
        <p className="mt-2 text-xs text-secondary">
          Search policy {automl.searchPolicy.version}: seeded random search, {automl.searchPolicy.trialsPerFamily} trials per model family (registry default first), seed {automl.searchPolicy.seed}.
          Nested evaluation: {automl.nestedPlan.outerFoldCount} outer folds in {automl.nestedPlan.blocks.length} blocks; each block is tuned only on earlier folds.
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="min-w-full text-sm">
          <caption className="px-3 pt-3 text-left font-semibold text-primary">Does the proposal beat the naive baselines?</caption>
          <thead className="text-left text-xs uppercase tracking-wider text-secondary">
            <tr><th className={th}>Baseline</th><th className={num}>Baseline MAE</th><th className={num}>DM p</th><th className={num}>Holm p</th><th className={th}>Result</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {automl.significance.winnerVersusBaselines.map((b) => (
              <tr key={b.variantId}>
                <td className={th}>{b.variantId}</td><td className={num}>{n(byId.get(b.variantId)?.metrics?.meanAbsoluteError)}</td>
                <td className={num}>{p(b.dm.pValue)}</td><td className={num}>{p(b.holmAdjustedPValue)}</td>
                <td className={th}>{b.winnerSignificantlyBetter ? "Proposal significantly better" : "Not significantly different"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="min-w-full text-sm">
          <caption className="px-3 pt-3 text-left font-semibold text-primary">Operator evidence card (outer folds the search never saw)</caption>
          <thead className="text-left text-xs uppercase tracking-wider text-secondary">
            <tr><th className={th}>#</th><th className={th}>Variant</th><th className={th}>Complexity</th><th className={num}>MAE</th><th className={num}>Outbreak-week MAE</th><th className={num}>Quiet-week MAE</th><th className={th}>Rank per block</th><th className={th}>Status</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {top.map((v) => (
              <tr key={v.variantId} className={v.variantId === automl.proposal.proposedVariant ? "bg-accent/5" : undefined}>
                <td className={th}>{v.rank}</td><td className={`${th} font-medium text-primary`}>{v.variantId}</td>
                <td className={th}>{COMPLEXITY[v.complexityClass] ?? v.complexityClass}</td><td className={num}>{n(v.metrics?.meanAbsoluteError)}</td>
                <td className={num}>{n(v.behaviour?.outbreakMae)}</td><td className={num}>{n(v.behaviour?.quietMae)}</td>
                <td className={`${th} tabular-nums text-secondary`}>{v.behaviour?.blockRanks.join(" · ")}</td><td className={`${th} text-secondary`}>{status(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-3 pb-3 text-xs text-secondary">
          Outbreak weeks: observed target at or above {n(automl.evidenceCard.phaseThreshold, 0)} (declared quantile). Simplest adequate model: {automl.proposal.simplestAdequateVariant}. This is an advisory parsimony flag and is never applied automatically.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="min-w-full text-sm">
            <caption className="px-3 pt-3 text-left font-semibold text-primary">Did tuning help? (tuned vs registry default)</caption>
            <thead className="text-left text-xs uppercase tracking-wider text-secondary"><tr><th className={th}>Family</th><th className={num}>Default</th><th className={num}>Tuned</th><th className={num}>Holm p</th><th className={th}>Verdict</th></tr></thead>
            <tbody className="divide-y divide-border">
              {automl.tuningEffect.map((t) => (
                <tr key={t.modelId}><td className={th}>{t.modelId}</td><td className={num}>{n(t.defaultMae)}</td><td className={num}>{n(t.tunedMae)}</td><td className={num}>{p(t.holmAdjustedPValue)}</td><td className={`${th} text-secondary`}>{VERDICT[t.verdict] ?? t.verdict}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="min-w-full text-sm">
            <caption className="px-3 pt-3 text-left font-semibold text-primary">Selection optimism (inner vs outer error)</caption>
            <thead className="text-left text-xs uppercase tracking-wider text-secondary"><tr><th className={th}>Family</th><th className={num}>Inner MAE</th><th className={num}>Outer MAE</th><th className={num}>Gap</th></tr></thead>
            <tbody className="divide-y divide-border">
              {automl.families.filter((f) => f.tuned).map((f) => (
                <tr key={f.modelId}><td className={th}>{f.modelId}</td><td className={num}>{n(f.meanChosenInnerMae)}</td><td className={num}>{n(f.outerMae)}</td><td className={num}>{n(f.innerOuterGap)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {automl.evidenceCard.interpretability.map((item) => (
        <div key={item.variantId} className="rounded-xl border border-border bg-surface p-4 text-sm">
          <p className="font-semibold text-primary">What drives {item.variantId}?</p>
          {item.method === "not_applicable" ? <p className="mt-1 text-secondary">{item.note}</p> : (
            <div className="mt-2 grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-xs text-secondary">Permutation importance on held-out folds: increase in MAE when the feature is shuffled.</p>
                <ul className="mt-2 space-y-1">
                  {item.importance?.slice(0, 8).map((f) => (
                    <li key={f.feature} className="flex justify-between gap-3"><span>{f.feature}</span><span className="tabular-nums text-secondary">+{n(f.maeIncreaseMean)}</span></li>
                  ))}
                </ul>
              </div>
              {item.rateRatios ? (
                <div>
                  <p className="text-xs text-secondary">Rate ratio per 1 standard deviation increase (multiplicative change in expected cases).</p>
                  <ul className="mt-2 space-y-1">
                    {[...item.rateRatios].sort((a, b) => Math.abs(Math.log(b.rateRatioPerSd)) - Math.abs(Math.log(a.rateRatioPerSd))).slice(0, 8).map((r) => (
                      <li key={r.feature} className="flex justify-between gap-3"><span>{r.feature}</span><span className="tabular-nums text-secondary">×{n(r.rateRatioPerSd, 2)}</span></li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ))}
      <p className="font-mono text-xs break-all text-secondary">AutoML evidence SHA-256: {automl.evidenceSha256}</p>
    </section>
  );
}
