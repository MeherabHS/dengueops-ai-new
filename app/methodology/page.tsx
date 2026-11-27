import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import PageTabs from "@/components/layout/PageTabs";
import OperationalLogicSection from "@/components/methodology/OperationalLogicSection";
import { Architecture, DataAndModels, EngineLimitations, GovernanceEngine, TestingAndResults, ValidationEngine } from "@/components/methodology/EngineMethodology";

export const metadata: Metadata = {
  title: "Methodology",
  description: "How DengueOps AI checks data, compares and tunes forecasting models, governs every result and keeps a person in charge of every forecast.",
};

const STEPS = [
  { title: "1. Check the data", text: "The validation engine checks the uploaded weekly cases and climate: layout, dates, gaps, ranges, and whether they match the dataset contract." },
  { title: "2. Compare models fairly", text: "Thirteen models, from simple rules such as “same as last week” to tree ensembles and a seasonal time-series model, forecast past weeks using only the data that existed at the time." },
  { title: "3. Tune without fooling ourselves", text: "The AutoML search tunes each model on earlier weeks and judges it on later weeks the search never saw." },
  { title: "4. Test whether differences are real", text: "A difference in error is only called real when a statistical test (Diebold–Mariano with a small-sample correction, adjusted for multiple comparisons) supports it." },
  { title: "5. A person approves", text: "The system proposes; a public-health officer approves one model. Each approval issues exactly one forecast and is recorded permanently." },
  { title: "6. Check against reality", text: "When the real count is published, the forecast is scored: how far off it was and whether the stated range contained it." },
];

function HowItWorks() {
  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold text-primary">How forecasting works</h2>
        <p className="max-w-3xl text-secondary">
          DengueOps AI forecasts weekly dengue hospitalizations in Dhaka Division two weeks ahead. Every forecast comes with a range that shows
          its uncertainty, the evidence that the chosen model is better than simple alternatives, and a record of who approved it.
          Two engines make this trustworthy: the <strong className="text-primary">validation engine</strong> decides what data and results can be trusted,
          and the <strong className="text-primary">governance engine</strong> makes every step follow versioned, fingerprinted rules with a person in charge.
        </p>
      </section>
      <ol className="grid gap-4 md:grid-cols-2">
        {STEPS.map((step) => (
          <li key={step.title} className="card p-5">
            <p className="font-semibold text-primary">{step.title}</p>
            <p className="mt-2 text-sm text-secondary">{step.text}</p>
          </li>
        ))}
      </ol>
      <section className="card grid gap-2 p-5 text-sm text-secondary">
        <p className="font-semibold text-primary">What the numbers mean</p>
        <p><span className="font-medium text-primary">Average error (MAE)</span>: the average number of cases a forecast was off by.</p>
        <p><span className="font-medium text-primary">50% / 90% range</span>: the range expected to contain the real count half / nine-tenths of the time. Coverage shows how often it actually did.</p>
        <p><span className="font-medium text-primary">Interval score</span>: one number that rewards ranges that are both narrow and right (lower is better).</p>
      </section>
      <p className="text-sm text-secondary">
        The other tabs explain the architecture, both engines, the data and models, and the test results. See the{" "}
        <Link href="/assumptions" className="font-medium text-accent hover:underline">assumptions</Link> and{" "}
        <Link href="/ethics" className="font-medium text-accent hover:underline">ethics statement</Link> for the boundaries of use.
      </p>
    </div>
  );
}

function PlanningDemo() {
  return (
    <div className="grid gap-6">
      <p className="card p-5 text-sm text-secondary">
        <strong className="text-primary">Synthetic demonstration only.</strong> These planning formulas belong to the hospital-preparedness demonstration,
        which runs on synthetic hospital data. They are not used by the forecasting engine, and forecasts never produce bed or supply instructions.
      </p>
      <OperationalLogicSection />
    </div>
  );
}

export default function MethodologyPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Methodology" description="How data are checked, models compared and tuned, and every forecast governed. Start with the overview; the other tabs hold the detail." />
      <PageTabs label="Methodology sections" sections={[
        { id: "overview", label: "Overview", content: <HowItWorks /> },
        { id: "architecture", label: "Architecture", content: <Architecture /> },
        { id: "validation", label: "Validation engine", content: <ValidationEngine /> },
        { id: "governance", label: "Governance engine", content: <GovernanceEngine /> },
        { id: "data", label: "Data and models", content: <DataAndModels /> },
        { id: "results", label: "Testing and results", content: <TestingAndResults /> },
        { id: "limits", label: "Limitations", content: <EngineLimitations /> },
        { id: "planning", label: "Planning demo", content: <PlanningDemo /> },
      ]} />
    </div>
  );
}
