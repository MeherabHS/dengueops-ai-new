import { randomUUID } from "node:crypto";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { readEngineAssessment } from "@/lib/runtime/engine-assessment";
import { listEngineForecasts, readEngineForecast } from "@/lib/runtime/engine-forecast";
import { errorResponse } from "@/lib/runtime/errors";

export const runtime = "nodejs";

type Json = Record<string, unknown>;

/**
 * Public, read-only summary of the latest approved forecast for signed-out visitors.
 * Only verified records are used; no evidence hashes, approver identity or reasons are exposed.
 * Set DENGUEOPS_PUBLIC_FORECAST=off to disable.
 */
export async function GET(): Promise<Response> {
  const correlationId = randomUUID();
  try {
    if (process.env.DENGUEOPS_PUBLIC_FORECAST === "off") return Response.json({ ok: true, forecast: null }, { headers: { "Cache-Control": "no-store" } });
    const { runtimeRoot } = loadRuntimeConfig();
    const [latest] = await listEngineForecasts(runtimeRoot);
    if (!latest) return Response.json({ ok: true, forecast: null }, { headers: { "Cache-Control": "no-store" } });
    const forecast = await readEngineForecast(runtimeRoot, String(latest.forecastId));
    const monitoring = (forecast.monitoring as Json[])[0] as Json | undefined;
    const outcome = monitoring?.outcome as Json | undefined;
    let chart: Json | null = null;
    try {
      const { automl, evidence } = await readEngineAssessment(runtimeRoot, String(forecast.engineAssessmentId));
      const source = ((automl as Json).chart ?? (evidence as Json).chart ?? null) as Json | null;
      if (source) {
        const keep = 26;
        const dates = (source.dates as string[]).slice(-keep);
        const recommended = String(source.recommended);
        const series = source.series as Record<string, number[]>;
        chart = { dates, actual: (source.actual as number[]).slice(-keep), series: { [recommended]: (series[recommended] ?? []).slice(-keep) }, recommended, baseline: null };
      }
    } catch {
      chart = null;
    }
    return Response.json({
      ok: true,
      forecast: {
        variantId: forecast.variantId, targetPeriod: forecast.targetPeriod, lastObservedPeriod: forecast.lastObservedPeriod,
        horizonPeriods: forecast.horizonPeriods, pointForecast: forecast.pointForecast, intervals: forecast.intervals,
        outcome: outcome ? { status: outcome.status, actual: outcome.actual ?? null, absoluteError: outcome.absoluteError ?? null, insideInterval: outcome.insideInterval ?? null } : null,
      },
      chart,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
