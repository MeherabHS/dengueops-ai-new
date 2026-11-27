import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { RuntimePublicError } from "./errors";

// config/policy_manifest.json is the single source of governed policy identities.
// Its normalized SHA-256 is pinned here and in analytics/policy_manifest.py, so a
// policy document edited together with its manifest entry still fails closed.
export const POLICY_MANIFEST_SHA256 = "462ac6d2aed2a87ae18b4117bafc06870944762e057f7a0f26ab76e4efaa7d35";

export interface PolicyManifestVersion {
  file: string;
  canonical_sha256: string;
  document_sha256: string;
  candidate_registry_file?: string;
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
