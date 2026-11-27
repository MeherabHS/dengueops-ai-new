import Link from "next/link";
import EngineWorkflow from "@/components/forecast/EngineWorkflow";
import PageHeader from "@/components/layout/PageHeader";
import { loadRuntimeEngineContract, type RuntimeEngineContract } from "@/lib/runtime/engine-contract";

export const metadata = { title: "Forecasting" };
export const dynamic = "force-dynamic";

export default async function ForecastPage() {
  let contract: RuntimeEngineContract | null = null;
  try { contract = await loadRuntimeEngineContract(process.cwd()); } catch { contract = null; }
  const unit = contract?.frequency === "monthly" ? "month" : "week";
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title="Forecasting"
        description={contract
          ? `Upload the latest data, compare forecasting models, approve one, and get a ${contract.horizonPeriods}-${unit} forecast with its uncertainty. Nothing is adopted until you approve it.`
          : "Upload data, compare forecasting models, approve one, and get a forecast with its uncertainty."}
      />
      {contract ? <EngineWorkflow contract={contract} /> : (
        <p className="card p-5 text-secondary">The dataset contract for uploads could not be verified, so uploads are closed. See the <Link href="/methodology#validation" className="font-medium text-accent hover:underline">methodology</Link>.</p>
      )}
    </div>
  );
}
