import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import AuthorsSection from "@/components/ui/AuthorsSection";
import { PROJECT_TITLE } from "@/lib/constants";

export const metadata: Metadata = { title: "About" };

const AUDIENCES = [
  { role: "Public-health officers", text: "See the latest forecast and its range, review the evidence, and approve the model used." },
  { role: "Hospital planners", text: "Use forecasts to anticipate pressure. Planning indicators are demonstrations until validated with real hospital data." },
  { role: "Researchers", text: "Inspect every model comparison, significance test and tuning result, and reproduce them from the saved records." },
];

const NOT = [
  "Not clinical decision support: no patient data, diagnosis or triage.",
  "Not autonomous: nothing is adopted until a person approves it.",
  "Not a real-time feed: it analyses the weekly data you upload.",
  "Not yet prospectively validated: forecasts are research evidence.",
];

export default function AboutPage() {
  return (
    <div className="mx-auto grid max-w-5xl gap-12 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <PageHeader title={`About ${PROJECT_TITLE}`} description="A research platform for governed, evidence-backed dengue forecasting in Dhaka Division." />
        <section className="grid gap-4">
          <h2 className="text-xl font-semibold text-primary">What it contributes</h2>
          <p className="max-w-3xl text-secondary">
            Many dengue forecasting studies pick a model once and report its accuracy. {PROJECT_TITLE} turns forecasting into a governed
            process: models are compared on weeks they never saw, differences are tested statistically, tuning is checked for overfitting,
            a person approves each forecast, and every forecast is later scored against the reported count. Every step is recorded so it
            can be audited and reproduced.
          </p>
          <p className="max-w-3xl text-secondary">
            Hospital preparedness indicators (beds and supplies) are a planned extension. They are shown as demonstrations until their
            formulas are validated with real Dhaka hospital data.
          </p>
        </section>
      </div>

      <section className="grid gap-4" aria-labelledby="audience-heading">
        <h2 id="audience-heading" className="text-xl font-semibold text-primary">Who it is for</h2>
        <ul className="grid gap-4 md:grid-cols-3">
          {AUDIENCES.map((a) => (
            <li key={a.role} className="card p-5"><p className="font-semibold text-primary">{a.role}</p><p className="mt-2 text-sm text-secondary">{a.text}</p></li>
          ))}
        </ul>
      </section>

      <section className="grid gap-4" aria-labelledby="not-heading">
        <h2 id="not-heading" className="text-xl font-semibold text-primary">What it is not</h2>
        <ul className="card divide-y divide-border">
          {NOT.map((item) => <li key={item} className="p-4 text-primary">{item}</li>)}
        </ul>
        <p className="text-sm text-secondary">
          Read the <Link href="/methodology" className="font-medium text-accent hover:underline">methodology</Link>,{" "}
          <Link href="/assumptions" className="font-medium text-accent hover:underline">assumptions</Link> and{" "}
          <Link href="/ethics" className="font-medium text-accent hover:underline">ethics statement</Link>.
        </p>
      </section>

      <AuthorsSection />
    </div>
  );
}
