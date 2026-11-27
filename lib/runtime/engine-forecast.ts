import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RuntimeConfig } from "./config";
import { readEngineAssessment } from "./engine-assessment";
import { RuntimePublicError } from "./errors";
import { assertContained, workspacePaths } from "./paths";
import { loadPolicyManifest } from "./policy-manifest";
import { writeExclusive } from "./store";

// Phase 4 (docs/DECISION_ENGINE_FORECAST_SCOPE.md): a Super User approves one engine variant; each
// approval authorizes exactly one forecast. Monitoring scores committed forecasts against newer uploads.

type Json = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA = /^[a-f0-9]{64}$/;
const sha256 = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");

function collection(runtimeRoot: string, name: string): string {
  const root = path.resolve(runtimeRoot);
  return assertContained(root, path.join(root, name));
}

interface ForecastDecisionPolicy {
  schema_version: string; policy_version: string; policy_sha256: string; reason_min_length: number; allowed_decisions: string[];
  alternative_requires_acknowledgement: boolean; forecasts_per_decision: number; interval_method: string; automatic_adoption: boolean;
  data_scope: { geography_id: string };
}

// Mirrors config/engine/forecast_decision_policy.schema.json for the fields this route enforces; the Python
// runtime validates the full schema before any forecast is computed.
function wellFormedPolicy(policy: ForecastDecisionPolicy): boolean {
  return policy.schema_version === "1.0" && Array.isArray(policy.allowed_decisions) && policy.allowed_decisions.length > 0
    && policy.allowed_decisions.every((d) => d === "approve_proposal" || d === "approve_alternative")
    && Number.isInteger(policy.reason_min_length) && policy.reason_min_length >= 0
    && typeof policy.alternative_requires_acknowledgement === "boolean"
    && policy.forecasts_per_decision === 1 && policy.automatic_adoption === false
    && policy.interval_method === "empirical_outer_fold_errors" && typeof policy.data_scope?.geography_id === "string";
}

async function assessmentGeography(repositoryRoot: string, contract: Json): Promise<string | null> {
  const manifest = await loadPolicyManifest(repositoryRoot) as unknown as { engine?: { contracts?: Record<string, { versions: Record<string, { contract_sha256: string; geography_id: string }> }> } };
  const versions = manifest.engine?.contracts?.[String(contract.id)]?.versions ?? {};
  return Object.values(versions).find((entry) => entry.contract_sha256 === contract.sha256)?.geography_id ?? null;
}

async function forecastPolicy(repositoryRoot: string) {
  const manifest = await loadPolicyManifest(repositoryRoot) as unknown as { engine?: { forecast_decision_policies?: Record<string, { file: string; policy_sha256: string; document_sha256: string }>; current_forecast_decision_policy?: string } };
  const engine = manifest.engine;
  const version = engine?.current_forecast_decision_policy ?? "";
  const entry = engine?.forecast_decision_policies?.[version];
  if (!entry) throw new RuntimePublicError("forecast_policy_unavailable", "configuration", "The forecast decision policy is unavailable.", 503);
  const bytes = await readFile(assertContained(repositoryRoot, path.join(repositoryRoot, entry.file)));
  if (sha256(bytes.toString("utf8").replace(/\r\n/g, "\n")) !== entry.document_sha256) {
    throw new RuntimePublicError("forecast_policy_invalid", "configuration", "The forecast decision policy failed verification.", 503);
  }
  const policy = JSON.parse(bytes.toString("utf8")) as ForecastDecisionPolicy;
  if (policy.policy_sha256 !== entry.policy_sha256 || !wellFormedPolicy(policy)) {
    throw new RuntimePublicError("forecast_policy_invalid", "configuration", "The forecast decision policy failed verification.", 503);
  }
  return policy;
}

function runPython(config: RuntimeConfig, args: string[]): Promise<Json> {
  const script = path.join(/* turbopackIgnore: true */ config.repositoryRoot, "analytics", "runtime_engine_forecast.py");
  return new Promise((resolve, reject) => {
    const child = spawn(config.pythonExecutable, [script, ...args], { shell: false, cwd: config.repositoryRoot, windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: "1" } });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, 300_000);
    child.stdout.on("data", (chunk: Buffer) => { if (Buffer.concat(out).length < 65_536) out.push(Buffer.from(chunk)); });
    child.stderr.on("data", (chunk: Buffer) => { if (Buffer.concat(err).length < 65_536) err.push(Buffer.from(chunk)); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", async (code) => {
      clearTimeout(timer);
      if (code !== 0 || timedOut) {
        const logs = collection(config.runtimeRoot, "logs");
        await mkdir(logs, { recursive: true }).catch(() => undefined);
        await writeFile(path.join(logs, `engine-forecast-${Date.now()}.stderr.log`), Buffer.concat(err), { mode: 0o600 }).catch(() => undefined);
      }
      if (timedOut) return reject(new RuntimePublicError("engine_forecast_timeout", "internal", "The forecast computation timed out.", 504, true));
      if (code !== 0) return reject(new RuntimePublicError("engine_forecast_failed", "internal", "The forecast computation failed verification or execution.", 500, false));
      try {
        resolve(JSON.parse(Buffer.concat(out).toString("utf8").trim().split(/\r?\n/).at(-1) ?? "{}") as Json);
      } catch {
        reject(new RuntimePublicError("engine_forecast_failed", "internal", "The forecast computation returned an invalid result.", 500, false));
      }
    });
  });
}

export interface EngineDecisionBody { variantId: string; reason: string; acknowledgeAlternative?: boolean; expectedEvidenceSha256: string }

export async function decideAndForecast(config: RuntimeConfig, engineAssessmentId: string, body: EngineDecisionBody, operator: string) {
  if (!UUID.test(engineAssessmentId) || typeof body.variantId !== "string" || !/^[a-z0-9_]+$/.test(body.variantId) || !SHA.test(String(body.expectedEvidenceSha256))) {
    throw new RuntimePublicError("invalid_engine_decision", "validation", "The engine decision request is invalid.", 400);
  }
  const { commit, evidence, automl } = await readEngineAssessment(config.runtimeRoot, engineAssessmentId);
  const automlJson = automl as Json;
  const evidenceSha = String(commit.automlEvidenceSha256 ?? commit.evidenceSha256);
  if (body.expectedEvidenceSha256 !== evidenceSha) throw new RuntimePublicError("engine_evidence_changed", "validation", "The engine evidence differs from what was reviewed.", 409);
  const policy = await forecastPolicy(config.repositoryRoot);
  const reason = String(body.reason ?? "").trim();
  if (policy.reason_min_length > 0 && reason.length < policy.reason_min_length) throw new RuntimePublicError("decision_reason_required", "validation", `A reason of at least ${policy.reason_min_length} characters is required.`, 400);
  const complete = automlJson.status === "complete"
    ? (automlJson.variants as Json[]).filter((v) => v.status === "complete").map((v) => String(v.variantId))
    : (evidence.candidates as Json[]).filter((c) => c.status === "complete").map((c) => String(c.modelId));
  if (!complete.includes(body.variantId)) throw new RuntimePublicError("variant_not_eligible", "validation", "Only a complete candidate of this assessment can be approved.", 400);
  const proposed = automlJson.status === "complete" ? String((automlJson.proposal as Json).proposedVariant) : String((evidence.recommendation as Json).technicalWinner);
  const decision = body.variantId === proposed ? "approve_proposal" : "approve_alternative";
  if (!policy.allowed_decisions.includes(decision)) {
    throw new RuntimePublicError("decision_not_allowed_by_policy", "validation", "This kind of decision is not allowed by the forecast decision policy.", 400);
  }
  if (await assessmentGeography(config.repositoryRoot, commit.contract as Json) !== policy.data_scope.geography_id) {
    throw new RuntimePublicError("assessment_outside_policy_scope", "validation", "This assessment's place is outside the forecast decision policy's data scope.", 409);
  }
  if (decision === "approve_alternative" && policy.alternative_requires_acknowledgement && body.acknowledgeAlternative !== true) {
    throw new RuntimePublicError("alternative_not_acknowledged", "validation", "Approving a variant other than the proposal requires an explicit acknowledgement.", 400);
  }
  const directory = assertContained(collection(config.runtimeRoot, "engine-decisions"), path.join(collection(config.runtimeRoot, "engine-decisions"), engineAssessmentId));
  try {
    await mkdir(directory, { recursive: false, mode: 0o700 });
  } catch {
    const existing = await readEngineDecision(config.runtimeRoot, engineAssessmentId);
    if (existing) throw new RuntimePublicError("decision_already_recorded", "validation", "A decision was already recorded for this engine assessment.", 409);
    await mkdir(path.dirname(directory), { recursive: true, mode: 0o700 });
    await mkdir(directory, { recursive: false, mode: 0o700 }).catch(() => {
      throw new RuntimePublicError("decision_storage_failed", "storage", "The decision could not be stored.", 500, true);
    });
  }
  const record = {
    schemaVersion: "engine-decision-1.0", decisionId: randomUUID(), forecastId: randomUUID(), engineAssessmentId, decision,
    variantId: body.variantId, proposedVariant: proposed, reason, acknowledgeAlternative: decision === "approve_alternative",
    operator, decidedAt: new Date().toISOString(), forecastAuthorized: true, scope: "one_forecast_per_human_decision",
    policy: { version: policy.policy_version, sha256: policy.policy_sha256 },
    assessment: { evidenceSha256: commit.evidenceSha256, automlEvidenceSha256: commit.automlEvidenceSha256 ?? null },
  };
  const bytes = Buffer.from(`${JSON.stringify(record, null, 2)}\n`, "utf8");
  try {
    await writeExclusive(path.join(directory, "decision.json"), bytes);
    await writeExclusive(path.join(directory, "commit.json"), Buffer.from(`${JSON.stringify({ schemaVersion: "engine-decision-commit-1.0", decisionId: record.decisionId, decisionSha256: sha256(bytes), committedAt: record.decidedAt }, null, 2)}\n`, "utf8"));
  } catch {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw new RuntimePublicError("decision_storage_failed", "storage", "The decision could not be stored.", 500, true);
  }
  await runPython(config, ["forecast", "--runtime-root", config.runtimeRoot, "--engine-assessment-id", engineAssessmentId]);
  return { decision: record, forecast: await readEngineForecast(config.runtimeRoot, record.forecastId) };
}

export async function readEngineDecision(runtimeRoot: string, engineAssessmentId: string): Promise<Json | null> {
  const directory = path.join(collection(runtimeRoot, "engine-decisions"), engineAssessmentId);
  let bytes: Buffer; let commit: Json;
  try {
    bytes = await readFile(path.join(directory, "decision.json"));
    commit = JSON.parse(await readFile(path.join(directory, "commit.json"), "utf8")) as Json;
  } catch {
    return null;
  }
  if (commit.decisionSha256 !== sha256(bytes)) throw new RuntimePublicError("decision_integrity_failed", "storage", "The decision record failed integrity verification.", 409);
  return JSON.parse(bytes.toString("utf8")) as Json;
}

export async function readEngineForecast(runtimeRoot: string, forecastId: string): Promise<Json> {
  if (!UUID.test(forecastId)) throw new RuntimePublicError("invalid_forecast_id", "validation", "The forecast identifier is invalid.", 400);
  const directory = assertContained(collection(runtimeRoot, "engine-forecasts"), path.join(collection(runtimeRoot, "engine-forecasts"), forecastId));
  let bytes: Buffer; let commit: Json;
  try {
    bytes = await readFile(path.join(directory, "forecast.json"));
    commit = JSON.parse(await readFile(path.join(directory, "commit.json"), "utf8")) as Json;
  } catch {
    throw new RuntimePublicError("forecast_not_found", "validation", "The forecast was not found.", 404);
  }
  const forecast = JSON.parse(bytes.toString("utf8")) as Json;
  if ((commit.artifactHashes as Json | undefined)?.["forecast.json"] !== sha256(bytes) || commit.forecastSha256 !== forecast.forecastSha256 || commit.status !== "committed") {
    throw new RuntimePublicError("forecast_integrity_failed", "storage", "The forecast failed integrity verification.", 409);
  }
  return { ...forecast, committedAt: commit.committedAt, monitoring: await listMonitoring(runtimeRoot, forecastId) };
}

async function listMonitoring(runtimeRoot: string, forecastId: string): Promise<Json[]> {
  const root = collection(runtimeRoot, "engine-monitoring");
  let names: string[] = [];
  try { names = (await readdir(root)).filter((name) => UUID.test(name)); } catch { return []; }
  const reports: Json[] = [];
  for (const name of names) {
    try {
      const bytes = await readFile(path.join(root, name, "monitoring.json"));
      const commit = JSON.parse(await readFile(path.join(root, name, "commit.json"), "utf8")) as Json;
      const report = JSON.parse(bytes.toString("utf8")) as Json;
      if ((commit.artifactHashes as Json)?.["monitoring.json"] === sha256(bytes) && report.forecastId === forecastId) reports.push({ ...report, committedAt: commit.committedAt });
    } catch {
      // Unverifiable reports are excluded (fail-closed).
    }
  }
  return reports.sort((a, b) => String(b.committedAt).localeCompare(String(a.committedAt)));
}

export async function listEngineForecasts(runtimeRoot: string): Promise<Json[]> {
  const root = collection(runtimeRoot, "engine-forecasts");
  let names: string[] = [];
  try { names = (await readdir(root)).filter((name) => UUID.test(name)); } catch { return []; }
  const items: Json[] = [];
  for (const name of names) {
    try {
      const f = await readEngineForecast(runtimeRoot, name);
      items.push({ forecastId: f.forecastId, engineAssessmentId: f.engineAssessmentId, variantId: f.variantId, targetPeriod: f.targetPeriod, pointForecast: f.pointForecast, committedAt: f.committedAt });
    } catch {
      // excluded
    }
  }
  return items.sort((a, b) => String(b.committedAt).localeCompare(String(a.committedAt)));
}

export async function monitorEngineForecast(config: RuntimeConfig, forecastId: string, body: { workspaceId: string; validationRecordSha256: string }) {
  if (!UUID.test(forecastId) || !UUID.test(String(body.workspaceId)) || !SHA.test(String(body.validationRecordSha256))) {
    throw new RuntimePublicError("invalid_monitoring_request", "validation", "The monitoring request is invalid.", 400);
  }
  await readEngineForecast(config.runtimeRoot, forecastId);
  const workspace = workspacePaths(config.runtimeRoot, body.workspaceId);
  if (sha256(await readFile(workspace.validation)) !== body.validationRecordSha256) {
    throw new RuntimePublicError("validation_record_mismatch", "validation", "The validation record has changed.", 409);
  }
  const monitorId = randomUUID();
  await runPython(config, ["monitor", "--runtime-root", config.runtimeRoot, "--forecast-id", forecastId, "--workspace-id", body.workspaceId,
    "--validation-record-sha256", body.validationRecordSha256, "--monitor-id", monitorId]);
  const forecast = await readEngineForecast(config.runtimeRoot, forecastId);
  return (forecast.monitoring as Json[]).find((report) => report.monitorId === monitorId) ?? null;
}
