import Link from "next/link";
import PageHeader from "@/components/layout/PageHeader";
import EngineAssessmentPanel from "@/components/validation/EngineAssessmentPanel";
import EngineForecastList from "@/components/validation/EngineForecastList";

export const metadata = { title: "Evidence" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function EvidencePage({ searchParams }: { searchParams: Promise<{ engineAssessmentId?: string | string[]; assessmentId?: string | string[] }> }) {
  const query = await searchParams;
  const supplied = Array.isArray(query.engineAssessmentId) ? null : query.engineAssessmentId;
  const engineAssessmentId = supplied && UUID.test(supplied) ? supplied : null;
  const classic = Array.isArray(query.assessmentId) ? null : query.assessmentId;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <PageHeader
        title={engineAssessmentId ? "Assessment evidence" : "Evidence"}
        description={engineAssessmentId
          ? "How every model performed on this data, what the governed search proposes, and the forecast you approved."
          : "Model assessments and approved forecasts. Every record is saved once and verified before it is shown."}
        actions={engineAssessmentId ? <Link href="/validation" className="text-sm font-medium text-accent hover:underline">All evidence</Link> : null}
      />
      {classic && UUID.test(classic) ? (
        <p role="note" className="mb-6 rounded-md border border-border bg-surface-muted p-4 text-sm text-secondary">
          This link points to a classic assessment. <Link className="font-medium text-accent hover:underline" href={`/archive/evidence?assessmentId=${classic}`}>Open it in the archive</Link>.
        </p>
      ) : null}
      {engineAssessmentId ? (
        <EngineAssessmentPanel engineAssessmentId={engineAssessmentId} />
      ) : (
        <div className="grid gap-10">
          <section aria-labelledby="forecasts-heading" className="grid gap-3">
            <h2 id="forecasts-heading" className="text-lg font-semibold text-primary">Approved forecasts</h2>
            <EngineForecastList />
          </section>
          <section aria-labelledby="assessments-heading" className="grid gap-3">
            <h2 id="assessments-heading" className="text-lg font-semibold text-primary">Model assessments</h2>
            <EngineAssessmentPanel engineAssessmentId={null} />
          </section>
          <p className="text-sm text-secondary">
            Earlier records from the classic workflow and the synthetic demonstration are in the <Link className="font-medium text-accent hover:underline" href="/archive">archive</Link>.
          </p>
        </div>
      )}
    </div>
  );
}
