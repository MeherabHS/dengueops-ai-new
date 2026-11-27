import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { requireSuperUserMutation } from "@/lib/auth/authorization";
import { readBoundedFormData } from "@/lib/http/request-body";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import type { EngineValidationResponse, RuntimeWorkspaceMetadata } from "@/lib/runtime/contracts";
import { loadRuntimeEngineContract } from "@/lib/runtime/engine-contract";
import { errorResponse, RuntimePublicError } from "@/lib/runtime/errors";
import { workspacePaths, type WorkspacePaths } from "@/lib/runtime/paths";
import { appendWorkspaceEvent, createWorkspace, initializeRuntimeRoot, writeExclusive, writeWorkspaceMetadata } from "@/lib/runtime/store";
import { inspectCsvUpload } from "@/lib/runtime/uploads";

export const runtime = "nodejs";

// Contract-driven upload check for the forecasting engine. Every rule (columns, calendar, place, value
// ranges, minimum history) comes from the governed dataset contract; the legacy /api/runtime/validate route
// is unchanged and still serves the archived workflows.

function single<T>(form: FormData, name: string, kind: "string" | "file", optional = false): T | null {
  const values = form.getAll(name);
  if (optional && values.length === 0) return null;
  const ok = values.length === 1 && (kind === "file" ? values[0] instanceof File : typeof values[0] === "string" && values[0].trim() !== "");
  if (!ok) throw new RuntimePublicError("invalid_multipart_fields", "upload", `Exactly one ${name} field is required.`, 400);
  return (kind === "string" ? (values[0] as string).trim() : values[0]) as T;
}

function runValidator(input: { pythonExecutable: string; repositoryRoot: string; timeoutMs: number; paths: WorkspacePaths; workspaceId: string;
  createdAt: string; contractId: string; deploymentId: string; withClimate: boolean }): Promise<void> {
  const script = path.join(/* turbopackIgnore: true */ input.repositoryRoot, "analytics", "runtime_engine_validate.py");
  const args = [script, "--workspace-root", input.paths.root, "--workspace-id", input.workspaceId, "--created-at", input.createdAt,
    "--contract-id", input.contractId, "--deployment-id", input.deploymentId, "--dengue-input", input.paths.dengueOriginal,
    ...(input.withClimate ? ["--climate-input", input.paths.climateOriginal] : []),
    "--canonical-dengue-output", input.paths.dengueCanonical, "--canonical-climate-output", input.paths.climateCanonical,
    "--validation-output", input.paths.validation];
  return new Promise((resolve, reject) => {
    const child = spawn(input.pythonExecutable, args, { shell: false, cwd: input.repositoryRoot, windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: "1" } });
    const stdout: Buffer[] = []; const stderr: Buffer[] = [];
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, input.timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => { if (Buffer.concat(stdout).length < 1_048_576) stdout.push(Buffer.from(chunk)); });
    child.stderr.on("data", (chunk: Buffer) => { if (Buffer.concat(stderr).length < 1_048_576) stderr.push(Buffer.from(chunk)); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", async (code) => {
      clearTimeout(timer);
      await Promise.all([writeFile(input.paths.stdout, Buffer.concat(stdout), { mode: 0o600 }), writeFile(input.paths.stderr, Buffer.concat(stderr), { mode: 0o600 })]).catch(() => undefined);
      if (timedOut) reject(new RuntimePublicError("validation_timeout", "validation", "The upload check timed out.", 504, true));
      else if (code !== 0) reject(new RuntimePublicError("python_validation_failed", "validation", "The upload check could not be completed.", 500, true));
      else resolve();
    });
  });
}

export async function POST(request: Request): Promise<Response> {
  const correlationId = randomUUID();
  let paths: WorkspacePaths | undefined;
  let metadata: RuntimeWorkspaceMetadata | undefined;
  try {
    await requireSuperUserMutation(request);
    const config = loadRuntimeConfig();
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > config.maxUploadBytes * 2 + 1_048_576) throw new RuntimePublicError("request_too_large", "upload", "The upload exceeds the configured request limit.", 413);
    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("multipart/form-data")) {
      throw new RuntimePublicError("multipart_required", "upload", "The upload check requires multipart/form-data.", 415);
    }
    const form = await readBoundedFormData(request, config.maxUploadBytes * 2 + 1_048_576);
    for (const key of form.keys()) {
      if (!["dengueFile", "climateFile", "contractId"].includes(key)) throw new RuntimePublicError("unexpected_multipart_field", "upload", "The upload contains an unexpected field.", 400);
    }
    const contractId = single<string>(form, "contractId", "string")!;
    if (!/^[a-z0-9_]+$/.test(contractId)) throw new RuntimePublicError("invalid_contract", "validation", "The dataset contract identifier is invalid.", 400);
    const contract = await loadRuntimeEngineContract(config.repositoryRoot, contractId);
    const withClimate = contract.requiredColumns.climate !== null;
    const dengueFile = single<File>(form, "dengueFile", "file")!;
    const climateFile = single<File>(form, "climateFile", "file", !withClimate);
    if (!withClimate && climateFile) throw new RuntimePublicError("unexpected_multipart_field", "upload", "This contract does not use a climate file.", 400);
    const dengue = await inspectCsvUpload(dengueFile, config.maxUploadBytes);
    const climate = climateFile ? await inspectCsvUpload(climateFile, config.maxUploadBytes) : null;

    await initializeRuntimeRoot(config.runtimeRoot);
    const workspaceId = randomUUID();
    paths = workspacePaths(config.runtimeRoot, workspaceId);
    await createWorkspace(paths);
    const now = new Date().toISOString();
    const empty = { originalName: "(not used by this contract)", storedName: "climate.csv" as const, sizeBytes: 0, sha256: createHash("sha256").update("").digest("hex") };
    metadata = {
      schemaVersion: "1.0", workspaceId, correlationId, deploymentId: config.defaultDeploymentId, workflowMode: "engine_assessment",
      status: "uploaded", createdAt: now, updatedAt: now,
      originalFiles: {
        dengue: { originalName: dengue.originalName, storedName: "dengue.csv", sizeBytes: dengue.sizeBytes, sha256: dengue.sha256 },
        climate: climate ? { originalName: climate.originalName, storedName: "climate.csv", sizeBytes: climate.sizeBytes, sha256: climate.sha256 } : empty,
      },
    };
    await writeExclusive(paths.dengueOriginal, dengue.bytes);
    await writeExclusive(paths.climateOriginal, climate ? climate.bytes : Buffer.alloc(0));
    await writeWorkspaceMetadata(paths, metadata);
    await appendWorkspaceEvent(paths, { timestamp: now, correlationId, workspaceId, eventType: "upload_saved", metadata: { contractId, contractVersion: contract.version } });
    metadata = { ...metadata, status: "validating", updatedAt: new Date().toISOString() };
    await writeWorkspaceMetadata(paths, metadata);
    await runValidator({ pythonExecutable: config.pythonExecutable, repositoryRoot: config.repositoryRoot, timeoutMs: config.validationTimeoutMs, paths,
      workspaceId, createdAt: metadata.createdAt, contractId, deploymentId: config.defaultDeploymentId, withClimate });

    const recordBytes = await readFile(paths.validation);
    const record = JSON.parse(recordBytes.toString("utf8")) as Omit<EngineValidationResponse, "ok" | "validationRecordSha256"> & { schemaVersion: string };
    if (record.schemaVersion !== "engine-validation-1.0" || record.workspaceId !== workspaceId || record.workflowMode !== "engine_assessment"
      || (record.status !== "ready" && record.status !== "invalid") || record.contract.sha256 !== contract.sha256) {
      throw new RuntimePublicError("invalid_validation_output", "validation", "The upload check returned an unexpected record.", 500, true);
    }
    const response: EngineValidationResponse = {
      ok: true, status: record.status, workflowMode: "engine_assessment", workspaceId, datasetId: record.datasetId, deploymentId: record.deploymentId,
      validationRecordSha256: createHash("sha256").update(recordBytes).digest("hex"), contract: record.contract,
      ...(record.acceptedPeriod ? { acceptedPeriod: record.acceptedPeriod } : {}),
      counts: record.counts, issues: record.issues, eligibility: record.eligibility,
    };
    metadata = { ...metadata, status: record.status, datasetId: record.datasetId, updatedAt: new Date().toISOString() };
    await writeWorkspaceMetadata(paths, metadata);
    await appendWorkspaceEvent(paths, { timestamp: metadata.updatedAt, correlationId, workspaceId, eventType: record.status === "ready" ? "workspace_ready" : "workspace_invalid",
      metadata: { issueCount: record.issues.length } });
    return Response.json(response, { status: record.status === "ready" ? 200 : 422, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (paths && metadata) {
      const timestamp = new Date().toISOString();
      await writeWorkspaceMetadata(paths, { ...metadata, status: "invalid", updatedAt: timestamp }).catch(() => undefined);
      await appendWorkspaceEvent(paths, { timestamp, correlationId, workspaceId: metadata.workspaceId, eventType: "validation_failed",
        metadata: { code: error instanceof RuntimePublicError ? error.code : "internal_failure" } }).catch(() => undefined);
    }
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status, headers: { "Cache-Control": "no-store" } });
  }
}
