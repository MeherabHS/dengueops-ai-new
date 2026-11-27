"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { modelName } from "@/lib/model-labels";

export type ChartSeries = {
  dates: string[]; actual: number[]; series: Record<string, number[]>;
  recommended: string; baseline: string | null; simplest?: string;
};

const fmt = (v: number) => Math.round(v).toLocaleString();
const month = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "numeric" });
const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const axis = { stroke: "var(--text-muted)", fontSize: 12 };
const tooltipStyle = { background: "var(--surface-elevated)", border: "1px solid var(--border-subtle)", borderRadius: 12, color: "var(--text-primary)", fontSize: 13 };

function mean(values: number[]) { return values.reduce((a, b) => a + b, 0) / Math.max(1, values.length); }

/** Describes this run's backtest in plain language, computed from the series themselves. */
export function describeBacktest(chart: ChartSeries): string {
  const rec = chart.series[chart.recommended] ?? [];
  const base = chart.baseline ? chart.series[chart.baseline] : undefined;
  const n = Math.min(chart.actual.length, rec.length);
  if (!n) return "";
  const recErr = chart.actual.slice(0, n).map((a, i) => Math.abs(a - rec[i]));
  const avg = mean(recErr);
  let worst = 0;
  recErr.forEach((e, i) => { if (e > recErr[worst]) worst = i; });
  const peak = chart.actual.slice(0, n).reduce((best, a, i, arr) => (a > arr[best] ? i : best), 0);
  const parts = [`Across ${n} past weeks, ${modelName(chart.recommended)} was off by ${fmt(avg)} cases on average.`];
  if (base) {
    const baseErr = chart.actual.slice(0, n).map((a, i) => Math.abs(a - base[i]));
    const closer = recErr.filter((e, i) => e < baseErr[i]).length;
    const improvement = (mean(baseErr) - avg) / Math.max(1e-9, mean(baseErr));
    parts.push(improvement > 0
      ? `That is ${Math.round(improvement * 100)}% less error than “${modelName(chart.baseline)}”, and it was closer in ${closer} of ${n} weeks.`
      : `It did not beat “${modelName(chart.baseline)}” on average (closer in ${closer} of ${n} weeks).`);
  }
  parts.push(`The largest miss was ${fmt(recErr[worst])} cases in the week of ${day(chart.dates[worst])} (actual ${fmt(chart.actual[worst])}, forecast ${fmt(rec[worst])}).`);
  parts.push(`The highest week in this period was ${day(chart.dates[peak])} with ${fmt(chart.actual[peak])} cases; the forecast was ${fmt(rec[peak])}.`);
  return parts.join(" ");
}

export function BacktestChart({ chart, title = "Past forecasts compared with what happened" }: { chart: ChartSeries; title?: string }) {
  const rec = chart.series[chart.recommended] ?? [];
  const base = chart.baseline ? chart.series[chart.baseline] : undefined;
  const data = chart.dates.map((date, i) => ({ date, actual: chart.actual[i], recommended: rec[i], baseline: base?.[i] }));
  const description = describeBacktest(chart);
  return (
    <figure className="card grid gap-3 p-5">
      <figcaption>
        <p className="font-semibold text-primary">{title}</p>
        <p className="mt-1 text-sm text-secondary">{description}</p>
      </figcaption>
      <div className="h-72 w-full" role="img" aria-label={description}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 4 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={month} minTickGap={48} tick={axis} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={fmt} tick={axis} axisLine={false} tickLine={false} width={56} />
            <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `Week of ${day(String(v))}`} formatter={(v, name) => [fmt(Number(v)), String(name)]} />
            <Legend wrapperStyle={{ fontSize: 13, color: "var(--text-secondary)" }} />
            <Line type="monotone" dataKey="actual" name="Actual" stroke="var(--chart-observed)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="recommended" name={modelName(chart.recommended)} stroke="var(--chart-forecast)" strokeWidth={2} dot={false} animationDuration={600} />
            {base ? <Line type="monotone" dataKey="baseline" name={modelName(chart.baseline)} stroke="var(--text-muted)" strokeWidth={1.5} strokeDasharray="4 4" dot={false} animationDuration={600} /> : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export type ErrorRow = { id: string; mae: number; isBaseline: boolean };

export function describeErrors(rows: ErrorRow[], best: string): string {
  const sorted = [...rows].sort((a, b) => a.mae - b.mae);
  const winner = sorted.find((r) => r.id === best) ?? sorted[0];
  const naive = rows.find((r) => r.id === "previous_period_naive");
  const worst = sorted[sorted.length - 1];
  const parts = [`${modelName(winner.id)} has the lowest average error (${fmt(winner.mae)} cases).`];
  if (naive) parts.push(`Simply repeating last week's count is off by ${fmt(naive.mae)}, so the best model reduces error by ${Math.round(((naive.mae - winner.mae) / naive.mae) * 100)}%.`);
  if (worst && worst.id !== winner.id) parts.push(`The weakest, ${modelName(worst.id)}, averages ${fmt(worst.mae)}.`);
  return parts.join(" ");
}

export function ErrorBarChart({ rows, best }: { rows: ErrorRow[]; best: string }) {
  const data = [...rows].sort((a, b) => a.mae - b.mae).map((r) => ({ ...r, name: modelName(r.id) }));
  const description = describeErrors(rows, best);
  return (
    <figure className="card grid gap-3 p-5">
      <figcaption>
        <p className="font-semibold text-primary">Average error by model</p>
        <p className="mt-1 text-sm text-secondary">{description}</p>
      </figcaption>
      <div style={{ height: Math.max(220, data.length * 30) }} className="w-full" role="img" aria-label={description}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 8 }}>
            <CartesianGrid stroke="var(--chart-grid)" horizontal={false} />
            <XAxis type="number" tickFormatter={fmt} tick={axis} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="name" interval={0} width={230} tick={{ ...axis, fill: "var(--text-secondary)" }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--surface-muted)" }} formatter={(v) => [`${fmt(Number(v))} cases`, "Average error"]} />
            <Bar dataKey="mae" radius={[0, 6, 6, 0]} animationDuration={600}>
              {data.map((r) => <Cell key={r.id} fill={r.id === best ? "var(--chart-forecast)" : r.isBaseline ? "var(--border-strong)" : "var(--chart-range)"} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
