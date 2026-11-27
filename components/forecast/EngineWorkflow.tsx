"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Circle, Loader2, XCircle } from "lucide-react";
import Button from "@/components/ui/Button";
import DatasetUploadPanel from "./DatasetUploadPanel";
import EngineAssessmentPanel from "@/components/validation/EngineAssessmentPanel";
import { UploadedDataChart } from "@/components/validation/EngineCharts";
import { validateEngineDatasets } from "@/lib/runtime/client";
import type { EngineValidationResponse } from "@/lib/runtime/contracts";
import type { RuntimeEngineContract } from "@/lib/runtime/engine-contract";
import type { LocalFilePreview } from "@/lib/forecast-workflow-types";

const RESUME_KEY = "dengueops-engine-workflow";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const STAGES = ["verifying_engine_inputs", "running_engine_candidates", "running_governed_automl_search", "committing_engine_evidence"];
const PROGRESS: Record<string, string> = {
  queued: "Waiting for the analytics worker",
  preparing_engine_assessment: "Preparing",
  verifying_engine_inputs: "Checking the uploaded data",
  running_engine_candidates: "Comparing 13 forecasting models",
  running_governed_automl_search: "Tuning models (governed AutoML search)",
  committing_engine_evidence: "Saving the evidence",
};

type Step = "upload" | "assess" | "review";
type Validation = EngineValidationResponse;

function StepMarker({ state, label, detail }: { state: "done" | "current" | "todo"; label: string; detail: string }) {
  const Icon = state === "done" ? CheckCircle2 : Circle;
  return (
    <li className="flex gap-3">
      <Icon className={state === "todo" ? "mt-0.5 h-5 w-5 text-muted" : "mt-0.5 h-5 w-5 text-accent"} aria-hidden="true" />
      <div>
        <p className={state === "todo" ? "text-sm font-medium text-muted" : "text-sm font-semibold text-primary"}>
          {label}{state === "current" ? <span className="sr-only"> (current step)</span> : null}
        </p>
        <p className="text-xs text-secondary">{detail}</p>
      </div>
    </li>
  );
}

/** The upload expectations come from the governed dataset contract passed in by the page (no column or place literals here). */
export default function EngineWorkflow({ contract }: { contract: RuntimeEngineContract }) {
  const needsClimate = contract.requiredColumns.climate !== null;
  const unit = contract.frequency === "weekly" ? "Weeks" : "Months";
  const [files, setFiles] = useState<{ dengue?: LocalFilePreview; climate?: LocalFilePreview }>({});
  const [validation, setValidation] = useState<Validation | null>(null);
  const [validating, setValidating] = useState(false);
  const [assessmentId, setAssessmentId] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [scoring, setScoring] = useState<string | null>(null);
  const [series, setSeries] = useState<{ dates: string[]; cases: number[] }>({ dates: [], cases: [] });

  // Read the uploaded weekly case series for the preview chart (the server check remains authoritative).
  const readSeries = async (file: File) => {
    try {
      const lines = (await file.text()).split(/\r?\n/).filter(Boolean);
      const head = lines[0].split(",");
      const di = head.indexOf(contract.periodColumn), ci = head.indexOf(contract.targetColumn);
      if (di < 0 || ci < 0) return;
      const rows = lines.slice(1).map((l) => l.split(",")).filter((r) => r[di] && r[ci] !== undefined && r[ci] !== "");
      setSeries({ dates: rows.map((r) => r[di]), cases: rows.map((r) => Number(r[ci])) });
    } catch {
      setSeries({ dates: [], cases: [] });
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = localStorage.getItem(RESUME_KEY);
        if (saved && UUID.test(saved)) setAssessmentId(saved);
      } catch {
        // Storage unavailable: start a fresh workflow.
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const step: Step = assessmentId && !progress ? "review" : validation?.status === "ready" ? "assess" : "upload";
  const ready = Boolean(files.dengue && !files.dengue.missingColumns.length && (!needsClimate || (files.climate && !files.climate.missingColumns.length)));

  const validate = async () => {
    if (!files.dengue || (needsClimate && !files.climate)) return;
    setValidating(true); setFailure(null); setValidation(null);
    try {
      const response = await validateEngineDatasets({ contractId: contract.contractId, dengueFile: files.dengue.file, climateFile: needsClimate ? files.climate?.file : null });
      if (!response.ok) throw new Error(response.error.message);
      setValidation(response);
      if (response.status === "ready") void readSeries(files.dengue.file);
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : "The files could not be checked.");
    } finally {
      setValidating(false);
    }
  };

  const assess = async () => {
    if (!validation) return;
    setFailure(null); setProgress("queued");
    try {
      const response = await fetch("/api/runtime/engine-assessments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: validation.workspaceId, validationRecordSha256: validation.validationRecordSha256, contractId: contract.contractId }),
      });
      const body = await response.json();
      if (!response.ok || !body.ok) throw new Error(body?.error?.message ?? "The assessment could not be started.");
      for (let attempt = 0; attempt < 1800; attempt += 1) {
        const job = await (await fetch(body.statusUrl, { cache: "no-store" })).json();
        if (job.status === "completed") {
          setAssessmentId(body.engineAssessmentId); setProgress(null);
          try { localStorage.setItem(RESUME_KEY, body.engineAssessmentId); } catch { /* optional */ }
          return;
        }
        if (job.status === "failed" || job.status === "timed_out") throw new Error(job.error?.message ?? "The assessment did not complete.");
        setProgress(String(job.progress ?? "queued"));
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      throw new Error("The assessment is taking longer than expected. Check the Evidence page later.");
    } catch (reason) {
      setProgress(null);
      setFailure(reason instanceof Error ? reason.message : "The assessment could not be started.");
    }
  };

  const scoreEarlierForecasts = async () => {
    if (!validation) return;
    setScoring("Scoring earlier forecasts…");
    try {
      const list = await (await fetch("/api/runtime/engine-forecasts", { cache: "no-store" })).json();
      const items: Array<{ forecastId: string }> = list.ok ? list.items : [];
      let scored = 0;
      for (const item of items) {
        const response = await fetch(`/api/runtime/engine-forecasts/${item.forecastId}/monitoring`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId: validation.workspaceId, validationRecordSha256: validation.validationRecordSha256 }),
        });
        if (response.ok) scored += 1;
      }
      setScoring(items.length ? `Scored ${scored} of ${items.length} approved forecasts against this upload. Results appear on each forecast.` : "There are no approved forecasts to score yet.");
    } catch {
      setScoring("Earlier forecasts could not be scored.");
    }
  };

  const startOver = () => {
    setAssessmentId(null); setValidation(null); setFiles({}); setFailure(null); setScoring(null);
    try { localStorage.removeItem(RESUME_KEY); } catch { /* optional */ }
  };

  const errors = validation?.issues.filter((issue) => issue.severity === "error") ?? [];
  const warnings = validation?.issues.filter((issue) => issue.severity !== "error") ?? [];

  return (
    <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside aria-label="Workflow steps">
        <ol className="grid gap-4 lg:sticky lg:top-20">
          <StepMarker state={step === "upload" ? "current" : "done"} label="1. Upload data" detail={`${contract.frequency === "weekly" ? "Weekly" : "Monthly"} dengue cases${needsClimate ? " and climate" : ""}`} />
          <StepMarker state={step === "assess" ? "current" : step === "review" ? "done" : "todo"} label="2. Assess models" detail="13 models compared and tuned; significance tested" />
          <StepMarker state={step === "review" ? "current" : "todo"} label="3. Review and approve" detail="You approve one model; it issues one forecast" />
          <StepMarker state={step === "review" ? "current" : "todo"} label="4. Monitor" detail="Score forecasts when newer data arrives" />
        </ol>
      </aside>

      <div className="grid min-w-0 gap-6">
        {failure ? (
          <div role="alert" className="flex gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
            <XCircle className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <p className="text-primary">{failure}</p>
          </div>
        ) : null}

        {step !== "review" ? (
          <section aria-labelledby="upload-heading" className="rounded-md border border-border bg-surface p-5">
            <h2 id="upload-heading" className="text-lg font-semibold text-primary">Upload data</h2>
            <p className="mt-1 text-sm text-secondary">{needsClimate ? "One file of dengue cases and one of climate, for the same periods." : "One file of dengue cases."} The dataset contract ({contract.version}) lists the columns each file needs: {contract.requiredColumns.dengue.join(", ")}{contract.requiredColumns.climate ? `; climate: ${contract.requiredColumns.climate.join(", ")}` : ""}.</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <DatasetUploadPanel kind="dengue" requiredColumns={contract.requiredColumns.dengue} preview={files.dengue} onChange={(preview) => { setFiles((f) => ({ ...f, dengue: preview })); setValidation(null); }} onRemove={() => { setFiles((f) => ({ ...f, dengue: undefined })); setValidation(null); }} />
              {contract.requiredColumns.climate ? <DatasetUploadPanel kind="climate" requiredColumns={contract.requiredColumns.climate} preview={files.climate} onChange={(preview) => { setFiles((f) => ({ ...f, climate: preview })); setValidation(null); }} onRemove={() => { setFiles((f) => ({ ...f, climate: undefined })); setValidation(null); }} /> : null}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button onClick={validate} disabled={!ready || validating}>{validating ? "Checking files…" : "Check files"}</Button>
            </div>
          </section>
        ) : null}

        {validation ? (
          <section aria-labelledby="check-heading" className="rounded-md border border-border bg-surface p-5">
            <h2 id="check-heading" className="text-lg font-semibold text-primary">Data check</h2>
            <dl className="mt-3 grid gap-4 text-sm sm:grid-cols-4">
              <div><dt className="text-secondary">Result</dt><dd className={validation.status === "ready" ? "font-semibold text-success" : "font-semibold text-destructive"}>{validation.status === "ready" ? "Accepted" : "Not accepted"}</dd></div>
              <div><dt className="text-secondary">{unit}</dt><dd className="font-semibold tabular-nums text-primary">{validation.counts.caseRows}</dd></div>
              <div><dt className="text-secondary">Test {unit.toLowerCase()}</dt><dd className="font-semibold tabular-nums text-primary">{validation.counts.testPeriods} <span className="text-xs font-normal text-secondary">(needs {validation.eligibility.engineAssessment.minimumTestPeriods})</span></dd></div>
              <div><dt className="text-secondary">Period</dt><dd className="font-semibold text-primary">{validation.acceptedPeriod ? `${validation.acceptedPeriod.start} to ${validation.acceptedPeriod.end}` : "—"}</dd></div>
            </dl>
            {errors.length || warnings.length ? (
              <ul className="mt-4 grid gap-1 text-sm">
                {[...errors, ...warnings].slice(0, 8).map((issue, index) => (
                  <li key={`${issue.code}-${index}`} className={issue.severity === "error" ? "text-destructive" : "text-warning"}>{issue.severity === "error" ? "Error" : "Note"}: {issue.message}</li>
                ))}
              </ul>
            ) : null}
            {validation.status === "ready" && series.dates.length ? <div className="mt-5 border-t border-border pt-4"><UploadedDataChart dates={series.dates} cases={series.cases} /></div> : null}
            {progress ? (
              <ol className="mt-5 grid gap-2 border-t border-border pt-4 text-sm" aria-live="polite">
                {STAGES.map((stage) => {
                  const index = STAGES.indexOf(progress), mine = STAGES.indexOf(stage);
                  const state = index < 0 ? "todo" : mine < index ? "done" : mine === index ? "current" : "todo";
                  return (
                    <li key={stage} className="flex items-center gap-2">
                      {state === "done" ? <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" /> : state === "current" ? <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" /> : <Circle className="h-4 w-4 text-muted" aria-hidden="true" />}
                      <span className={state === "todo" ? "text-muted" : "text-primary"}>{PROGRESS[stage]}</span>
                    </li>
                  );
                })}
              </ol>
            ) : null}
            {validation.status === "ready" ? (
              <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <Button onClick={assess} disabled={Boolean(progress)}>
                  {progress ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{PROGRESS[progress] ?? "Working"}</> : "Assess models"}
                </Button>
                <Button variant="secondary" onClick={scoreEarlierForecasts}>Score earlier forecasts with this data</Button>
                {progress ? <p className="text-xs text-secondary" aria-live="polite">This usually takes 3 to 6 minutes.</p> : null}
                {scoring ? <p className="w-full text-sm text-secondary" aria-live="polite">{scoring}</p> : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {step === "review" && assessmentId ? (
          <section aria-labelledby="review-heading" className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="review-heading" className="text-lg font-semibold text-primary">Review and approve</h2>
              <Button variant="secondary" onClick={startOver}>Start a new assessment</Button>
            </div>
            <EngineAssessmentPanel engineAssessmentId={assessmentId} />
          </section>
        ) : null}
      </div>
    </div>
  );
}
