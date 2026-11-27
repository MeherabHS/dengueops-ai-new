"use client";

import { useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";

type Started = { ok: true; engineAssessmentId: string; jobId: string; statusUrl: string } | { ok: false; error: { message: string } };

/** Starts the significance-tested engine assessment for a validated upload. It proposes; it never adopts. */
export default function EngineAssessmentStarter({ workspaceId, validationRecordSha256 }: { workspaceId: string; validationRecordSha256: string }) {
  const [state, setState] = useState<{ status: "idle" | "starting" | "queued" | "completed" | "failed"; id?: string; message?: string }>({ status: "idle" });

  const start = async () => {
    setState({ status: "starting" });
    try {
      const response = await fetch("/api/runtime/engine-assessments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, validationRecordSha256, contractId: "dhaka_division_dghs_weekly" }),
      });
      const body = (await response.json()) as Started;
      if (!body.ok) throw new Error(body.error.message);
      setState({ status: "queued", id: body.engineAssessmentId });
      for (let attempt = 0; attempt < 900; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const job = await (await fetch(body.statusUrl, { cache: "no-store" })).json();
        if (job.status === "completed") { setState({ status: "completed", id: body.engineAssessmentId }); return; }
        if (job.status === "failed" || job.status === "timed_out") throw new Error(job.error?.message ?? "The engine assessment did not complete.");
      }
    } catch (reason) {
      setState({ status: "failed", message: reason instanceof Error ? reason.message.slice(0, 300) : "The engine assessment could not be started." });
    }
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-4 text-sm">
      <p className="font-semibold text-primary">Significance-tested engine assessment</p>
      <p className="mt-1 text-secondary">Compares count-appropriate models, a SARIMAX reference and naive baselines with Diebold–Mariano tests and interval scores. Evidence only; a person decides.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {state.status === "idle" || state.status === "failed" ? <Button onClick={start}>Run engine assessment</Button> : null}
        {state.status === "starting" || state.status === "queued" ? <span className="text-secondary">Engine assessment running…</span> : null}
        {state.id ? <Link className="font-semibold text-accent underline" href={`/validation?engineAssessmentId=${state.id}`}>{state.status === "completed" ? "Open engine evidence" : "Evidence page"}</Link> : null}
        {state.status === "failed" ? <span className="text-destructive">{state.message}</span> : null}
      </div>
    </div>
  );
}
