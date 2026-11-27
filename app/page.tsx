import Image from "next/image";
import Link from "next/link";
import { BarChart3, CheckCircle2, ClipboardCheck, LineChart, ShieldCheck, Upload } from "lucide-react";
import { PROJECT_TITLE } from "@/lib/constants";

export const metadata = {
  title: `${PROJECT_TITLE}: dengue forecasting for Dhaka`,
  description: "Two-week dengue hospitalization forecasts for Dhaka Division, with the evidence behind every forecast and a person approving each one.",
};

const STEPS = [
  { icon: Upload, title: "Upload", text: "Add the latest weekly dengue and climate data." },
  { icon: BarChart3, title: "Compare", text: "Thirteen models forecast past weeks; the system tests which is genuinely better." },
  { icon: ClipboardCheck, title: "Approve", text: "A public-health officer reviews the evidence and approves one model." },
  { icon: LineChart, title: "Forecast and check", text: "One forecast is issued with its range, then scored when the real count arrives." },
];

const TRUST = [
  "Every forecast traces to a named, recorded approval.",
  "Models are tested on weeks they never saw, against simple rules.",
  "Uncertainty is shown as a range, and checked against reality.",
  "Every result is saved once and verified before it is shown.",
];

export default function HomePage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-16 px-4 py-14 sm:px-6 lg:px-8">
      <section className="grid gap-6">
        <div className="flex items-center gap-4">
          <Image src="/logo-mark-192.png" alt="DengueOps AI logo" width={72} height={72} priority className="h-[72px] w-[72px] drop-shadow-sm" />
          <p className="text-sm font-medium text-accent">Dengue forecasting · Dhaka Division</p>
        </div>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-primary sm:text-5xl">
          See next fortnight&apos;s dengue hospitalizations before they arrive.
        </h1>
        <p className="max-w-2xl text-lg text-secondary">
          {PROJECT_TITLE} forecasts weekly dengue hospitalizations two weeks ahead, shows how reliable each forecast is,
          and keeps a person in charge of every decision.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard" className="rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-on-accent hover:bg-accent-strong">View the latest forecast</Link>
          <Link href="/methodology" className="rounded-xl border border-border bg-surface px-5 py-3 text-sm font-semibold text-primary hover:bg-surface-muted">How it works</Link>
        </div>
      </section>

      <section aria-labelledby="steps-heading" className="grid gap-6">
        <h2 id="steps-heading" className="text-2xl font-semibold text-primary">From data to a forecast you can trust</h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="card grid content-start gap-3 p-5">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent"><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <p className="font-semibold text-primary">{title}</p>
              <p className="text-sm text-secondary">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="trust-heading" className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-start">
        <div>
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent"><ShieldCheck className="h-5 w-5" aria-hidden="true" /></span>
          <h2 id="trust-heading" className="mt-4 text-2xl font-semibold text-primary">Built to be checked</h2>
          <p className="mt-2 text-secondary">Forecasts inform planning only when people can see why they should trust them.</p>
        </div>
        <ul className="card divide-y divide-border">
          {TRUST.map((item) => (
            <li key={item} className="flex gap-3 p-4 text-primary"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />{item}</li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-surface-muted p-6 text-sm text-secondary ring-1 ring-border">
        <p className="font-semibold text-primary">Research prototype</p>
        <p className="mt-1 max-w-3xl">
          Forecasts use retrospective DGHS surveillance for Dhaka Division and are advisory. They are not clinical guidance and need review by
          qualified public-health staff. Demonstration pages built on synthetic data are labelled as such. Read the{" "}
          <Link href="/methodology" className="font-medium text-accent hover:underline">methodology</Link>, <Link href="/assumptions" className="font-medium text-accent hover:underline">assumptions</Link> and{" "}
          <Link href="/ethics" className="font-medium text-accent hover:underline">ethics statement</Link>.
        </p>
      </section>
    </div>
  );
}
