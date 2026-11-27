"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { AutomlSummary } from "./AutomlProposalSection";
import { BacktestChart, type ChartSeries } from "./EngineCharts";
import type { TuningSpec } from "@/lib/runtime/engine-assessment";
import { COMPLEXITY_LABEL, MODEL_DESCRIPTION, PARAM_INFO, ROLE_LABEL, formatParamValue, formatRange, modelName, paramLabel } from "@/lib/model-labels";

type Metrics = { meanAbsoluteError: number; rootMeanSquaredError: number; weightedIntervalScore: number | null; coverage50: number | null; coverage90: number | null };
export type CandidateRow = { modelId: string; role: string; rank?: number; status: string; metrics: Metrics | null };
type ChartWithAll = ChartSeries & { allSeries?: Record<string, number[]> };

const n = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const VERDICT: Record<string, string> = { tuning_significantly_better: "Tuning clearly improved it.", tuning_significantly_worse: "Tuning made it clearly worse.", no_significant_difference: "Tuning made no statistically clear difference." };

function useModalBehaviour(onClose: () => void) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key !== "Tab" || !panel.current) return;
      const items = panel.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"]), summary');
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; opener?.focus?.(); };
  }, [onClose]);
  return panel;
}

/** Pop-up card for one model: what it is, how it performed, and how it was tuned. */
export default function ModelDetailCard({ modelId, candidate, automl, tuning, chart, onClose }: {
  modelId: string; candidate: CandidateRow | undefined; automl: AutomlSummary | null; tuning: TuningSpec | null; chart: ChartWithAll | null; onClose: () => void;
}) {
  const panel = useModalBehaviour(onClose);
  const complete = automl && automl.status === "complete" ? automl : null;
  const defaultVariant = complete?.variants.find((v) => v.variantId === modelId);
  const tunedVariant = complete?.variants.find((v) => v.variantId === `${modelId}__tuned`);
  const family = complete?.families.find((f) => f.modelId === modelId) as (AutomlSummary & { status: "complete" })["families"][number] & {
    blocks?: Array<{ chosenTrial: number; chosenParameters: Record<string, unknown>; innerMae: number | null; trialInnerMae: Array<number | null> }>;
  } | undefined;
  const effect = complete?.tuningEffect.find((t) => t.modelId === modelId);
  const spec = tuning?.models.find((m) => m.modelId === modelId);
  const best = tunedVariant && defaultVariant && (tunedVariant.metrics?.meanAbsoluteError ?? Infinity) < (defaultVariant.metrics?.meanAbsoluteError ?? Infinity) ? tunedVariant : defaultVariant;
  const meanActual = chart?.actual.length ? chart.actual.reduce((a, b) => a + b, 0) / chart.actual.length : null;
  const chartId = best?.variantId ?? modelId;
  const own: ChartSeries | null = chart?.allSeries?.[chartId]
    ? { dates: chart.dates, actual: chart.actual, series: { [chartId]: chart.allSeries[chartId], ...(chart.baseline && chart.allSeries[chart.baseline] ? { [chart.baseline]: chart.allSeries[chart.baseline] } : {}) }, recommended: chartId, baseline: chart.baseline && chart.baseline !== chartId ? chart.baseline : null }
    : null;
  const heldOut = Boolean(complete && best);
  const metrics = heldOut ? best?.metrics : candidate?.metrics;

  // Rendered at the document body: glass cards use backdrop-filter, which would otherwise trap a
  // fixed-position overlay inside the card it was opened from.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="model-card-title"
        className="sheet-in max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface shadow-2xl ring-1 ring-border sm:max-w-3xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border bg-surface/95 px-6 py-4 backdrop-blur">
          <div>
            <h2 id="model-card-title" className="text-xl font-semibold text-primary">{modelName(modelId)}</h2>
            <p className="mt-0.5 text-sm text-secondary">{ROLE_LABEL[candidate?.role ?? spec?.role ?? ""] ?? ""}{spec ? ` · ${COMPLEXITY_LABEL[spec.complexityClass] ?? ""}` : ""}{candidate?.rank ? ` · ranked ${candidate.rank} of 13` : ""}</p>
          </div>
          <button type="button" data-autofocus onClick={onClose} aria-label="Close model details" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-secondary hover:text-primary">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-7 px-6 py-6">
          <p className="text-secondary">{MODEL_DESCRIPTION[modelId] ?? ""}</p>

          <section aria-labelledby="card-accuracy" className="grid gap-3">
            <h3 id="card-accuracy" className="font-semibold text-primary">Accuracy {heldOut ? "on weeks the search never saw" : "on past weeks"}</h3>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-secondary">Average error</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-primary">{n(metrics?.meanAbsoluteError)} <span className="text-xs font-normal text-secondary">cases/week</span></dd></div>
              <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-secondary">Of an average week</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-primary">{metrics && meanActual ? `${((metrics.meanAbsoluteError / meanActual) * 100).toFixed(1)}%` : "—"}</dd></div>
              <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-secondary">90% range held</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-primary">{pct(metrics?.coverage90)}</dd></div>
              <div className="rounded-xl bg-surface-muted p-3"><dt className="text-xs text-secondary">Outbreak weeks error</dt><dd className="mt-1 text-lg font-semibold tabular-nums text-primary">{n(best?.behaviour?.outbreakMae)}</dd></div>
            </dl>
            {own ? <BacktestChart chart={own} title={`${modelName(chartId)}: forecasts for past weeks`} /> : null}
          </section>

          <section aria-labelledby="card-tuning" className="grid gap-3">
            <h3 id="card-tuning" className="font-semibold text-primary">How it was tuned</h3>
            {spec?.space ? (
              <>
                <p className="text-sm text-secondary">
                  The search tried {tuning?.trialsPerFamily} combinations of these settings (the default first), chose the best on earlier weeks, and then tested it on later weeks.
                  This was repeated for each of the {family?.blocks?.length ?? tuning?.nested.outer_blocks} test periods.
                </p>
                <div className="overflow-x-auto rounded-xl ring-1 ring-border">
                  <table className="min-w-full text-sm">
                    <caption className="sr-only">Hyperparameters of {modelName(modelId)}</caption>
                    <thead className="border-b border-border text-left text-xs text-secondary">
                      <tr><th className="px-3 py-2 font-medium">Setting</th><th className="px-3 py-2 font-medium">Range searched</th><th className="px-3 py-2 font-medium">Default</th><th className="px-3 py-2 font-medium">Chosen in each test period</th></tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {Object.entries(spec.space).map(([name, range]) => (
                        <tr key={name} className="align-top">
                          <td className="px-3 py-2.5"><p className="font-medium text-primary">{paramLabel(name)} <code className="text-xs text-muted">{name}</code></p><p className="mt-0.5 text-xs text-secondary">{PARAM_INFO[name]?.meaning}</p></td>
                          <td className="px-3 py-2.5 text-secondary">{formatRange(range)}</td>
                          <td className="px-3 py-2.5 tabular-nums text-primary">{formatParamValue(spec.defaults[name])}</td>
                          <td className="px-3 py-2.5 tabular-nums text-primary">{family?.blocks?.map((b) => formatParamValue(b.chosenParameters[name])).join(", ") ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {family?.blocks?.length ? (
                  <div className="grid gap-2">
                    <p className="text-sm font-medium text-primary">Trial errors in each test period <span className="font-normal text-secondary">(lower is better; the chosen trial is highlighted)</span></p>
                    {family.blocks.map((block, bi) => {
                      const values = block.trialInnerMae.map((v) => v ?? 0);
                      const max = Math.max(1, ...values);
                      return (
                        <div key={bi} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-end gap-3">
                          <span className="text-xs text-secondary">Period {bi + 1}</span>
                          <div className="flex h-10 items-end gap-1" role="img" aria-label={`Period ${bi + 1}: chosen trial ${block.chosenTrial + 1}, error ${n(block.innerMae)}`}>
                            {block.trialInnerMae.map((v, ti) => (
                              <span key={ti} title={`Trial ${ti + 1}${ti === 0 ? " (default)" : ""}: ${v == null ? "failed" : n(v)}`}
                                className={`flex-1 rounded-t ${ti === block.chosenTrial ? "bg-accent" : v == null ? "bg-destructive/40" : "bg-chart-range"}`}
                                style={{ height: `${v == null ? 8 : Math.max(8, (v / max) * 100)}%` }} />
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {effect ? (
                  <p className="rounded-xl bg-surface-muted p-3 text-sm text-primary">
                    Default settings: {n(effect.defaultMae)} cases/week. Tuned: {n(effect.tunedMae)}. {VERDICT[effect.verdict] ?? ""}
                    {family?.innerOuterGap != null ? ` During tuning it scored ${n(family.meanChosenInnerMae)}; on unseen weeks ${n(family.outerMae)}, a gap of ${n(family.innerOuterGap)}${(family.innerOuterGap ?? 0) > 50 ? ", so tuning results were optimistic" : ""}.` : ""}
                  </p>
                ) : null}
              </>
            ) : (
              <p className="text-sm text-secondary">
                {candidate?.role === "naive_baseline"
                  ? "This is a fixed rule with no settings to tune. It is the yardstick the other models must beat."
                  : "This model has no tuning settings in the current search policy: its parameters are estimated directly from the data."}
              </p>
            )}
            <p className="text-xs text-secondary">Settings and ranges come from search policy {tuning?.searchPolicyVersion ?? "—"} (seed {tuning?.seed ?? "—"}). <a href="/tuning" className="font-medium text-accent hover:underline">How tuning works</a></p>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
