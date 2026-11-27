"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { modelName } from "@/lib/model-labels";

type Item = { forecastId: string; engineAssessmentId: string; variantId: string; targetPeriod: string; pointForecast: number; committedAt: string };

/** Approved forecasts, newest first. Each links to the assessment it came from. */
export default function EngineForecastList() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/runtime/engine-forecasts", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!active) return;
        if (!response.ok || !body.ok) setError(body?.error?.message ?? "Forecasts are unavailable."); else setItems(body.items);
      })
      .catch(() => active && setError("Forecasts are unavailable."));
    return () => { active = false; };
  }, []);
  if (error) return <p className="text-sm text-secondary">{error}</p>;
  if (!items) return <p className="text-sm text-secondary">Loading approved forecasts…</p>;
  if (!items.length) return <p className="rounded-md border border-border bg-surface p-5 text-sm text-secondary">No forecast has been approved yet. Approve a model on an assessment to issue one.</p>;
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="min-w-full text-sm">
        <caption className="sr-only">Approved forecasts</caption>
        <thead className="border-b border-border text-left text-xs text-secondary">
          <tr><th className="px-4 py-2.5 font-medium">Week forecast</th><th className="px-4 py-2.5 text-right font-medium">Forecast cases</th><th className="px-4 py-2.5 font-medium">Model</th><th className="px-4 py-2.5 font-medium">Approved</th><th className="px-4 py-2.5"><span className="sr-only">Open</span></th></tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((item) => (
            <tr key={item.forecastId}>
              <td className="px-4 py-2.5 text-primary">{new Date(`${item.targetPeriod}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-primary">{Math.round(item.pointForecast).toLocaleString()}</td>
              <td className="px-4 py-2.5 text-secondary">{modelName(item.variantId)}</td>
              <td className="px-4 py-2.5 text-secondary">{new Date(item.committedAt).toLocaleDateString()}</td>
              <td className="px-4 py-2.5 text-right"><Link className="font-medium text-accent hover:underline" href={`/validation?engineAssessmentId=${item.engineAssessmentId}`}>Open</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
