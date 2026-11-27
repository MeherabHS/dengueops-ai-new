"use client";

import { useState } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import Button from "@/components/ui/Button";
import { featureName, modelName } from "@/lib/model-labels";
import { ForecastChart, type ChartSeries } from "./EngineCharts";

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
const fmtDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Horizontal range bar: nested 90/80/50% intervals with the point forecast marked. */
export function RangeBar({ intervals, point }: { intervals: Interval[]; point: number }) {
  const bands = [0.1, 0.2, 0.5].map((a) => intervals.find((i) => Math.abs(i.alpha - a) < 1e-9)).filter((i): i is Interval => Boolean(i));
  if (!bands.length) return null;
  const lo = Math.min(...bands.map((b) => b.lower), point);
  const hi = Math.max(...bands.map((b) => b.upper), point);
  const pad = (hi - lo) * 0.08 || 1;
  const x = (v: number) => ((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100;
  const shade = ["bg-accent/20", "bg-accent/35", "bg-accent/60"];
  return (
    <div>
      <div className="relative h-7 rounded-full bg-surface-muted" role="img"
        aria-label={`Forecast ${n(point)} cases; ${bands.map((b) => `${Math.round(b.coverage * 100)}% range ${n(b.lower)} to ${n(b.upper)}`).join("; ")}`}>
        {bands.map((b, i) => (
          <span key={b.alpha} className={`absolute inset-y-1 rounded-full ${shade[i]}`} style={{ left: `${x(b.lower)}%`, width: `${Math.max(1, x(b.upper) - x(b.lower))}%` }} />
        ))}
        <span className="absolute inset-y-0 w-0.5 rounded bg-primary" style={{ left: `${x(point)}%` }} />
      </div>
      <div className="mt-2 grid gap-1 text-xs text-secondary sm:grid-cols-3">
        {[...bands].reverse().map((b) => <span key={b.alpha} className="tabular-nums">{Math.round(b.coverage * 100)}% range: {n(b.lower)}–{n(b.upper)}</span>)}
      </div>
    </div>
  );
}

export function EngineForecastCard({ forecast, decision, chart }: { forecast: EngineForecast; decision: EngineDecision; chart?: ChartSeries | null }) {
  const latest = forecast.monitoring[0];
  return (
    <section aria-labelledby="forecast-heading" className="card sheet-in grid gap-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="forecast-heading" className="text-sm font-medium text-secondary">Approved forecast · week of {fmtDate(forecast.targetPeriod)}</h2>
          <p className="mt-1 text-5xl font-semibold tracking-tight text-primary tabular-nums">{n(forecast.pointForecast)}</p>
          <p className="mt-1 text-secondary">dengue hospitalizations expected in Dhaka Division</p>
        </div>
        <div className="text-right text-sm text-secondary">
          <p>Model: <span className="font-medium text-primary">{modelName(forecast.variantId)}</span></p>
          <p>Data up to {fmtDate(forecast.lastObservedPeriod)}</p>
        </div>
      </div>
      {chart ? <ForecastChart chart={chart} forecast={forecast} /> : null}
      <RangeBar intervals={forecast.intervals} point={forecast.pointForecast} />
      {latest ? (
        <div className="flex gap-3 rounded-xl bg-surface-muted p-4 text-sm">
          {latest.outcome.status === "scored"
            ? (latest.outcome.insideInterval?.["0.9"] ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success" aria-hidden="true" /> : <XCircle className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />)
            : <Clock className="h-5 w-5 shrink-0 text-secondary" aria-hidden="true" />}
          <div>
            <p className="font-medium text-primary">
              {latest.outcome.status === "scored"
                ? `Actual: ${n(latest.outcome.actual)} cases. Off by ${n(latest.outcome.absoluteError)}; ${latest.outcome.insideInterval?.["0.9"] ? "within" : "outside"} the 90% range.`
                : "The forecast week has not been reported yet."}
            </p>
            <p className="mt-0.5 text-secondary">
              {latest.revisions.revisedPeriods ? `${latest.revisions.revisedPeriods} earlier weeks were revised in the newer data (largest change ${n(latest.revisions.maxAbsoluteRevision)}).` : "No earlier weeks were revised in the newer data."}
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-surface-muted p-4 text-sm text-secondary">
          Next step: when newer weeks are published, upload them in <a href="/forecast" className="font-medium text-accent hover:underline">Forecasting</a> and choose
          “Score earlier forecasts with this data” to check this forecast against the real count.
        </p>
      )}
      <details className="text-sm text-secondary">
        <summary className="cursor-pointer font-medium text-primary">Decision and limitations</summary>
        <div className="mt-3 grid gap-2">
          <p>{decision.decision === "approve_proposal" ? "Approved the recommended model" : `Approved an alternative to the recommended model (${modelName(decision.proposedVariant)})`} on {new Date(decision.decidedAt).toLocaleString()}{decision.reason ? `: “${decision.reason}”` : "."}</p>
          <p>Trained on {forecast.trainingRows} weeks; the ranges come from {forecast.errorSampleSize} earlier forecast errors.</p>
          <ul className="list-disc pl-5">{forecast.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          {latest ? <p>Data drift (descriptive): {latest.drift.variables.map((v) => `${featureName(v.variable)} ${v.psi == null ? "—" : v.psi.toFixed(2)}`).join(", ")}.</p> : null}
          <p className="font-mono text-xs break-all">Forecast record {forecast.forecastSha256}</p>
        </div>
      </details>
    </section>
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
    try {
      const response = await fetch(`/api/runtime/engine-assessments/${engineAssessmentId}/decision`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId, reason, acknowledgeAlternative: alternative && acknowledged, expectedEvidenceSha256: reviewedEvidenceSha256 }),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) { setState({ status: "failed", message: body?.error?.message ?? "The decision could not be recorded." }); return; }
      onRecorded();
    } catch {
      setState({ status: "failed", message: "The decision could not be recorded. Check your connection and try again." });
    }
  };
  return (
    <section aria-labelledby="approve-heading" className="card grid gap-4 p-6 text-sm">
      <div>
        <h2 id="approve-heading" className="text-lg font-semibold text-primary">Approve a model</h2>
        <p className="mt-1 text-secondary">Approving issues one forecast for the next two weeks. Your decision is recorded and cannot be changed afterwards.</p>
      </div>
      <label className="grid gap-1.5" htmlFor="engine-variant">
        <span className="font-medium text-primary">Model</span>
        <select id="engine-variant" className="h-11 rounded-xl border border-border bg-surface px-3 text-primary" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
          {variants.map((v) => <option key={v} value={v}>{modelName(v)}{v === proposed ? " — recommended" : ""}</option>)}
        </select>
      </label>
      <label className="grid gap-1.5" htmlFor="engine-reason">
        <span className="font-medium text-primary">Note <span className="font-normal text-secondary">(optional)</span></span>
        <textarea id="engine-reason" className="rounded-xl border border-border bg-surface p-3 text-primary" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {alternative ? (
        <label className="flex items-start gap-2.5 rounded-xl bg-warning/10 p-3 text-primary" htmlFor="engine-ack">
          <input id="engine-ack" type="checkbox" className="mt-0.5 h-4 w-4" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
          <span>I am choosing a model other than the recommended one and take responsibility for this choice.</span>
        </label>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button className="min-h-11 rounded-xl px-5" onClick={submit} disabled={state.status === "saving" || (alternative && !acknowledged)}>
          {state.status === "saving" ? "Approving and forecasting…" : "Approve and forecast"}
        </Button>
        {state.status === "failed" ? <span role="alert" className="text-destructive">{state.message}</span> : null}
      </div>
    </section>
  );
}
