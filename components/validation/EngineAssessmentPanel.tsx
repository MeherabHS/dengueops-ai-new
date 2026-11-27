"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AutomlProposalSection, { type AutomlSummary } from "./AutomlProposalSection";
import EngineDecisionPanel, { EngineForecastCard, type EngineDecision, type EngineForecast } from "./EngineDecisionPanel";

type Metrics = { meanAbsoluteError: number; rootMeanSquaredError: number; weightedIntervalScore: number | null; coverage50: number | null; coverage90: number | null; foldCount: number };
type Candidate = { modelId: string; role: string; targetTreatment: string; status: string; rank?: number; metrics: Metrics | null; failureReasons: Record<string, number>; beatsEveryBaseline?: boolean; negativeRawPredictionCount?: number };
type Comparison = { modelId: string; holmAdjustedPValue: number | null; winnerSignificantlyBetter: boolean; winnerFoldWins: number; winnerFoldLosses: number };
type Evidence = {
  evidenceSha256: string;
  contract: { id: string; version: string };
  registry: { version: string };
  dataset: { rows: number; firstPeriod: string; lastPeriod: string };
  foldPlan: { foldCount: number; horizonPeriods: number };
  candidates: Candidate[];
  ranking: string[];
  significance: { winner: string | null; level: number; comparisons: Comparison[]; notSignificantlyWorseThanWinner: string[]; summaryNote?: string };
  recommendation: { technicalWinner: string | null; statement?: string; winnerSignificantlyBetterThanRunnerUp?: boolean };
};
type ListItem = { engineAssessmentId: string; committedAt: string; contract: { id: string }; technicalWinner: string | null };

const fmt = (value: number | null | undefined, digits = 1) => (value == null ? "—" : value.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }));
const pct = (value: number | null | undefined) => (value == null ? "—" : `${Math.round(value * 100)}%`);
const ROLE: Record<string, string> = { naive_baseline: "Baseline", learned_model: "Learned", statistical_reference: "Statistical reference" };
const TREATMENT: Record<string, string> = { observed_value: "Observed value", count_likelihood: "Count likelihood", log1p_squared_error: "log1p target", log1p_state_space: "log1p state space" };

export default function EngineAssessmentPanel({ engineAssessmentId }: { engineAssessmentId: string | null }) {
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [automl, setAutoml] = useState<AutomlSummary | null>(null);
  const [decision, setDecision] = useState<EngineDecision | null>(null);
  const [forecast, setForecast] = useState<EngineForecast | null>(null);
  const [reviewedSha, setReviewedSha] = useState<string>("");
  const [refresh, setRefresh] = useState(0);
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
        if (engineAssessmentId) { setEvidence(body.evidence as Evidence); setAutoml((body.automl ?? null) as AutomlSummary | null); setDecision(body.decision ?? null); setForecast(body.forecast ?? null); setReviewedSha(String(body.reviewedEvidenceSha256 ?? "")); } else setItems(body.items as ListItem[]);
      })
      .catch(() => active && setError("Engine evidence is unavailable."));
    return () => { active = false; };
  }, [engineAssessmentId, refresh]);

  if (error) return <p className="rounded-xl border border-border bg-surface p-5 text-sm text-secondary">{error}</p>;
  if (!engineAssessmentId) {
    if (!items) return <p className="text-sm text-secondary">Loading engine assessments…</p>;
    if (items.length === 0) return <p className="rounded-xl border border-border bg-surface p-5 text-sm text-secondary">No engine assessment has been committed yet. Start one from the forecast workflow after a dataset validates.</p>;
    return (
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {items.map((item) => (
          <li key={item.engineAssessmentId} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
            <span className="text-secondary">{new Date(item.committedAt).toLocaleString()} · {item.contract.id}</span>
            <span className="text-primary">Lowest error: <strong>{item.technicalWinner ?? "—"}</strong></span>
            <Link className="font-semibold text-accent underline" href={`/validation?engineAssessmentId=${item.engineAssessmentId}`}>Open</Link>
          </li>
        ))}
      </ul>
    );
  }
  if (!evidence) return <p className="text-sm text-secondary">Loading engine evidence…</p>;

  const comparisons = new Map(evidence.significance.comparisons.map((c) => [c.modelId, c]));
  const tied = new Set(evidence.significance.notSignificantlyWorseThanWinner);
  const ranked = evidence.ranking.map((id) => evidence.candidates.find((c) => c.modelId === id)!).filter(Boolean);
  const failed = evidence.candidates.filter((c) => c.status !== "complete");

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-surface p-5">
        <p className="text-sm text-secondary">
          {evidence.dataset.rows} periods ({evidence.dataset.firstPeriod} to {evidence.dataset.lastPeriod}) · {evidence.foldPlan.foldCount} rolling-origin folds · {evidence.foldPlan.horizonPeriods}-period horizon · contract {evidence.contract.id} {evidence.contract.version} · registry {evidence.registry.version}
        </p>
        <p className="mt-3 font-medium text-primary">{evidence.recommendation.statement}</p>
        <p className="mt-2 text-xs text-secondary">This is a proposal. A person decides; nothing is adopted automatically.</p>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="min-w-full text-sm">
          <caption className="sr-only">Engine candidates ranked by mean absolute error, with Diebold–Mariano comparison to the winner</caption>
          <thead className="bg-muted text-left text-xs uppercase tracking-wider text-secondary">
            <tr>
              <th className="px-3 py-2">#</th><th className="px-3 py-2">Model</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Target</th>
              <th className="px-3 py-2 text-right">MAE</th><th className="px-3 py-2 text-right">RMSE</th><th className="px-3 py-2 text-right">WIS</th>
              <th className="px-3 py-2 text-right">50% cov.</th><th className="px-3 py-2 text-right">90% cov.</th>
              <th className="px-3 py-2 text-right">Holm p vs winner</th><th className="px-3 py-2">Versus winner</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {ranked.map((candidate) => {
              const comparison = comparisons.get(candidate.modelId);
              const isWinner = candidate.modelId === evidence.significance.winner;
              return (
                <tr key={candidate.modelId} className={isWinner ? "bg-accent/5" : undefined}>
                  <td className="px-3 py-2 text-secondary">{candidate.rank}</td>
                  <td className="px-3 py-2 font-medium text-primary">{candidate.modelId}</td>
                  <td className="px-3 py-2 text-secondary">{ROLE[candidate.role] ?? candidate.role}</td>
                  <td className="px-3 py-2 text-secondary">{TREATMENT[candidate.targetTreatment] ?? candidate.targetTreatment}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(candidate.metrics?.meanAbsoluteError)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(candidate.metrics?.rootMeanSquaredError)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(candidate.metrics?.weightedIntervalScore)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(candidate.metrics?.coverage50)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{pct(candidate.metrics?.coverage90)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{isWinner ? "—" : fmt(comparison?.holmAdjustedPValue, 3)}</td>
                  <td className="px-3 py-2 text-secondary">{isWinner ? "Lowest MAE" : tied.has(candidate.modelId) ? "Not significantly worse" : "Significantly worse"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {failed.length ? (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm">
          <p className="font-semibold text-primary">Candidates that did not complete every fold (disqualified)</p>
          <ul className="mt-2 list-disc pl-5 text-secondary">
            {failed.map((c) => <li key={c.modelId}>{c.modelId}: {Object.entries(c.failureReasons).map(([reason, count]) => `${reason} (${count})`).join(", ")}</li>)}
          </ul>
        </div>
      ) : null}
      <details className="rounded-xl border border-border bg-surface p-4 text-xs text-secondary">
        <summary className="cursor-pointer font-semibold text-primary">Method</summary>
        <p className="mt-2">Expanding-window rolling origins with a label embargo; empirical intervals use only errors from earlier folds whose targets were already observed. Weighted interval score per Bracher et al. (2021). Diebold–Mariano tests on absolute error with the Harvey–Leybourne–Newbold correction, Holm-adjusted at level {evidence.significance.level}. {evidence.significance.summaryNote}</p>
        <p className="mt-2 font-mono break-all">Evidence SHA-256: {evidence.evidenceSha256}</p>
      </details>
      {automl ? <AutomlProposalSection automl={automl} /> : null}
      {decision && forecast ? <EngineForecastCard forecast={forecast} decision={decision} /> : engineAssessmentId && !decision ? (
        <EngineDecisionPanel engineAssessmentId={engineAssessmentId} reviewedEvidenceSha256={reviewedSha}
          proposed={automl && automl.status === "complete" ? automl.proposal.proposedVariant : evidence.recommendation.technicalWinner ?? ""}
          variants={automl && automl.status === "complete" ? automl.ranking : evidence.ranking}
          onRecorded={() => setRefresh((value) => value + 1)} />
      ) : null}
    </div>
  );
}
