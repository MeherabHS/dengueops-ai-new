import Link from "next/link";
import { CheckCircle2, ShieldCheck, Database, FlaskConical } from "lucide-react";
import { PROJECT_TITLE, PROJECT_SUBTITLE } from "@/lib/constants";

export const metadata = {
  title: `${PROJECT_TITLE} — governed dengue forecasting`,
  description: "Governed, evidence-bound dengue forecasting and preparedness research platform for Dhaka.",
};

const WORKFLOW = [
  { step: "Upload", detail: "Dengue and climate history is validated in an isolated workspace." },
  { step: "Assess", detail: "Every registered model is compared on one precommitted rolling-origin plan." },
  { step: "Decide", detail: "A person approves the technical winner or a justified alternative. Nothing is adopted automatically." },
  { step: "Forecast", detail: "Only an authorized, verified model produces a forecast, with its uncertainty stated." },
  { step: "Monitor", detail: "Observed outcomes are scored against forecasts to detect degradation." },
];

const PRINCIPLES = [
  { icon: ShieldCheck, title: "Fail-closed", text: "Missing, stale or tampered evidence stops the workflow instead of being silently accepted." },
  { icon: Database, title: "Evidence-bound", text: "Every assessment, decision and forecast is committed once and verified by content hash before use." },
  { icon: CheckCircle2, title: "Human-authorized", text: "The system proposes; a Super User decides. Model choices are never adopted automatically." },
  { icon: FlaskConical, title: "Scientifically grounded", text: "Methods without a validated basis are labelled and kept out of scientific claims." },
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-6xl space-y-12 px-4 py-12 sm:px-6 lg:px-8">
      <section>
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">Research prototype · not for clinical use</p>
        <h1 className="mt-3 text-4xl font-bold text-primary">{PROJECT_TITLE}</h1>
        <p className="mt-3 max-w-3xl text-lg text-secondary">{PROJECT_SUBTITLE}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/dashboard" className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90">Open overview</Link>
          <Link href="/forecast" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold text-primary hover:bg-muted">Assess a dataset</Link>
          <Link href="/validation" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold text-primary hover:bg-muted">Review evidence</Link>
        </div>
      </section>

      <section aria-labelledby="workflow-heading">
        <h2 id="workflow-heading" className="text-2xl font-bold text-primary">Governed workflow</h2>
        <ol className="mt-5 grid gap-4 md:grid-cols-5">
          {WORKFLOW.map((item, index) => (
            <li key={item.step} className="rounded-xl border border-border bg-surface p-4">
              <p className="text-xs font-semibold text-accent">Step {index + 1}</p>
              <p className="mt-1 font-semibold text-primary">{item.step}</p>
              <p className="mt-2 text-sm text-secondary">{item.detail}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="principles-heading">
        <h2 id="principles-heading" className="text-2xl font-bold text-primary">What makes it governed</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {PRINCIPLES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-3 rounded-xl border border-border bg-surface p-5">
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
              <div><p className="font-semibold text-primary">{title}</p><p className="mt-1 text-sm text-secondary">{text}</p></div>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="data-scope-heading" className="rounded-2xl border border-warning/25 bg-warning/10 p-6">
        <h2 id="data-scope-heading" className="text-xl font-bold text-primary">Current data scope</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-secondary">
          <li>Dataset assessment and model-selection decisions accept real retrospective DGHS surveillance for Dhaka Division (2022–2026).</li>
          <li>Each page labels its data source. Bundled demonstration data are synthetic and live on the <Link href="/benchmark" className="font-semibold text-accent underline">synthetic benchmark</Link> page.</li>
          <li>Outputs are research evidence, not epidemiological validation, institutional approval or clinical guidance.</li>
        </ul>
        <p className="mt-4 text-sm text-secondary">Read the <Link href="/methodology" className="font-semibold text-accent underline">methodology</Link>, <Link href="/assumptions" className="font-semibold text-accent underline">assumptions</Link> and <Link href="/ethics" className="font-semibold text-accent underline">ethics statement</Link>.</p>
      </section>
    </div>
  );
}
