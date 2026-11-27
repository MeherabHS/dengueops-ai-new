import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import PageTabs from "@/components/layout/PageTabs";
import PipelineOverview from "@/components/methodology/PipelineOverview";
import DataInputLayer from "@/components/methodology/DataInputLayer";
import FeatureEngineeringSection from "@/components/methodology/FeatureEngineeringSection";
import ValidationMethodSection from "@/components/methodology/ValidationMethodSection";
import OperationalLogicSection from "@/components/methodology/OperationalLogicSection";
import LimitationsSection from "@/components/methodology/LimitationsSection";

export const metadata: Metadata = {
  title: "Methodology",
  description: "How DengueOps AI forecasts dengue hospitalizations for Dhaka Division, tests models fairly, and keeps a person in charge of every forecast.",
};

const STEPS = [
  { title: "1. Prepare the data", text: "Weekly hospitalized dengue cases (DGHS) are joined with weekly rainfall, temperature and humidity. Each forecast uses recent case counts, seasonal patterns and climate from earlier weeks." },
  { title: "2. Compare models fairly", text: "Thirteen models, from simple rules such as “same as last week” to tree ensembles and a seasonal time-series model, each forecast past weeks using only the data that existed at the time." },
  { title: "3. Test whether differences are real", text: "A difference in error is only called real when a statistical test (Diebold–Mariano with a small-sample correction, adjusted for multiple comparisons) supports it." },
  { title: "4. Tune without fooling ourselves", text: "Settings are tuned on earlier weeks and judged on later weeks the search never saw, so tuning cannot simply memorize the past." },
  { title: "5. A person approves", text: "The system recommends; a public-health officer approves one model. Each approval issues exactly one forecast and is recorded permanently." },
  { title: "6. Check against reality", text: "When the real count is published, the forecast is scored: how far off it was and whether the stated range contained it." },
];

function HowItWorks() {
  return (
    <div className="grid gap-8">
      <section className="grid gap-3">
        <h2 className="text-xl font-semibold text-primary">How forecasting works</h2>
        <p className="max-w-3xl text-secondary">
          DengueOps AI forecasts weekly dengue hospitalizations in Dhaka Division two weeks ahead. Every forecast comes with a range that shows
          its uncertainty, the evidence that the chosen model is genuinely better than simple alternatives, and a record of who approved it.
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
        <p><span className="font-medium text-primary">Mean absolute error</span>: the average number of cases a forecast was off by.</p>
        <p><span className="font-medium text-primary">50% / 90% range</span>: the forecast range expected to contain the real count half / nine-tenths of the time. Coverage shows how often it actually did.</p>
        <p><span className="font-medium text-primary">Interval score</span>: one number that rewards ranges that are both narrow and right (lower is better).</p>
      </section>
      <p className="text-sm text-secondary">
        The other tabs document the full analytical pipeline, including the demonstration planning formulas. See the{" "}
        <Link href="/assumptions" className="font-medium text-accent hover:underline">assumptions</Link> and{" "}
        <Link href="/ethics" className="font-medium text-accent hover:underline">ethics statement</Link> for the boundaries of use.
      </p>
    </div>
  );
}

export default function MethodologyPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Methodology" description="How forecasts are produced, tested and approved. Start with the overview; the other tabs hold the technical detail." />
      <PageTabs label="Methodology sections" sections={[
        { id: "overview", label: "Overview", content: <HowItWorks /> },
        { id: "pipeline", label: "Pipeline", content: <PipelineOverview /> },
        { id: "data", label: "Data", content: <DataInputLayer /> },
        { id: "features", label: "Features", content: <FeatureEngineeringSection /> },
        { id: "validation", label: "Validation", content: <ValidationMethodSection /> },
        { id: "planning", label: "Planning logic", content: <OperationalLogicSection /> },
        { id: "limits", label: "Limitations", content: <LimitationsSection /> },
      ]} />
    </div>
  );
}
