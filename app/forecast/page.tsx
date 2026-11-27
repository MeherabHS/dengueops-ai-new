import EngineWorkflow from "@/components/forecast/EngineWorkflow";
import PageHeader from "@/components/layout/PageHeader";

export const metadata = { title: "Forecasting" };

export default function ForecastPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Forecasting"
        description="Upload the latest Dhaka Division data, compare forecasting models, approve one, and get a two-week forecast with its uncertainty. Nothing is adopted until you approve it."
      />
      <EngineWorkflow />
    </div>
  );
}
