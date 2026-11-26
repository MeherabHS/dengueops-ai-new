"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ApprovalPanel from "@/components/forecast/ApprovalPanel";
import ModelSuitabilitySummary from "@/components/forecast/ModelSuitabilitySummary";
import ProcessingState from "@/components/forecast/ProcessingState";
import EmptyState from "@/components/ui/EmptyState";
import {
  getDatasetAssessment,
  getRuntimeJob,
  recordAssessmentDecision,
  startApprovedForecast,
} from "@/lib/runtime/client";
import type {
  DatasetAssessmentResultSuccess,
  DecisionChoice,
  DecisionResultSuccess,
} from "@/lib/runtime/contracts";

export default function RuntimeAssessmentWorkflow({ assessmentId }: { assessmentId: string }) {
  const mounted = useRef(true);
  const [assessment, setAssessment] = useState<DatasetAssessmentResultSuccess | null>(null);
  const [decision, setDecision] = useState<DecisionResultSuccess | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "queued" | "running" | "committing" | "failed">("loading");
  const [stage, setStage] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await getDatasetAssessment(assessmentId);
    if (!response.ok) throw new Error(response.error.message);
    if (mounted.current) {
      setAssessment(response);
      setStatus("ready");
      setError(null);
    }
    return response;
  }, [assessmentId]);

  useEffect(() => {
    mounted.current = true;
    void refresh().catch((reason: unknown) => {
      if (mounted.current) {
        setStatus("failed");
        setError(reason instanceof Error ? reason.message : "The committed assessment could not be verified.");
      }
    });
    return () => { mounted.current = false; };
  }, [refresh]);

  const recordDecision = async (choice: DecisionChoice, reason: string) => {
    if (!assessment) return;
    setStatus("queued");
    setError(null);
    try {
      const response = await recordAssessmentDecision(assessmentId, {
        decision: choice,
        reason,
        expectedAssessmentSummarySha256: assessment.integrity.assessmentSummarySha256,
      });
      if (!response.ok) throw new Error(response.error.message);
      if (mounted.current) {
        setDecision(response);
        setStatus("ready");
      }
      await refresh();
    } catch (reasonValue) {
      if (mounted.current) {
        setStatus("failed");
        setError(reasonValue instanceof Error ? reasonValue.message : "The trusted-internal decision could not be recorded.");
      }
    }
  };

  const runApprovedForecast = async () => {
    if (!assessment) return;
    const recorded = decision ?? assessment.workflow.decision;
    if (!recorded?.forecastAuthorized || recorded.authorizationStatus !== "available") return;
    setStatus("queued");
    setError(null);
    try {
      const started = await startApprovedForecast(recorded.decisionId, {
        expectedDecisionCommitSha256: recorded.decisionCommitSha256,
      });
      if (!started.ok) throw new Error(started.error.message);
      let delay = 2000;
      while (mounted.current) {
        const job = await getRuntimeJob(started.jobId);
        if (!job.ok) throw new Error(job.error.message);
        setStage(job.progress);
        if (job.status === "queued" || job.status === "running" || job.status === "committing") setStatus(job.status);
        if (job.status === "completed") {
          if (job.jobKind !== "approved_forecast" || job.committedRunId !== started.runId) throw new Error("The approved worker completed without the expected immutable run.");
          setDecision(null);
          await refresh();
          setStage("completed");
          return;
        }
        if (job.status === "failed" || job.status === "timed_out" || job.status === "cancelled") throw new Error(job.error?.message ?? `The approved forecast ended with ${job.status}.`);
        await new Promise((resolve) => window.setTimeout(resolve, delay));
        delay = Math.min(10000, Math.round(delay * 1.35));
      }
    } catch (reasonValue) {
      if (mounted.current) {
        setStatus("failed");
        setError(reasonValue instanceof Error ? reasonValue.message : "The selected-model forecast failed.");
      }
    }
  };

  if (status === "loading") return <section className="rounded-xl border border-border-subtle bg-surface p-5"><p className="text-sm text-ink-muted">Loading and verifying committed uploaded assessment evidence…</p></section>;
  if (!assessment) return <EmptyState title="Uploaded assessment unavailable" description={error ?? "The assessment is missing, invalid, incomplete, or failed integrity validation."} />;
  const compatibility = String(assessment.workflow.decisionCompatibilityStatus);
  const realAssessment = assessment.workflow.assessmentPolicy.policyVersion === "p2-v4";
  const selectionRecordOnly = compatibility === "phase2_model_selection_record_available";
  const decisionPolicyAvailable = compatibility === "phase1_decision_policy_available" || compatibility === "phase2_decision_policy_available" || selectionRecordOnly;
  const decisionPolicyVersion = compatibility === "phase1_decision_policy_available" ? "p1.4d-3-e-v1" : compatibility === "phase2_decision_policy_available" ? "p2-v1" : selectionRecordOnly ? "p2-v4" : "unavailable";
  return <section className="space-y-5" aria-labelledby="uploaded-assessment-heading">
    {realAssessment ? <p className="text-sm font-semibold text-primary">Real retrospective DGHS data · Dhaka Division. A decision records a model selection only; forecasting is not enabled.</p> : null}
    <div><p className="text-xs font-semibold uppercase tracking-wider text-accent">Uploaded Dataset Assessment</p><h2 id="uploaded-assessment-heading" className="mt-1 text-2xl font-bold text-primary">Governed multi-model assessment</h2><p className="mt-2 max-w-4xl text-sm text-secondary">This evidence belongs only to assessment {assessmentId}. It is separate from the bundled benchmark, empirical-range calibration, outcome monitoring, and preparedness evidence.</p></div>
    {error ? <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div> : null}
    <ModelSuitabilitySummary assessment={assessment} />
    {assessment.scientificValidation ? <div className="rounded-xl border border-success/25 bg-success/10 p-5"><h3 className="font-semibold text-ink">Temporal validation</h3><dl className="mt-3 grid gap-2 text-sm text-ink-muted md:grid-cols-3"><div><dt className="font-medium text-ink">Temporal validation</dt><dd>Passed</dd></div><div><dt className="font-medium text-ink">Rolling-origin assessment</dt><dd>{assessment.scientificValidation.foldCountCompleted} / {assessment.scientificValidation.foldCountRequired} folds</dd></div><div><dt className="font-medium text-ink">Leakage checks</dt><dd>Passed</dd></div><div><dt className="font-medium text-ink">Dataset revision basis</dt><dd>Latest retrospective snapshot</dd></div></dl><details className="mt-3 text-xs"><summary className="cursor-pointer font-semibold text-ink">Technical evidence</summary><p className="mt-2 font-mono">Target-derived purge: {assessment.scientificValidation.purgeGapWeeks} weeks · Preprocessing: {assessment.scientificValidation.preprocessingScope} · Policy: {assessment.scientificValidation.featureAvailabilityPolicy.policyVersion}</p><p className="mt-1 text-warning">True historical data vintages are unavailable. Qualification is workflow execution evidence, not an untouched scientific holdout.</p></details></div> : null}
    <div className="rounded-xl border border-border-subtle bg-surface p-5"><h3 className="font-semibold text-ink">Dynamic temporal evidence</h3><dl className="mt-3 grid gap-2 text-sm text-ink-muted md:grid-cols-2"><div><dt className="inline font-medium text-ink">Labelled rows: </dt><dd className="inline">{assessment.labelledRows}</dd></div><div><dt className="inline font-medium text-ink">Available folds: </dt><dd className="inline">{assessment.availableFoldCount}</dd></div><div><dt className="inline font-medium text-ink">Planned folds: </dt><dd className="inline">{assessment.foldPolicy.plannedFoldCount}</dd></div><div><dt className="inline font-medium text-ink">Governed range: </dt><dd className="inline">{assessment.foldPolicy.minimumFoldCount}-{assessment.foldPolicy.maximumFoldCount}</dd></div><div><dt className="inline font-medium text-ink">Recent cap: </dt><dd className="inline">{assessment.foldPolicy.foldCapApplied ? "Applied; older history retained in training" : "Not applied"}</dd></div><div><dt className="inline font-medium text-ink">Selected evaluation period: </dt><dd className="inline">{assessment.foldPolicy.selectedEvaluationPeriod.start} to {assessment.foldPolicy.selectedEvaluationPeriod.end}</dd></div></dl><p className="mt-3 text-xs text-warning">Metrics rank models only within this assessment&apos;s immutable common fold plan; values from different periods or fold counts are not directly comparable.</p></div>
    {decisionPolicyAvailable ? <><div className="rounded-xl border border-informational/25 bg-informational/10 p-4 text-sm text-ink-muted"><p>{selectionRecordOnly ? "A governed model-selection decision policy is available. A decision records the selected model only; it authorizes no forecast and does not change the current assignment." : "A governed one-run decision policy is available. Assessment evidence alone does not establish current assignment or current forecast authority."}</p><details className="mt-2 text-xs"><summary className="cursor-pointer font-semibold text-ink">Technical evidence</summary><p className="mt-1 font-mono">Decision policy version: {decisionPolicyVersion}</p></details></div><ApprovalPanel assessment={assessment} decision={decision} workflowDecision={assessment.workflow.decision} busy={["queued","running","committing"].includes(status)} onDecision={(choice, reason) => void recordDecision(choice, reason)} onForecast={() => void runApprovedForecast()} /></> : <div className="rounded-xl border border-warning/25 bg-warning/10 p-5"><h3 className="font-semibold text-ink">Decision policy unavailable</h3><p className="mt-2 text-sm text-ink-muted">No governed decision policy matches this committed assessment identity. Decision, authorization, and selected-model forecast controls fail closed.</p></div>}
    {["queued","running","committing"].includes(status) ? <ProcessingState status={status} stage={stage} workflow="assess_dataset" /> : null}
    {assessment.workflow.decision?.forecastStatus === "committed" ? <div className="rounded-xl border border-success/25 bg-success/10 p-4 text-sm text-secondary">Qualification evidence committed. It remains assessment evidence and does not populate current dashboard authority.</div> : null}
  </section>;
}
