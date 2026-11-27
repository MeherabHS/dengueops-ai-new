import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import PageTabs from "@/components/layout/PageTabs";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { listEngineForecasts, readEngineForecast } from "@/lib/runtime/engine-forecast";
import { loadPolicyManifest } from "@/lib/runtime/policy-manifest";
import { computeScenario, loadPreparednessPolicy, type PreparednessScenario } from "@/lib/runtime/preparedness-scenario";

export const metadata: Metadata = { title: "Preparedness", description: "Planning scenario: how many hospital beds dengue patients may occupy, from the latest approved forecast." };
export const dynamic = "force-dynamic";

type Loaded = { status: "ready"; scenario: PreparednessScenario } | { status: "unavailable"; reason: string };

async function load(): Promise<Loaded> {
  try {
    const config = loadRuntimeConfig();
    const { policy, officialBeds } = await loadPreparednessPolicy(config.repositoryRoot);
    const [latest] = await listEngineForecasts(config.runtimeRoot);
    if (!latest) return { status: "unavailable", reason: "There is no approved forecast yet. Approve a model on the Forecasting page first." };
    const forecast = await readEngineForecast(config.runtimeRoot, String(latest.forecastId)) as Record<string, unknown>;
    const contract = forecast.contract as { id: string; sha256: string };
    const manifest = await loadPolicyManifest(config.repositoryRoot) as unknown as { engine?: { contracts?: Record<string, { versions: Record<string, { contract_sha256: string; geography_id: string }> }> } };
    const geography = Object.values(manifest.engine?.contracts?.[contract.id]?.versions ?? {}).find((v) => v.contract_sha256 === contract.sha256)?.geography_id;
    if (geography !== policy.data_scope.geography_id) return { status: "unavailable", reason: "The latest approved forecast is for a different place than this planning scenario covers." };
    return { status: "ready", scenario: computeScenario({ policy, officialBeds, forecast: {
      forecastId: String(forecast.forecastId), forecastSha256: String(forecast.forecastSha256), targetPeriod: String(forecast.targetPeriod),
      pointForecast: Number(forecast.pointForecast), intervals: forecast.intervals as Array<{ coverage: number; lower: number; upper: number }> } }) };
  } catch {
    return { status: "unavailable", reason: "The planning scenario could not be verified, so it is not shown." };
  }
}

const n = (v: number | null | undefined) => (v == null ? "—" : Math.round(v).toLocaleString());
const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function Summary({ s }: { s: PreparednessScenario }) {
  const beds = s.publicDengueBeds.total;
  const centralShare = beds ? s.publicOccupied.central / beds : null;
  const highShare = beds ? s.publicOccupied.high / beds : null;
  const max = Math.max(s.publicOccupied.high, beds, 1);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  return (
    <div className="grid gap-6">
      <section className="card grid gap-4 p-6" aria-labelledby="beds-heading">
        <p className="text-sm text-secondary">Planning scenario · week of {date(s.forecast.targetPeriod)}</p>
        <div>
          <h2 id="beds-heading" className="sr-only">Expected dengue bed occupancy</h2>
          <p className="text-5xl font-semibold tracking-tight tabular-nums text-primary">{n(s.occupied.central)}</p>
          <p className="mt-1 text-secondary">hospital beds expected to be occupied by dengue patients across {s.geographyLabel}. Planning range {n(s.occupied.low)} to {n(s.occupied.high)}.</p>
        </div>
        <p className="max-w-3xl text-sm text-secondary">
          The approved forecast expects {n(s.forecast.pointForecast)} admissions that week (90% range {n(s.forecast.lower)}–{n(s.forecast.upper)}). With patients staying about {s.lengthOfStay.central} days on average,
          that is about {n(s.forecast.pointForecast / 7)} admissions a day × {s.lengthOfStay.central} days = {n(s.occupied.central)} occupied beds. About {Math.round(s.cityShare.value * 100)}% of the division&apos;s patients are treated in Dhaka city
          ({n(s.cityOccupied.central)} beds{s.cityShare.verification === "unverified_assumption" ? "; this share is an assumption, not yet verified against a DGHS publication" : ""}), and about {Math.round(s.publicShare.value * 100)}% of those in government hospitals,
          so roughly <strong className="text-primary">{n(s.publicOccupied.central)}</strong> beds in Dhaka city public hospitals ({n(s.publicOccupied.low)}–{n(s.publicOccupied.high)}).
        </p>
        <figure className="grid gap-2" aria-label="Projected public-hospital dengue occupancy compared with dengue beds">
          <div className="grid gap-1.5 text-xs text-secondary">
            <span>Projected occupancy, Dhaka city public hospitals (range and central)</span>
            <div className="relative h-4 rounded-full bg-surface-muted">
              <div className="absolute inset-y-0 rounded-full bg-chart-range" style={{ left: pct(s.publicOccupied.low), width: `calc(${pct(s.publicOccupied.high)} - ${pct(s.publicOccupied.low)})` }} />
              <div className="absolute inset-y-[-3px] w-1 rounded bg-accent" style={{ left: pct(s.publicOccupied.central) }} />
            </div>
            <span>Dengue beds in listed public hospitals ({n(s.publicDengueBeds.reported)} reported + {n(s.publicDengueBeds.synthetic)} synthetic)</span>
            <div className="h-4 rounded-full bg-border-strong/50" style={{ width: pct(beds) }} />
          </div>
          <figcaption className="text-sm text-secondary">
            {centralShare == null ? "Dengue bed counts are not known for these hospitals." : centralShare > 1
              ? `In the central scenario, expected public-hospital dengue patients (${n(s.publicOccupied.central)}) exceed the ${n(beds)} dengue beds listed.`
              : `In the central scenario about ${Math.round(centralShare * 100)}% of the listed dengue beds would be occupied${highShare && highShare > 1 ? "; in the high scenario demand would exceed them" : highShare ? `, and about ${Math.round(highShare * 100)}% in the high scenario` : ""}.`}
          </figcaption>
        </figure>
      </section>
      <section className="card grid gap-2 p-5 text-sm text-secondary">
        <p className="font-semibold text-primary">How to read this</p>
        <p>This is a planning scenario to support discussion, not an instruction. Hospital capacity and occupancy data are not public, so some bed counts are synthetic (marked on every row).
          It has not yet been checked against real occupancy. See the Method tab for every number&apos;s source.</p>
      </section>
    </div>
  );
}

function Hospitals({ s }: { s: PreparednessScenario }) {
  return (
    <div className="grid gap-4">
      <p className="max-w-3xl text-sm text-secondary">Public hospitals in Dhaka city that treat dengue, with their dengue designation and bed counts and where each number comes from. No public data show how patients spread across hospitals, so the scenario is given for these hospitals together (Summary tab); splitting it by hospital would only repeat the overall ratio.</p>
      <div className="card overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <caption className="sr-only">Projected dengue occupancy by hospital</caption>
          <thead className="border-b border-border text-xs text-secondary">
            <tr><th className="px-4 py-3 font-medium">Hospital</th><th className="px-4 py-3 font-medium">Dengue-dedicated</th><th className="px-4 py-3 text-right font-medium">Total beds (official)</th><th className="px-4 py-3 text-right font-medium">Dengue beds</th><th className="px-4 py-3 font-medium">Source of the dengue bed count</th></tr>
          </thead>
          <tbody className="divide-y divide-border">
            {s.hospitals.map((h) => (
              <tr key={h.key} className="align-top">
                <td className="px-4 py-3 font-medium text-primary">{h.name}</td>
                <td className="px-4 py-3 text-secondary">{h.designation ? <a href={h.designation.source.url} className="text-accent hover:underline" target="_blank" rel="noreferrer">Yes ({h.designation.year})</a> : "—"}</td>
                <td className="px-4 py-3 text-right tabular-nums text-secondary">{n(h.officialBeds)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-primary">{n(h.dengueBeds)}</td>
                <td className="px-4 py-3 text-secondary">{h.dengueBedsSource
                  ? <a href={h.dengueBedsSource.url} className="text-accent hover:underline" target="_blank" rel="noreferrer">Reported ({h.dengueBedsSource.date.slice(0, 4)}), {h.confidence} confidence</a>
                  : h.dengueBedsBasis === "synthetic" ? `Synthetic: ${Math.round(s.syntheticDengueBedShare * 100)}% of official beds` : "Not known; not counted"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-secondary">Synthetic dengue beds = {Math.round(s.syntheticDengueBedShare * 100)}% of the official total, used only where no dengue bed count has been reported. Official totals come from the DGHS facility registry (dated capacity reference, not live availability).</p>
    </div>
  );
}

function Method({ s }: { s: PreparednessScenario }) {
  const Source = ({ src }: { src: { citation: string; url: string; date: string; note?: string } }) => (
    <li><a href={src.url} className="font-medium text-accent hover:underline" target="_blank" rel="noreferrer">{src.citation}</a> <span className="text-secondary">({src.date}).</span>{src.note ? <span className="block text-secondary">{src.note}</span> : null}</li>
  );
  return (
    <div className="grid gap-6">
      <section className="card grid gap-3 p-6 text-sm text-secondary">
        <h2 className="text-lg font-semibold text-primary">Little&apos;s law</h2>
        <p>On average, the number of patients in hospital equals the rate at which they arrive multiplied by how long they stay (Little, 1961). It is the standard basis of hospital bed planning.</p>
        <p className="rounded-xl bg-surface-muted p-3 font-medium text-primary">Occupied beds = (weekly admissions ÷ 7) × average length of stay</p>
        <p>DGHS counts hospitalized cases, so the forecast already counts admissions. The low end uses the lower 90% forecast bound with a {s.lengthOfStay.low}-day stay; the high end uses the upper bound with a {s.lengthOfStay.high}-day stay.
          The law describes a steady average: during a fast rise, beds fill a few days later than admissions.</p>
      </section>
      <section className="grid gap-2 text-sm">
        <h2 className="font-semibold text-primary">Length of stay: {s.lengthOfStay.low}, {s.lengthOfStay.central} and {s.lengthOfStay.high} days</h2>
        <ul className="card grid list-disc gap-3 p-5 pl-9">{s.lengthOfStay.sources.map((src) => <Source key={src.url} src={src} />)}</ul>
      </section>
      <section className="grid gap-2 text-sm">
        <h2 className="font-semibold text-primary">Share treated in Dhaka city: {Math.round(s.cityShare.value * 100)}%{s.cityShare.verification === "unverified_assumption" ? " (assumption)" : ""}</h2>
        <p className="text-secondary">{s.cityShare.basis}</p>
        {s.cityShare.sources.length ? <ul className="card grid list-disc gap-3 p-5 pl-9">{s.cityShare.sources.map((src) => <Source key={src.url} src={src} />)}</ul> : null}
      </section>
      <section className="grid gap-2 text-sm">
        <h2 className="font-semibold text-primary">Share in government hospitals: {Math.round(s.publicShare.value * 100)}%</h2>
        <p className="text-secondary">{s.publicShare.basis}</p>
        <ul className="card grid list-disc gap-3 p-5 pl-9">{s.publicShare.sources.map((src) => <Source key={src.url} src={src} />)}</ul>
      </section>
      <section className="card grid gap-2 p-5 text-sm text-secondary">
        <h2 className="font-semibold text-primary">What this is not</h2>
        <p>No instructions, priority rankings or supply calculations are produced: no validated method exists for them with the data available. Validation against real bed occupancy is future work.</p>
        <p className="font-mono text-xs break-all">Policy {s.policy.version} · {s.policy.sha256} · forecast {s.forecast.forecastSha256}</p>
      </section>
    </div>
  );
}

function Archived() {
  return (
    <section className="card grid gap-2 p-5 text-sm text-secondary">
      <h2 className="font-semibold text-primary">Earlier prototype (archived)</h2>
      <p>The earlier prototype computed supply-depletion horizons, priority scores and planning directives on synthetic data. Those formulas have no validated basis and are no longer used.
        Qualification preparedness evidence: synthetic qualification only, operational use prohibited. The governed 13-hospital cohort and baseline, constrained, and severe scenarios remain verification evidence and never satisfy current authority.</p>
      <p>The historical demonstration lives on the <Link href="/benchmark" className="font-medium text-accent hover:underline">synthetic benchmark page</Link> and in the <Link href="/archive" className="font-medium text-accent hover:underline">archive</Link>.</p>
    </section>
  );
}

export default async function PreparednessPage() {
  const loaded = await load();
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Preparedness" description="How many hospital beds dengue patients may occupy, from the latest approved forecast. A planning scenario, not an instruction." />
      {loaded.status === "ready" ? (
        <PageTabs label="Preparedness sections" sections={[
          { id: "summary", label: "Summary", content: <Summary s={loaded.scenario} /> },
          { id: "hospitals", label: "Hospitals", content: <Hospitals s={loaded.scenario} /> },
          { id: "method", label: "Method and sources", content: <Method s={loaded.scenario} /> },
          { id: "archive", label: "Earlier prototype", content: <Archived /> },
        ]} />
      ) : (
        <div className="grid gap-6"><p className="card p-5 text-secondary">{loaded.reason}</p><Archived /></div>
      )}
    </div>
  );
}
