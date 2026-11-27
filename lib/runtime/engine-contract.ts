import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { RuntimePublicError } from "./errors";
import { assertContained } from "./paths";
import { loadPolicyManifest } from "./policy-manifest";

// The dataset contract enabled for runtime uploads, verified against the policy manifest. The upload
// screen, the upload check and the engine all take their expectations from this one document.

type FileSpec = {
  period_start_column: string;
  geography: { column: string; mode: string } | null;
  period_label: { year_column: string; period_column: string; maximum_period: number } | null;
  filters: Array<{ column: string; equals: string }>;
};

interface ContractDocument {
  contract_schema_version: string;
  contract_id: string;
  contract_version: string;
  contract_sha256: string;
  description: string;
  time: { frequency: "weekly" | "monthly" };
  target: { column: string };
  geography: { level: string; id: string };
  horizon_periods: number;
  features: { covariates: Array<{ column: string }> };
  input: { files: { dengue: FileSpec; climate?: FileSpec } };
  evaluation: { minimum_folds: number; coverage_levels: number[] };
}

export interface RuntimeEngineContract {
  contractId: string;
  version: string;
  sha256: string;
  description: string;
  frequency: "weekly" | "monthly";
  horizonPeriods: number;
  geographyId: string;
  minimumTestPeriods: number;
  requiredColumns: { dengue: string[]; climate: string[] | null };
  periodColumn: string;
  targetColumn: string;
}

const normalizedSha = (bytes: Buffer) => createHash("sha256").update(bytes.toString("utf8").replace(/\r\n/g, "\n")).digest("hex");

function columns(spec: FileSpec, values: string[]): string[] {
  const list = [spec.period_start_column, ...values, ...spec.filters.map((f) => f.column)];
  if (spec.geography) list.push(spec.geography.column);
  if (spec.period_label) list.push(spec.period_label.year_column, spec.period_label.period_column);
  return [...new Set(list)];
}

const unavailable = () => new RuntimePublicError("engine_contract_unavailable", "configuration", "The dataset contract for uploads could not be verified.", 503);

/** The single contract enabled for runtime uploads (the first runtime contract), verified by fingerprint. */
export async function loadRuntimeEngineContract(repositoryRoot: string, contractId?: string): Promise<RuntimeEngineContract> {
  const manifest = await loadPolicyManifest(repositoryRoot) as unknown as {
    engine?: { runtime_contracts?: string[]; contracts?: Record<string, { current_version: string; versions: Record<string, { file: string; contract_sha256: string; document_sha256: string }> }> };
  };
  const engine = manifest.engine;
  const id = contractId ?? engine?.runtime_contracts?.[0];
  const record = id && engine?.contracts && Object.hasOwn(engine.contracts, id) ? engine.contracts[id] : null;
  if (!id || !record || !engine?.runtime_contracts?.includes(id) || !Object.hasOwn(record.versions, record.current_version)) throw unavailable();
  const entry = record.versions[record.current_version];
  const bytes = await readFile(assertContained(repositoryRoot, path.join(repositoryRoot, entry.file))).catch(() => { throw unavailable(); });
  if (normalizedSha(bytes) !== entry.document_sha256) throw unavailable();
  const document = JSON.parse(bytes.toString("utf8")) as ContractDocument;
  if (document.contract_sha256 !== entry.contract_sha256 || document.contract_schema_version === "1.0" || !document.input?.files?.dengue) throw unavailable();
  const covariates = document.features.covariates.map((c) => c.column);
  const climate = document.input.files.climate;
  return {
    contractId: document.contract_id,
    version: document.contract_version,
    sha256: document.contract_sha256,
    description: document.description,
    frequency: document.time.frequency,
    horizonPeriods: document.horizon_periods,
    geographyId: document.geography.id,
    minimumTestPeriods: document.evaluation.minimum_folds,
    requiredColumns: {
      dengue: columns(document.input.files.dengue, [document.target.column]),
      climate: climate ? columns(climate, covariates) : null,
    },
    periodColumn: document.input.files.dengue.period_start_column,
    targetColumn: document.target.column,
  };
}
