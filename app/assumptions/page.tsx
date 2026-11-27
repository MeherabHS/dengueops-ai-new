import type { Metadata } from "next";
import PageHeader from "@/components/layout/PageHeader";
import PageTabs from "@/components/layout/PageTabs";
import CoreAssumptionsTable from "@/components/assumptions/CoreAssumptionsTable";
import DataBoundaryTable from "@/components/assumptions/DataBoundaryTable";
import OperationalWorkflowAssumption from "@/components/assumptions/OperationalWorkflowAssumption";
import LimitationsSection from "@/components/assumptions/LimitationsSection";
import FutureValidationRoadmap from "@/components/assumptions/FutureValidationRoadmap";

export const metadata: Metadata = {
  title: "Assumptions",
  description: "The assumptions, data boundaries and limitations behind DengueOps AI forecasts and planning indicators.",
};

const KEY_POINTS = [
  "Forecasts use DGHS-reported hospitalized cases for Dhaka Division; unreported or outpatient cases are not included.",
  "Past counts can be revised after publication; monitoring reports any revisions it finds.",
  "Climate inputs are weekly averages for the division; local conditions can differ.",
  "Forecast ranges come from past forecast errors and assume the near future behaves like the recent past.",
  "Planning indicators (beds, supplies) are demonstrations on synthetic data until validated with real hospital data.",
];

function Summary() {
  return (
    <div className="grid gap-6">
      <p className="max-w-3xl text-secondary">The most important assumptions in plain terms. The other tabs give the full detail.</p>
      <ul className="card divide-y divide-border">
        {KEY_POINTS.map((point) => <li key={point} className="p-4 text-primary">{point}</li>)}
      </ul>
    </div>
  );
}

export default function AssumptionsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader title="Assumptions" description="What the forecasts and planning indicators assume, and where their limits are." />
      <PageTabs label="Assumption sections" sections={[
        { id: "summary", label: "Summary", content: <Summary /> },
        { id: "core", label: "Core assumptions", content: <CoreAssumptionsTable /> },
        { id: "data", label: "Real vs synthetic", content: <DataBoundaryTable /> },
        { id: "workflow", label: "Workflow", content: <OperationalWorkflowAssumption /> },
        { id: "limits", label: "Limitations", content: <LimitationsSection /> },
        { id: "roadmap", label: "Roadmap", content: <FutureValidationRoadmap /> },
      ]} />
    </div>
  );
}
