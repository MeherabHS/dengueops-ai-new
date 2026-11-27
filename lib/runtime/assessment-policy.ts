import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { RuntimeAssessmentPolicyVersion } from "./contracts";
import { RuntimePublicError } from "./errors";
import { validateStrictJsonSchema } from "./strict-json-schema";
import { policyEntry, policyFamily } from "./policy-manifest";

// File and identity pairs come from config/policy_manifest.json. The canonical
// identity is computed by the repository's Python helper. JSON parsing in JS loses
// Python float spellings (1.0, 1e-09), so the exact governed document is verified
// as well, allowing only checkout newline normalization.

export async function loadVerifiedAssessmentPolicy(
  repositoryRoot: string, deploymentId: string,
  version: RuntimeAssessmentPolicyVersion, expectedSha256: string,
) {
  const family = await policyFamily(repositoryRoot, "assessment_policy");
  const entry = await policyEntry(repositoryRoot, "assessment_policy", version);
  if (deploymentId !== family.deployment_id || !entry) {
    throw new RuntimePublicError("assessment_policy_invalid", "configuration", "Unsupported assessment policy identity.", 409);
  }
  const document = await readFile(path.join(repositoryRoot, "config", "deployments", deploymentId, path.basename(entry.file)), "utf8");
  const policy = JSON.parse(document);
  const schema = JSON.parse(await readFile(path.join(repositoryRoot, "config", "runtime_assessment_policy.schema.json"), "utf8"));
  validateStrictJsonSchema(schema, policy);
  const canonicalSha = entry.canonical_sha256;
  const documentSha = entry.document_sha256;
  const digest = createHash("sha256").update(document.replace(/\r\n/g, "\n")).digest("hex");
  if (policy.policy_version !== version || policy.deployment_id !== deploymentId
    || policy.policy_status !== "active" || digest !== documentSha
    || policy.policy_sha256 !== canonicalSha || canonicalSha !== expectedSha256) {
    throw new RuntimePublicError("assessment_policy_invalid", "configuration", "The assessment policy identity failed verification.", 409);
  }
  return policy as Record<string, unknown> & { candidate_registry: { sha256: string } };
}
