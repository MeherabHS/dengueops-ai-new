import EvidenceTabs from "@/components/evidence/EvidenceTabs";
import FacilityReadinessView from "@/components/dashboard/FacilityReadinessView";
import DirectiveTable from "@/components/dashboard/DirectiveTable";
import DataModeLabel from "@/components/layout/DataModeLabel";
import { preparednessViewModel } from "@/lib/demo-data";

export const metadata = {
  title: "Synthetic benchmark",
  description: "Deterministic synthetic benchmark evidence retained for historical comparison.",
};

/** All bundled synthetic evidence lives here, separate from runtime and real-data pages. */
export default function BenchmarkPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      <header className="rounded-2xl border border-warning/25 bg-warning/10 p-6">
        <DataModeLabel mode="synthetic_benchmark" />
        <h1 className="mt-4 text-3xl font-bold text-primary">Synthetic benchmark</h1>
        <p className="mt-2 max-w-3xl text-sm text-secondary">
          Deterministic synthetic benchmark evidence retained for historical comparison. It demonstrates pipeline
          capability, not real-world epidemiological validity, and it is never current operational authority.
        </p>
      </header>
      <section aria-labelledby="benchmark-validation-heading">
        <h2 id="benchmark-validation-heading" className="mb-5 text-2xl font-bold text-primary">Historical benchmark evidence</h2>
        <EvidenceTabs />
      </section>
      <section aria-labelledby="benchmark-preparedness-heading" className="space-y-6">
        <div>
          <h2 id="benchmark-preparedness-heading" className="text-2xl font-bold text-primary">Historical preparedness demonstration</h2>
          <p className="mt-2 text-sm text-secondary">
            Bundled directives are historical demonstration evidence, not current hospital availability or operational preparedness.
          </p>
        </div>
        <FacilityReadinessView directives={preparednessViewModel.facilities} />
        <section>
          <h3 className="mb-4 text-lg font-bold text-primary">Historical planning suggestions</h3>
          <DirectiveTable directives={preparednessViewModel.facilities} />
        </section>
      </section>
    </div>
  );
}
