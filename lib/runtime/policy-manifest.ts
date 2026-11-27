import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { RuntimePublicError } from "./errors";

// config/policy_manifest.json is the single source of governed policy identities.
// Its normalized SHA-256 is pinned here and in analytics/policy_manifest.py, so a
// policy document edited together with its manifest entry still fails closed.
export const POLICY_MANIFEST_SHA256 = "92ebebffea2b8223677a59f6a6457d0ba6742065cc4943252ded7850b4d77437";

export interface PolicyManifestVersion {
  file: string;
  canonical_sha256: string;
  document_sha256: string;
  candidate_registry_file?: string;
  candidate_registry_sha256?: string;
  assessment_binding?: { version: string; schema_version: string };
  traits: Record<string, unknown>;
}

export interface PolicyManifestFamily {
  schema: string;
  deployment_id: string;
  current_version: string;
  versions: Record<string, PolicyManifestVersion>;
}

interface PolicyManifest {
  manifest_version: string;
  families: Record<string, PolicyManifestFamily>;
}

const cache = new Map<string, Promise<PolicyManifest>>();

async function readManifest(repositoryRoot: string): Promise<PolicyManifest> {
  const document = await readFile(path.join(repositoryRoot, "config", "policy_manifest.json"), "utf8");
  const digest = createHash("sha256").update(document.replace(/\r\n/g, "\n")).digest("hex");
  if (digest !== POLICY_MANIFEST_SHA256) {
    throw new RuntimePublicError("policy_manifest_invalid", "configuration", "The policy manifest identity failed verification.", 409);
  }
  return JSON.parse(document) as PolicyManifest;
}

export function loadPolicyManifest(repositoryRoot: string): Promise<PolicyManifest> {
  let pending = cache.get(repositoryRoot);
  if (!pending) {
    pending = readManifest(repositoryRoot);
    pending.catch(() => cache.delete(repositoryRoot));
    cache.set(repositoryRoot, pending);
  }
  return pending;
}

export async function policyFamily(repositoryRoot: string, family: string): Promise<PolicyManifestFamily> {
  const manifest = await loadPolicyManifest(repositoryRoot);
  if (!Object.hasOwn(manifest.families, family)) {
    throw new RuntimePublicError("policy_manifest_invalid", "configuration", "Unknown governed policy family.", 409);
  }
  return manifest.families[family];
}

/** Returns the manifest entry for a version, or null when the version is not governed. */
export async function policyEntry(repositoryRoot: string, family: string, version: string): Promise<PolicyManifestVersion | null> {
  const record = await policyFamily(repositoryRoot, family);
  return Object.hasOwn(record.versions, version) ? record.versions[version] : null;
}

let syncManifest: PolicyManifest | null = null;

// Synchronous, pin-verified access for module-level identity constants. The
// repository root is the process working directory, as in lib/runtime/config.ts.
function manifestSync(): PolicyManifest {
  if (syncManifest) return syncManifest;
  const document = readFileSync(path.join(process.cwd(), "config", "policy_manifest.json"), "utf8");
  const digest = createHash("sha256").update(document.replace(/\r\n/g, "\n")).digest("hex");
  if (digest !== POLICY_MANIFEST_SHA256) {
    throw new RuntimePublicError("policy_manifest_invalid", "configuration", "The policy manifest identity failed verification.", 409);
  }
  syncManifest = JSON.parse(document) as PolicyManifest;
  return syncManifest;
}

/** Canonical SHA-256 of a governed policy version, from the verified manifest. */
export function manifestPolicySha256(family: string, version: string): string {
  const record = manifestSync().families[family];
  const entry = record && Object.hasOwn(record.versions, version) ? record.versions[version] : undefined;
  if (!entry) throw new RuntimePublicError("policy_manifest_invalid", "configuration", "Unknown governed policy identity.", 409);
  return entry.canonical_sha256;
}

/** Raw-byte SHA-256 of a candidate registry version, from the verified manifest. */
export function manifestRegistrySha256(version: string): string {
  const registries = (manifestSync() as PolicyManifest & { candidate_registries?: Record<string, { raw_sha256: string }> }).candidate_registries ?? {};
  if (!Object.hasOwn(registries, version)) throw new RuntimePublicError("policy_manifest_invalid", "configuration", "Unknown candidate registry identity.", 409);
  return registries[version].raw_sha256;
}
