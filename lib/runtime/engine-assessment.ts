import { createHash, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { RuntimeConfig } from "./config";
import type { EngineAssessmentJobRecord, RuntimeWorkspaceMetadata } from "./contracts";
import { RuntimePublicError } from "./errors";
import { assertContained, jobRecordPath, runtimeCollectionPaths, workspacePaths } from "./paths";
import { loadPolicyManifest } from "./policy-manifest";
import { createPendingJob, createWorkspaceStartMarker, initializeRuntimeRoot } from "./store";

// Governed engine assessment (Phase 2.5): run the dataset-agnostic forecasting engine on a
// validated upload. Evidence is a proposal for human review; nothing is adopted here.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA = /^[a-f0-9]{64}$/;
const sha256 = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const normalizedSha = (value: Buffer) => sha256(value.toString("utf8").replace(/\r\n/g, "\n"));

interface EngineManifest {
  contracts: Record<string, { current_version: string; versions: Record<string, { file: string; contract_sha256: string; document_sha256: string }> }>;
  registries: Record<string, { file: string; registry_sha256: string; document_sha256: string }>;
  current_registry: string;
  runtime_contracts: string[];
  search_policies: Record<string, { file: string; search_policy_sha256: string; document_sha256: string; registry_version: string }>;
  current_search_policy: string;
}

const invalidAuthority = () => new RuntimePublicError("engine_authority_invalid", "configuration", "The engine contract or registry failed verification.", 409);

async function engineAuthority(repositoryRoot: string, contractId: string) {
  const manifest = await loadPolicyManifest(repositoryRoot) as unknown as { engine?: EngineManifest };
  const engine = manifest.engine;
  const record = engine && Object.hasOwn(engine.contracts, contractId) ? engine.contracts[contractId] : null;
  if (!engine || !record || !engine.runtime_contracts.includes(contractId) || !Object.hasOwn(record.versions ?? {}, record.current_version)
    || !Object.hasOwn(engine.registries, engine.current_registry)) {
    throw new RuntimePublicError("engine_contract_unavailable", "validation", "The dataset contract is not enabled for runtime engine assessments.", 400);
  }
  const contract = record.versions[record.current_version];
  const registry = engine.registries[engine.current_registry];
  const search = Object.hasOwn(engine.search_policies ?? {}, engine.current_search_policy) ? engine.search_policies[engine.current_search_policy] : null;
  if (!search || search.registry_version !== engine.current_registry) throw invalidAuthority();
  const [contractBytes, registryBytes, searchBytes] = await Promise.all([
    readFile(assertContained(repositoryRoot, path.join(repositoryRoot, contract.file))),
    readFile(assertContained(repositoryRoot, path.join(repositoryRoot, registry.file))),
    readFile(assertContained(repositoryRoot, path.join(repositoryRoot, search.file))),
  ]);
  if (normalizedSha(contractBytes) !== contract.document_sha256 || normalizedSha(registryBytes) !== registry.document_sha256
    || normalizedSha(searchBytes) !== search.document_sha256) throw invalidAuthority();
  return { contractSha256: contract.contract_sha256, registryVersion: engine.current_registry, registrySha256: registry.registry_sha256,
    searchPolicyVersion: engine.current_search_policy, searchPolicySha256: search.search_policy_sha256 };
}

export interface StartEngineAssessmentBody { workspaceId: string; validationRecordSha256: string; contractId: string }

export async function startEngineAssessment(config: RuntimeConfig, body: StartEngineAssessmentBody) {
  if (!UUID.test(body.workspaceId) || !SHA.test(body.validationRecordSha256) || !/^[a-z0-9_]+$/.test(body.contractId)) {
    throw new RuntimePublicError("invalid_engine_assessment_request", "validation", "The engine assessment request is invalid.", 400);
  }
  await initializeRuntimeRoot(config.runtimeRoot);
  const workspace = workspacePaths(config.runtimeRoot, body.workspaceId);
  let metadata: RuntimeWorkspaceMetadata;
  try {
    metadata = JSON.parse(await readFile(workspace.workspaceMetadata, "utf8")) as RuntimeWorkspaceMetadata;
  } catch {
    throw new RuntimePublicError("workspace_not_found", "validation", "The workspace was not found.", 404);
  }
  if (metadata.status !== "ready" || !SHA.test(String(metadata.datasetId ?? ""))) throw new RuntimePublicError("workspace_not_ready", "validation", "The workspace has not passed validation.", 409);
  if (Date.now() - Date.parse(metadata.updatedAt) > config.workspaceMaxAgeSeconds * 1000) throw new RuntimePublicError("workspace_expired", "validation", "The validated workspace has expired.", 410);
  const validationBytes = await readFile(workspace.validation);
  if (sha256(validationBytes) !== body.validationRecordSha256) throw new RuntimePublicError("validation_record_mismatch", "validation", "The validation record has changed.", 409);
  const validation = JSON.parse(validationBytes.toString("utf8")) as { schemaVersion?: string; workflowMode?: string; status?: string; contract?: { id?: string; sha256?: string }; files?: { canonical?: { dengueSha256?: string; climateSha256?: string } } };
  const [dengue, climate] = await Promise.all([readFile(workspace.dengueCanonical), readFile(workspace.climateCanonical)]);
  if (sha256(dengue) !== validation.files?.canonical?.dengueSha256 || sha256(climate) !== validation.files?.canonical?.climateSha256) {
    throw new RuntimePublicError("canonical_input_tampered", "validation", "Canonical uploaded data changed after validation.", 409);
  }
  const authority = await engineAuthority(config.repositoryRoot, body.contractId);
  // Only uploads checked against the current version of this contract by the contract-driven validator qualify.
  if (validation.schemaVersion !== "engine-validation-1.0" || validation.workflowMode !== "engine_assessment" || validation.status !== "ready"
    || validation.contract?.id !== body.contractId || validation.contract?.sha256 !== authority.contractSha256) {
    throw new RuntimePublicError("validation_contract_mismatch", "validation", "These files were not checked against the current dataset contract. Check them again.", 409);
  }

  const marker = assertContained(workspace.metadata, path.join(workspace.metadata, `engine_assessment_${body.contractId}_${authority.registryVersion}.json`));
  const existing = await readMarker(marker, body);
  if (existing) return existing;
  const engineAssessmentId = randomUUID();
  const jobId = randomUUID();
  const now = new Date().toISOString();
  try {
    await createWorkspaceStartMarker(marker, { schemaVersion: "1.0", workspaceId: body.workspaceId, engineAssessmentId, jobId, validationRecordSha256: body.validationRecordSha256, createdAt: now });
  } catch {
    const raced = await readMarker(marker, body);
    if (raced) return raced;
    throw new RuntimePublicError("engine_marker_creation_failed", "storage", "The engine assessment start marker could not be created.", 500, true);
  }
  const job: EngineAssessmentJobRecord = {
    schemaVersion: "1.0", jobKind: "engine_assessment", jobId, engineAssessmentId, workspaceId: body.workspaceId,
    datasetId: String(metadata.datasetId ?? ""), deploymentId: metadata.deploymentId, workflowMode: "engine_assessment",
    validationRecordSha256: body.validationRecordSha256, contractId: body.contractId, contractSha256: authority.contractSha256,
    registryVersion: authority.registryVersion, registrySha256: authority.registrySha256,
    searchPolicyVersion: authority.searchPolicyVersion, searchPolicySha256: authority.searchPolicySha256,
    status: "queued", progress: "queued", createdAt: now, claimedAt: null, startedAt: null, updatedAt: now, completedAt: null,
    heartbeatAt: null, workerId: null, processId: null, timeoutSeconds: config.assessmentTimeoutSeconds, retryCount: 0,
    error: null, committedEngineAssessmentId: null,
  };
  await createPendingJob(jobRecordPath(runtimeCollectionPaths(config.runtimeRoot).pendingJobs, jobId), job);
  return { ok: true as const, engineAssessmentId, jobId, status: "queued" as const, statusUrl: `/api/runtime/jobs/${jobId}`, engineAssessmentUrl: `/api/runtime/engine-assessments/${engineAssessmentId}`, recovered: false };
}

async function readMarker(marker: string, body: StartEngineAssessmentBody) {
  try {
    const value = JSON.parse(await readFile(marker, "utf8")) as Record<string, unknown>;
    if (value.workspaceId !== body.workspaceId || !UUID.test(String(value.engineAssessmentId)) || !UUID.test(String(value.jobId))) {
      throw new RuntimePublicError("corrupt_engine_marker", "storage", "The engine assessment start marker failed integrity checks.", 409);
    }
    if (value.validationRecordSha256 !== body.validationRecordSha256) {
      throw new RuntimePublicError("validation_record_mismatch", "validation", "The validation record has changed.", 409);
    }
    const engineAssessmentId = String(value.engineAssessmentId); const jobId = String(value.jobId);
    return { ok: true as const, engineAssessmentId, jobId, status: "queued" as const, statusUrl: `/api/runtime/jobs/${jobId}`, engineAssessmentUrl: `/api/runtime/engine-assessments/${engineAssessmentId}`, recovered: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// --- verified read --------------------------------------------------------------------------------

type Json = Record<string, unknown>;

function engineRoot(runtimeRoot: string): string {
  const root = path.resolve(runtimeRoot);
  return assertContained(root, path.join(root, "engine-assessments"));
}

export async function readEngineAssessment(runtimeRoot: string, engineAssessmentId: string) {
  if (!UUID.test(engineAssessmentId)) throw new RuntimePublicError("invalid_engine_assessment_id", "validation", "The engine assessment identifier is invalid.", 400);
  const directory = assertContained(engineRoot(runtimeRoot), path.join(engineRoot(runtimeRoot), engineAssessmentId));
  let commit: Json; let evidenceBytes: Buffer; let automlBytes: Buffer;
  try {
    commit = JSON.parse(await readFile(path.join(directory, "metadata", "commit.json"), "utf8")) as Json;
    evidenceBytes = await readFile(path.join(directory, "artifacts", "evidence.json"));
    automlBytes = await readFile(path.join(directory, "artifacts", "automl.json"));
  } catch {
    throw new RuntimePublicError("engine_assessment_not_found", "validation", "The engine assessment was not found.", 404);
  }
  const hashes = commit.artifactHashes as Record<string, string> | undefined;
  const evidence = JSON.parse(evidenceBytes.toString("utf8")) as Json;
  const automl = JSON.parse(automlBytes.toString("utf8")) as Json;
  if (hashes?.["automl.json"] !== sha256(automlBytes) || (commit.automlEvidenceSha256 ?? null) !== (automl.evidenceSha256 ?? null)) {
    throw new RuntimePublicError("engine_assessment_integrity_failed", "storage", "The engine assessment failed integrity verification.", 409);
  }
  if (commit.schemaVersion !== "engine-assessment-commit-1.0" || commit.status !== "committed"
    || commit.engineAssessmentId !== engineAssessmentId || hashes?.["evidence.json"] !== sha256(evidenceBytes)
    || commit.evidenceSha256 !== evidence.evidenceSha256 || commit.adoption !== "proposal_only_requires_human_decision") {
    throw new RuntimePublicError("engine_assessment_integrity_failed", "storage", "The engine assessment failed integrity verification.", 409);
  }
  return { commit, evidence: { ...summarizeEvidence(evidence), chart: evidenceChart(evidence) }, automl: { ...summarizeAutoml(automl), chart: automlChart(automl, evidence) } };
}

// Chart series for the UI: real target dates, actual counts, and a few model series. Weekly contracts step in
// weeks, monthly contracts in months; fold k of the rolling plan targets period (firstOrigin + k + horizon).
function targetDates(evidence: Json, firstFold: number, count: number): string[] {
  const plan = evidence.foldPlan as Json;
  const start = new Date(`${String((evidence.dataset as Json).firstPeriod)}T00:00:00Z`);
  const monthly = String((evidence.contract as Json).id).includes("monthly");
  const offset = Number(plan.firstOrigin) + Number(plan.horizonPeriods);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(start);
    if (monthly) date.setUTCMonth(date.getUTCMonth() + offset + firstFold + i);
    else date.setUTCDate(date.getUTCDate() + 7 * (offset + firstFold + i));
    return date.toISOString().slice(0, 10);
  });
}

function bestBaseline(rows: Json[], idKey: string): string | null {
  const baselines = rows.filter((r) => r.role === "naive_baseline" && r.status === "complete")
    .sort((a, b) => Number((a.metrics as Json).meanAbsoluteError) - Number((b.metrics as Json).meanAbsoluteError));
  return baselines.length ? String(baselines[0][idKey]) : null;
}

function evidenceChart(evidence: Json) {
  const plan = evidence.foldPlan as Json;
  const actual = (plan.actuals as number[]) ?? [];
  const rows = evidence.candidates as Json[];
  const winner = (evidence.ranking as string[])[0];
  const baseline = bestBaseline(rows, "modelId");
  const series: Record<string, number[]> = {};
  for (const id of [winner, baseline]) {
    const row = rows.find((r) => r.modelId === id);
    if (id && row?.predictions) series[id] = row.predictions as number[];
  }
  const allSeries: Record<string, number[]> = {};
  for (const row of rows) if (row.status === "complete" && row.predictions) allSeries[String(row.modelId)] = row.predictions as number[];
  return { dates: targetDates(evidence, 0, actual.length), actual, series, recommended: winner, baseline, allSeries };
}

function automlChart(automl: Json, evidence: Json) {
  if (automl.status === "skipped") return null;
  const plan = automl.nestedPlan as Json;
  const actual = (plan.actuals as number[]) ?? [];
  const rows = automl.variants as Json[];
  const proposal = String((automl.proposal as Json).proposedVariant);
  const simplest = String((automl.proposal as Json).simplestAdequateVariant);
  const baseline = bestBaseline(rows, "variantId");
  const series: Record<string, number[]> = {};
  for (const id of [proposal, simplest, baseline]) {
    const row = rows.find((r) => r.variantId === id);
    if (id && row?.predictions) series[id] = row.predictions as number[];
  }
  const allSeries: Record<string, number[]> = {};
  for (const row of rows) if (row.status === "complete" && row.predictions) allSeries[String(row.variantId)] = row.predictions as number[];
  return { dates: targetDates(evidence, Number(plan.firstOuterFold), actual.length), actual, series, recommended: proposal, simplest, baseline, allSeries };
}

function summarizeEvidence(evidence: Json) {
  const candidates = (evidence.candidates as Json[]).map((candidate) => {
    const rest = { ...candidate };
    delete rest.predictions;
    return rest;
  });
  return {
    evidenceSha256: evidence.evidenceSha256, contract: evidence.contract, registry: evidence.registry, dataset: evidence.dataset,
    foldPlan: { ...(evidence.foldPlan as Json), actuals: undefined }, environment: evidence.environment,
    candidates, ranking: evidence.ranking, significance: evidence.significance, recommendation: evidence.recommendation,
  };
}

function summarizeAutoml(automl: Json) {
  if (automl.status === "skipped") return { status: "skipped", reason: automl.reason, searchPolicy: automl.searchPolicy };
  const variants = (automl.variants as Json[]).map((variant) => {
    const rest = { ...variant };
    delete rest.predictions;
    return rest;
  });
  const plan = { ...(automl.nestedPlan as Json) };
  delete plan.actuals;
  return {
    status: "complete", evidenceSha256: automl.evidenceSha256, searchPolicy: automl.searchPolicy, nestedPlan: plan,
    families: automl.families, variants, ranking: automl.ranking, significance: automl.significance,
    tuningEffect: automl.tuningEffect, evidenceCard: automl.evidenceCard, proposal: automl.proposal,
  };
}

export async function listEngineAssessments(runtimeRoot: string, limit = 20) {
  let entries: string[] = [];
  try {
    entries = (await readdir(engineRoot(runtimeRoot))).filter((name) => UUID.test(name));
  } catch {
    return [];
  }
  const summaries = [];
  for (const id of entries) {
    try {
      const { commit, evidence } = await readEngineAssessment(runtimeRoot, id);
      summaries.push({ engineAssessmentId: id, committedAt: String(commit.committedAt), contract: evidence.contract,
        technicalWinner: commit.technicalWinner, statement: (evidence.recommendation as Json)?.statement ?? null });
    } catch {
      // Unverifiable entries are excluded from listings (fail-closed).
    }
  }
  return summaries.sort((a, b) => b.committedAt.localeCompare(a.committedAt)).slice(0, limit);
}

// --- tuning specification (view only) ------------------------------------------------------------

export interface TuningSpec {
  searchPolicyVersion: string;
  registryVersion: string;
  seed: number;
  trialsPerFamily: number;
  nested: { outer_blocks: number; inner_window_folds: number; inner_step: number };
  models: Array<{ modelId: string; role: string; estimator: string; defaults: Record<string, unknown>; space: Record<string, { distribution: string; low?: number; high?: number; values?: unknown[] }> | null; complexityClass: number }>;
}

/** Reads the current search policy and registry, verified against the hashed manifest. Read-only. */
export async function loadTuningSpec(repositoryRoot: string): Promise<TuningSpec> {
  const manifest = await loadPolicyManifest(repositoryRoot) as unknown as { engine?: EngineManifest };
  const engine = manifest.engine;
  const search = engine?.search_policies?.[engine.current_search_policy];
  const registry = engine?.registries?.[engine.current_registry];
  if (!engine || !search || !registry) throw invalidAuthority();
  const [searchBytes, registryBytes] = await Promise.all([
    readFile(assertContained(repositoryRoot, path.join(repositoryRoot, search.file))),
    readFile(assertContained(repositoryRoot, path.join(repositoryRoot, registry.file))),
  ]);
  if (normalizedSha(searchBytes) !== search.document_sha256 || normalizedSha(registryBytes) !== registry.document_sha256) throw invalidAuthority();
  const policy = JSON.parse(searchBytes.toString("utf8")) as Json;
  const reg = JSON.parse(registryBytes.toString("utf8")) as { candidates: Array<{ model_id: string; role: string; estimator: string; parameters: Record<string, unknown> }> };
  const spaces = policy.search_spaces as Record<string, TuningSpec["models"][number]["space"]>;
  const classes = policy.complexity_classes as Record<string, number>;
  return {
    searchPolicyVersion: String(policy.search_policy_version), registryVersion: engine.current_registry,
    seed: Number(policy.seed), trialsPerFamily: Number(policy.trials_per_family), nested: policy.nested as TuningSpec["nested"],
    models: reg.candidates.map((c) => ({ modelId: c.model_id, role: c.role, estimator: c.estimator, defaults: c.parameters,
      space: spaces[c.model_id] ?? null, complexityClass: classes[c.model_id] ?? 0 })),
  };
}
