"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AutomlProposalSection, { type AutomlSummary } from "./AutomlProposalSection";
import EngineDecisionPanel, { EngineForecastCard, type EngineDecision, type EngineForecast } from "./EngineDecisionPanel";
import { modelName, ROLE_LABEL } from "@/lib/model-labels";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { BacktestChart, ErrorBarChart, type ChartSeries } from "./EngineCharts";
import ModelDetailCard from "./ModelDetailCard";
import type { TuningSpec } from "@/lib/runtime/engine-assessment";

type Metrics = { meanAbsoluteError: number; rootMeanSquaredError: number; weightedIntervalScore: number | null; coverage50: number | null; coverage90: number | null; foldCount: number };
type Candidate = { modelId: string; role: string; targetTreatment: string; status: string; rank?: number; metrics: Metrics | null; failureReasons: Record<string, number>; beatsEveryBaseline?: boolean; negativeRawPredictionCount?: number };
const MULTIPLICITY: Record<string, string> = { holm: "Holm", bonferroni: "Bonferroni" };
const METRIC: Record<string, string> = { mean_absolute_error: "average error", root_mean_squared_error: "large-miss error (RMSE)" };
type Comparison = { modelId: string; adjustedPValue?: number | null; holmAdjustedPValue?: number | null; winnerSignificantlyBetter: boolean; winnerFoldWins: number; winnerFoldLosses: number };
type Evidence = {
  evidenceSha256: string;
  contract: { id: string; version: string };
  registry: { version: string };
  dataset: { rows: number; firstPeriod: string; lastPeriod: string };
  foldPlan: { foldCount: number; horizonPeriods: number };
  candidates: Candidate[];
  ranking: string[];
  significance: { winner: string | null; level: number; multiplicity?: string; loss?: string; rankingMetrics?: string[]; comparisons: Comparison[]; notSignificantlyWorseThanWinner: string[]; summaryNote?: string };
  recommendation: { technicalWinner: string | null; statement?: string; winnerSignificantlyBetterThanRunnerUp?: boolean };
  chart?: ChartSeries;
};
type ListItem = { engineAssessmentId: string; committedAt: string; contract: { id: string }; technicalWinner: string | null };

const fmt = (value: number | null | undefined, digits = 1) => (value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const pct = (value: number | null | undefined) => (value == null ? "—" : `${Math.round(value * 100)}%`);
type Tab = "summary" | "models" | "tuning" | "drivers" | "method";
const TABS: Array<{ value: Tab; label: string }> = [
  { value: "summary", label: "Summary" }, { value: "models", label: "Models" }, { value: "tuning", label: "Tuning" },
  { value: "drivers", label: "Drivers" }, { value: "method", label: "Method" },
];

export default function EngineAssessmentPanel({ engineAssessmentId }: { engineAssessmentId: string | null }) {
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [automl, setAutoml] = useState<AutomlSummary | null>(null);
  const [decision, setDecision] = useState<EngineDecision | null>(null);
  const [forecast, setForecast] = useState<EngineForecast | null>(null);
  const [reviewedSha, setReviewedSha] = useState<string>("");
  const [refresh, setRefresh] = useState(0);
  const [tuning, setTuning] = useState<TuningSpec | null>(null);
  const [openModel, setOpenModel] = useState<string | null>(null);
  const closeModel = useCallback(() => setOpenModel(null), []);
  const [tab, setTab] = useState<Tab>("summary");
  useEffect(() => {
    const timer = setTimeout(() => {
      const fromHash = window.location.hash.slice(1);
      if (TABS.some((t) => t.value === fromHash)) setTab(fromHash as Tab);
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const chooseTab = (next: Tab) => {
    setTab(next);
    try { window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${next}`); } catch { /* optional */ }
  };
  const [items, setItems] = useState<ListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const url = engineAssessmentId ? `/api/runtime/engine-assessments/${engineAssessmentId}` : "/api/runtime/engine-assessments";
    let active = true;
    fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!active) return;
        if (!response.ok || !body.ok) { setError(body?.error?.message ?? "Engine evidence is unavailable."); return; }
        if (engineAssessmentId) { setEvidence(body.evidence as Evidence); setAutoml((body.automl ?? null) as AutomlSummary | null); setDecision(body.decision ?? null); setForecast(body.forecast ?? null); setReviewedSha(String(body.reviewedEvidenceSha256 ?? "")); setTuning(body.tuning ?? null); } else setItems(body.items as ListItem[]);
      })
      .catch(() => active && setError("Engine evidence is unavailable."));
    return () => { active = false; };
  }, [engineAssessmentId, refresh]);

  if (error) return <p className="rounded-md border border-border bg-surface p-5 text-sm text-secondary">{error}</p>;
  if (!engineAssessmentId) {
    if (!items) return <p className="text-sm text-secondary">Loading assessments…</p>;
    if (items.length === 0) return <p className="rounded-md border border-border bg-surface p-5 text-sm text-secondary">No assessment yet. Start one from Forecasting after uploading data.</p>;
    return (
      <div className="card overflow-x-auto">
        <table className="min-w-full text-sm">
          <caption className="sr-only">Model assessments</caption>
          <thead className="border-b border-border text-left text-xs text-secondary">
            <tr><th className="px-4 py-2.5 font-medium">Assessed</th><th className="px-4 py-2.5 font-medium">Most accurate model</th><th className="px-4 py-2.5"><span className="sr-only">Open</span></th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((item) => (
              <tr key={item.engineAssessmentId}>
                <td className="px-4 py-2.5 text-secondary">{new Date(item.committedAt).toLocaleString()}</td>
                <td className="px-4 py-2.5 text-primary">{modelName(item.technicalWinner)}</td>
                <td className="px-4 py-2.5 text-right"><Link className="font-medium text-accent hover:underline" href={`/validation?engineAssessmentId=${item.engineAssessmentId}`}>Open</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (!evidence) return <p className="text-sm text-secondary">Loading assessment…</p>;

  const comparisons = new Map(evidence.significance.comparisons.map((c) => [c.modelId, c]));
  const tied = new Set(evidence.significance.notSignificantlyWorseThanWinner);
  const ranked = evidence.ranking.map((id) => evidence.candidates.find((c) => c.modelId === id)!).filter(Boolean);
  const failed = evidence.candidates.filter((c) => c.status !== "complete");
  const winner = evidence.significance.winner;
  const runnerUp = evidence.significance.comparisons[0]?.modelId;
  const proposal = automl && automl.status === "complete" ? automl.proposal.proposedVariant : winner ?? "";

  const complete = automl && automl.status === "complete" ? automl : null;
  const backtest = (complete as (typeof complete & { chart?: ChartSeries | null }) | null)?.chart ?? evidence.chart ?? null;
  const errorRows = ranked.filter((c) => c.metrics).map((c) => ({ id: c.modelId, mae: c.metrics!.meanAbsoluteError, isBaseline: c.role === "naive_baseline" }));
  const beatsBaselines = complete ? complete.significance.winnerVersusBaselines.every((b) => b.winnerSignificantlyBetter) : null;
  const panel = (id: Tab, content: React.ReactNode) => tab === id ? (
    <div role="tabpanel" id={`assessment-panel-${id}`} aria-labelledby={`assessment-tab-${id}`} className="panel-in grid gap-6">{content}</div>
  ) : null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 max-w-full"><SegmentedControl label="Assessment sections" idPrefix="assessment" options={TABS} value={tab} onChange={chooseTab} /></div>
        <p className="text-sm text-secondary">{evidence.dataset.firstPeriod.slice(0, 7)} to {evidence.dataset.lastPeriod.slice(0, 7)} · {evidence.dataset.rows} weeks</p>
      </div>

      {panel("summary", <>
        <p className="text-sm text-secondary">The forecast and the recommended model at a glance. The other tabs explain why: <button type="button" className="font-medium text-accent hover:underline" onClick={() => chooseTab("models")}>how all models compared</button>, <button type="button" className="font-medium text-accent hover:underline" onClick={() => chooseTab("tuning")}>how they were tuned</button> and <button type="button" className="font-medium text-accent hover:underline" onClick={() => chooseTab("drivers")}>what drives the forecast</button>.</p>
        {decision && forecast ? <EngineForecastCard forecast={forecast} decision={decision} chart={backtest} /> : (
          <section aria-labelledby="summary-heading" className="card sheet-in grid gap-2 p-6">
            <h2 id="summary-heading" className="text-sm font-medium text-secondary">Recommended model</h2>
            <p className="text-3xl font-semibold tracking-tight text-primary">{modelName(proposal)}</p>
            <p className="max-w-2xl text-secondary">
              It had the lowest error when forecasting past weeks it had not seen.
              {" "}{evidence.recommendation.winnerSignificantlyBetterThanRunnerUp ? `It is clearly ahead of ${modelName(runnerUp)}.` : `Its lead over ${modelName(runnerUp)} is within statistical uncertainty.`}
            </p>
          </section>
        )}
        <dl className="grid gap-3 sm:grid-cols-3">
          <div className="card p-4"><dt className="text-sm text-secondary">Beats simple rules</dt><dd className={`mt-1 text-xl font-semibold ${beatsBaselines ? "text-success" : "text-primary"}`}>{beatsBaselines == null ? "—" : beatsBaselines ? "Yes, all three" : "Not all"}</dd></div>
          <div className="card p-4"><dt className="text-sm text-secondary">Models compared</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-primary">{evidence.candidates.length}{complete ? ` + ${complete.families.filter((f) => f.tuned).length} tuned` : ""}</dd></div>
          <div className="card p-4"><dt className="text-sm text-secondary">Past weeks tested</dt><dd className="mt-1 text-xl font-semibold tabular-nums text-primary">{evidence.foldPlan.foldCount}</dd></div>
        </dl>
        {backtest ? <BacktestChart chart={backtest} title="How this model did on past weeks (why you can trust it)" /> : null}
        {decision && forecast ? null : (
          <EngineDecisionPanel engineAssessmentId={engineAssessmentId} reviewedEvidenceSha256={reviewedSha}
            proposed={proposal} variants={complete ? complete.ranking : evidence.ranking}
            onRecorded={() => setRefresh((value) => value + 1)} />
        )}
      </>)}

      {panel("models", <section aria-labelledby="comparison-heading" className="grid gap-3">
        <div>
          <h2 id="comparison-heading" className="text-lg font-semibold text-primary">Model comparison</h2>
          <p className="mt-1 text-sm text-secondary">Select a model to see its own results and how it was tuned. What this shows: which model forecast best. Each model forecast {evidence.foldPlan.foldCount} past weeks using only the data available at the time. Lower error is better; coverage shows how often the stated range contained the real count.</p>
        </div>
        {winner ? <ErrorBarChart rows={errorRows} best={winner} /> : null}
        <div className="card overflow-x-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Models ranked by mean absolute error</caption>
            <thead className="border-b border-border text-left text-xs text-secondary">
              <tr>
                <th className="px-3 py-2.5 font-medium">Rank</th><th className="px-3 py-2.5 font-medium">Model</th><th className="px-3 py-2.5 font-medium">Type</th>
                <th className="px-3 py-2.5 text-right font-medium">Mean abs. error</th><th className="px-3 py-2.5 text-right font-medium">RMSE</th>
                <th className="px-3 py-2.5 text-right font-medium">Interval score</th><th className="px-3 py-2.5 text-right font-medium">50% coverage</th>
                <th className="px-3 py-2.5 text-right font-medium">90% coverage</th><th className="px-3 py-2.5 font-medium">Compared with the best</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {ranked.map((candidate) => {
                const comparison = comparisons.get(candidate.modelId);
                const isWinner = candidate.modelId === winner;
                return (
                  <tr key={candidate.modelId} className={isWinner ? "bg-accent-soft" : undefined}>
                    <td className="px-3 py-2.5 tabular-nums text-secondary">{candidate.rank}</td>
                    <td className="px-3 py-2.5"><button type="button" onClick={() => setOpenModel(candidate.modelId)} className="text-left font-medium text-accent hover:underline">{modelName(candidate.modelId)}</button></td>
                    <td className="px-3 py-2.5 text-secondary">{ROLE_LABEL[candidate.role] ?? candidate.role}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-primary">{fmt(candidate.metrics?.meanAbsoluteError)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-secondary">{fmt(candidate.metrics?.rootMeanSquaredError)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-secondary">{fmt(candidate.metrics?.weightedIntervalScore)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-secondary">{pct(candidate.metrics?.coverage50)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-secondary">{pct(candidate.metrics?.coverage90)}</td>
                    <td className="px-3 py-2.5 text-secondary">{isWinner ? "Best" : tied.has(candidate.modelId) ? `Similar (p = ${fmt(comparison?.adjustedPValue ?? comparison?.holmAdjustedPValue, 2)})` : `Worse (p = ${fmt(comparison?.holmAdjustedPValue, 3)})`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {failed.length ? (
          <p className="rounded-xl bg-warning/10 p-3 text-sm text-primary">Excluded because they could not forecast every test week: {failed.map((c) => modelName(c.modelId)).join(", ")}.</p>
        ) : null}
      </section>)}

      {openModel ? (
        <ModelDetailCard modelId={openModel} candidate={evidence.candidates.find((c) => c.modelId === openModel)} automl={automl} tuning={tuning}
          chart={(backtest as (ChartSeries & { allSeries?: Record<string, number[]> }) | null)} onClose={closeModel} />
      ) : null}

      {panel("tuning", automl ? <AutomlProposalSection automl={automl} part="tuning" /> : <p className="card p-5 text-sm text-secondary">No tuning search was recorded for this assessment.</p>)}
      {panel("drivers", automl ? <AutomlProposalSection automl={automl} part="drivers" /> : <p className="card p-5 text-sm text-secondary">No driver analysis was recorded for this assessment.</p>)}

      {panel("method", <section aria-labelledby="method-heading" className="card grid gap-3 p-6 text-sm text-secondary">
        <h2 id="method-heading" className="text-lg font-semibold text-primary">How this assessment works</h2>
        <ol className="grid list-decimal gap-2 pl-5">
          <li>Each model forecasts past weeks one at a time, using only data that was available before that week (rolling-origin evaluation with a label embargo).</li>
          <li>Errors from earlier test weeks set the uncertainty ranges, so a range never uses information from the future.</li>
          <li>Models are compared with Diebold–Mariano tests (Harvey–Leybourne–Newbold correction), adjusted for multiple comparisons with the {MULTIPLICITY[evidence.significance.multiplicity ?? "holm"] ?? evidence.significance.multiplicity} method at the {evidence.significance.level} level, on {evidence.significance.loss === "squared_error" ? "squared" : "absolute"} errors. Models are ranked by {(evidence.significance.rankingMetrics ?? ["mean_absolute_error", "root_mean_squared_error"]).map((m) => METRIC[m] ?? m).join(", then ")}; these settings come from the versioned model registry.</li>
          <li>The tuning search tries a fixed number of settings per model with a fixed random seed, chooses settings on earlier weeks, and reports performance on later weeks it never saw.</li>
          <li>Nothing is adopted automatically: a person approves one model, which issues exactly one forecast.</li>
        </ol>
        <p>Interval score is the weighted interval score (Bracher et al., 2021). Lower is better.</p>
        <p className="font-mono text-xs break-all">Dataset contract {evidence.contract.id} {evidence.contract.version} · model registry {evidence.registry.version} · evidence {evidence.evidenceSha256}</p>
      </section>)}
    </div>
  );
}
