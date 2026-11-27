"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";

type Interval = { alpha: number; coverage: number; lower: number; upper: number };
type Monitoring = {
  monitorId: string; committedAt: string;
  outcome: { status: string; actual?: number; absoluteError?: number; insideInterval?: Record<string, boolean> };
  revisions: { overlappingPeriods: number; revisedPeriods: number; maxAbsoluteRevision: number };
  drift: { variables: Array<{ variable: string; psi: number | null }>; interpretation: string };
};
export type EngineForecast = {
  forecastId: string; variantId: string; decision: string; lastObservedPeriod: string; targetPeriod: string; horizonPeriods: number;
  pointForecast: number; median: number; intervals: Interval[]; errorSampleSize: number; trainingRows: number;
  forecastSha256: string; limitations: string[]; monitoring: Monitoring[];
};
export type EngineDecision = { decision: string; variantId: string; proposedVariant: string; reason: string; operator: string; decidedAt: string };

const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));

export function EngineForecastCard({ forecast, decision }: { forecast: EngineForecast; decision: EngineDecision }) {
  const shown = forecast.intervals.filter((i) => [0.5, 0.2, 0.1].some((a) => Math.abs(i.alpha - a) < 1e-9)).sort((a, b) => a.coverage - b.coverage);
  return (
    <div className="space-y-4 rounded-xl border border-accent/30 bg-surface p-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">Approved forecast · real retrospective DGHS data</p>
        <p className="mt-2 text-3xl font-bold text-primary">{n(forecast.pointForecast)} <span className="text-base font-medium text-secondary">hospitalized cases</span></p>
        <p className="mt-1 text-sm text-secondary">Week starting {forecast.targetPeriod} ({forecast.horizonPeriods} weeks after the latest observed week, {forecast.lastObservedPeriod}). Median {n(forecast.median)}.</p>
      </div>
      <table className="text-sm">
        <caption className="sr-only">Forecast intervals</caption>
        <tbody>{shown.map((i) => <tr key={i.alpha}><td className="pr-4 text-secondary">{Math.round(i.coverage * 100)}% interval</td><td className="tabular-nums">{n(i.lower)} – {n(i.upper)}</td></tr>)}</tbody>
      </table>
      <p className="text-xs text-secondary">
        {decision.decision === "approve_proposal" ? "Approved the AutoML proposal" : `Approved an alternative to the proposal (${decision.proposedVariant})`}: {forecast.variantId}, by {decision.operator} on {new Date(decision.decidedAt).toLocaleString()}. Reason: “{decision.reason}”.
        Fitted on {forecast.trainingRows} labelled weeks; intervals from {forecast.errorSampleSize} earlier out-of-sample errors.
      </p>
      <ul className="list-disc pl-5 text-xs text-secondary">{forecast.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
      {forecast.monitoring.length ? (
        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="font-semibold text-primary">Monitoring against newer uploads</p>
          {forecast.monitoring.map((m) => (
            <div key={m.monitorId} className="mt-2 text-secondary">
              <p>{new Date(m.committedAt).toLocaleString()}: {m.outcome.status === "scored"
                ? `observed ${n(m.outcome.actual)}, absolute error ${n(m.outcome.absoluteError)}; inside 90% interval: ${m.outcome.insideInterval?.["0.9"] ? "yes" : "no"}`
                : "target week not yet observed"}. Revised overlapping weeks: {m.revisions.revisedPeriods} of {m.revisions.overlappingPeriods} (max change {n(m.revisions.maxAbsoluteRevision)}).</p>
              <p className="text-xs">Drift (PSI, descriptive only): {m.drift.variables.map((v) => `${v.variable} ${v.psi == null ? "—" : v.psi.toFixed(2)}`).join(" · ")}</p>
            </div>
          ))}
        </div>
      ) : <p className="text-xs text-secondary">Not yet monitored. Upload newer data in the forecast workflow to score this forecast.</p>}
      <p className="font-mono text-xs break-all text-secondary">Forecast SHA-256: {forecast.forecastSha256}</p>
    </div>
  );
}

export default function EngineDecisionPanel({ engineAssessmentId, reviewedEvidenceSha256, proposed, variants, onRecorded }: {
  engineAssessmentId: string; reviewedEvidenceSha256: string; proposed: string; variants: string[]; onRecorded: () => void;
}) {
  const [variantId, setVariantId] = useState(proposed);
  const [reason, setReason] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [state, setState] = useState<{ status: "idle" | "saving" | "failed"; message?: string }>({ status: "idle" });
  const alternative = variantId !== proposed;
  const submit = async () => {
    setState({ status: "saving" });
    const response = await fetch(`/api/runtime/engine-assessments/${engineAssessmentId}/decision`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ variantId, reason, acknowledgeAlternative: alternative && acknowledged, expectedEvidenceSha256: reviewedEvidenceSha256 }),
    });
    const body = await response.json();
    if (!response.ok || !body.ok) { setState({ status: "failed", message: body?.error?.message ?? "The decision could not be recorded." }); return; }
    onRecorded();
  };
  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-5 text-sm">
      <p className="text-lg font-bold text-primary">Decide and forecast</p>
      <p className="text-secondary">Approve one variant. Your decision (and reason, if given) is recorded and fingerprinted, and authorize exactly one forecast. Nothing is adopted without this step.</p>
      <label className="block"><span className="text-xs font-semibold text-secondary">Variant</span>
        <select className="mt-1 w-full rounded-lg border border-border bg-background p-2" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
          {variants.map((v) => <option key={v} value={v}>{v}{v === proposed ? " (proposed)" : ""}</option>)}
        </select>
      </label>
      <label className="block"><span className="text-xs font-semibold text-secondary">Reason (optional)</span>
        <textarea className="mt-1 w-full rounded-lg border border-border bg-background p-2" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {alternative ? (
        <label className="flex items-start gap-2 text-secondary"><input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
          I am approving a variant other than the AutoML proposal and accept responsibility for this choice.</label>
      ) : null}
      <div className="flex items-center gap-3">
        <Button onClick={submit} disabled={state.status === "saving" || (alternative && !acknowledged)}>
          {state.status === "saving" ? "Recording and forecasting…" : "Approve and forecast"}
        </Button>
        {state.status === "failed" ? <span className="text-destructive">{state.message}</span> : null}
      </div>
    </div>
  );
}
