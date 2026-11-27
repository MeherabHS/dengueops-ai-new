"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { RangeBar, type EngineForecast } from "@/components/validation/EngineDecisionPanel";
import { modelName } from "@/lib/model-labels";
import { ForecastChart, type ChartSeries } from "@/components/validation/EngineCharts";

type Item = { forecastId: string; engineAssessmentId: string };
const fmt = (v: number) => Math.round(v).toLocaleString();
const fmtDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** The main message of the Overview: the latest approved real-data forecast, in one glance. */
export default function LatestForecastHero() {
  const [state, setState] = useState<{ status: "loading" | "none" | "hidden" } | { status: "ready"; forecast: EngineForecast; assessmentId: string | null; chart: ChartSeries | null }>({ status: "loading" });
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetch("/api/runtime/engine-forecasts", { cache: "no-store" });
        if (list.status === 401 || list.status === 403) {
          const pub = await (await fetch("/api/public/latest-forecast", { cache: "no-store" })).json().catch(() => null);
          if (!active) return;
          if (!pub?.ok || !pub.forecast) { setState({ status: "hidden" }); return; }
          const o = pub.forecast.outcome;
          const forecast = { ...pub.forecast, monitoring: o ? [{ monitorId: "public", committedAt: "", outcome: o, revisions: { overlappingPeriods: 0, revisedPeriods: 0, maxAbsoluteRevision: 0 }, drift: { variables: [], interpretation: "" } }] : [] } as unknown as EngineForecast;
          setState({ status: "ready", forecast, assessmentId: null, chart: pub.chart });
          return;
        }
        const body = await list.json();
        const latest: Item | undefined = body.ok ? body.items[0] : undefined;
        if (!latest) { if (active) setState({ status: "none" }); return; }
        const [detail, assessment] = await Promise.all([
          fetch(`/api/runtime/engine-forecasts/${latest.forecastId}`, { cache: "no-store" }).then((r) => r.json()),
          fetch(`/api/runtime/engine-assessments/${latest.engineAssessmentId}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null),
        ]);
        const chart: ChartSeries | null = assessment?.ok ? (assessment.automl?.chart ?? assessment.evidence?.chart ?? null) : null;
        if (active) setState(detail.ok ? { status: "ready", forecast: detail.forecast, assessmentId: latest.engineAssessmentId, chart } : { status: "none" });
      } catch {
        if (active) setState({ status: "hidden" });
      }
    })();
    return () => { active = false; };
  }, []);

  if (state.status === "hidden") return null;
  if (state.status === "loading") return <div className="card h-56 animate-pulse" aria-label="Loading the latest forecast" />;
  if (state.status === "none") {
    return (
      <section className="card grid gap-2 p-6" aria-labelledby="latest-approved-title">
        <h2 id="latest-approved-title" className="text-lg font-semibold text-primary">No approved forecast yet</h2>
        <p className="text-secondary">Upload the latest data in Forecasting, review the model comparison and approve a model to issue a forecast.</p>
        <Link href="/forecast" className="mt-2 inline-flex w-fit rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-on-accent hover:bg-accent-strong">Start forecasting</Link>
      </section>
    );
  }
  if (state.status !== "ready") return null;
  const { forecast, assessmentId, chart } = state;
  const latest = forecast.monitoring[0];
  return (
    <section className="card sheet-in grid gap-5 p-6 sm:p-8" aria-labelledby="latest-approved-title">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <h2 id="latest-approved-title" className="text-sm font-medium text-secondary">Expected dengue hospitalizations, week of {fmtDate(forecast.targetPeriod)}</h2>
          <p className="mt-1 text-6xl font-semibold tracking-tight text-primary tabular-nums">{fmt(forecast.pointForecast)}</p>
          <p className="mt-2 text-secondary">Dhaka Division · forecast {forecast.horizonPeriods} weeks ahead from data up to {fmtDate(forecast.lastObservedPeriod)}</p>
        </div>
        <div className="grid gap-1 text-sm sm:text-right">
          <span className="text-secondary">Model</span>
          <span className="font-medium text-primary">{modelName(forecast.variantId)}</span>
          {assessmentId
            ? <Link href={`/validation?engineAssessmentId=${assessmentId}`} className="mt-2 font-medium text-accent hover:underline">See the evidence</Link>
            : <Link href="/methodology" className="mt-2 font-medium text-accent hover:underline">How forecasts are made</Link>}
        </div>
      </div>
      {chart ? <ForecastChart chart={chart} forecast={forecast} /> : null}
      <RangeBar intervals={forecast.intervals} point={forecast.pointForecast} />
      {latest ? (
        <p className="flex items-center gap-2 text-sm text-primary">
          {latest.outcome.status === "scored"
            ? (latest.outcome.insideInterval?.["0.9"] ? <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" /> : <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />)
            : <Clock className="h-4 w-4 text-secondary" aria-hidden="true" />}
          {latest.outcome.status === "scored"
            ? `Reported: ${fmt(latest.outcome.actual ?? 0)} cases (off by ${fmt(latest.outcome.absoluteError ?? 0)}, ${latest.outcome.insideInterval?.["0.9"] ? "within" : "outside"} the 90% range).`
            : "Waiting for the reported count for this week."}
        </p>
      ) : null}
    </section>
  );
}
