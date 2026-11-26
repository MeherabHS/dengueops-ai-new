import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { RuntimeAssessmentPolicyVersion } from "./contracts";
import { RuntimePublicError } from "./errors";
import { validateStrictJsonSchema } from "./strict-json-schema";

const files: Record<RuntimeAssessmentPolicyVersion, string> = {
  "p1.4d-1-v1": "assessment_policy_p1.4d-1-v1.json",
  "p2-v1": "assessment_policy_p2-v1.json",
  "p2-v2": "assessment_policy_p2-v2.json",
  "p2-v3": "assessment_policy_p2-v3.json",
  "p2-v4": "assessment_policy.json",
};

// The canonical identity is computed by the repository's Python helper. JSON
// parsing in JS loses Python float spellings (1.0, 1e-09), so verify the exact
// governed document as well, allowing only checkout newline normalization.
const identities: Record<RuntimeAssessmentPolicyVersion, [string, string]> = {
  "p1.4d-1-v1": ["dbf9d4cc4713bbb9d114b2dab916d0f20b3004ac14b37ca663c3caecefcea0af", "92804c258940008770464516f01d5e03ead38d63a6b853b3f71b624bfa4355b0"],
  "p2-v1": ["04c620ebe42526a74f1fe7054e3281df36bb587b363c027a3a675a86ee70efff", "636aecf3f8482283b384e8a20553c61d7263c688476ddbefd34e99c57db8df6b"],
  "p2-v2": ["569faeca27a4715e72085ac97c78b00f83351bd7783fc156f5bd8f626cab28b8", "64e9dd20275b8a42d1d2ca240813985813495894aa2305891467e9a11bccf804"],
  "p2-v3": ["16856b96ea22f378fd619e0485ce3448c7d676250b9025625d2551724f05f1e7", "3a4b5ab782d760c87aab383d741e7f6a770823194b84ccd2718e14a42f7ce07b"],
  "p2-v4": ["f287f598ef9c60b98bcc68b500c411d7b176c36385981b578791fe749c9ac732", "63003fafdbee194dcc028efec1765103d3c0b910b8ba12c9d0601e40dac0a08a"],
};

export async function loadVerifiedAssessmentPolicy(
  repositoryRoot: string, deploymentId: string,
  version: RuntimeAssessmentPolicyVersion, expectedSha256: string,
) {
  if (deploymentId !== "dhaka_south" || !Object.hasOwn(files, version)) {
    throw new RuntimePublicError("assessment_policy_invalid", "configuration", "Unsupported assessment policy identity.", 409);
  }
  const document = await readFile(path.join(repositoryRoot, "config", "deployments", deploymentId, files[version]), "utf8");
  const policy = JSON.parse(document);
  const schema = JSON.parse(await readFile(path.join(repositoryRoot, "config", "runtime_assessment_policy.schema.json"), "utf8"));
  validateStrictJsonSchema(schema, policy);
  const [canonicalSha, documentSha] = identities[version];
  const digest = createHash("sha256").update(document.replace(/\r\n/g, "\n")).digest("hex");
  if (policy.policy_version !== version || policy.deployment_id !== deploymentId
    || policy.policy_status !== "active" || digest !== documentSha
    || policy.policy_sha256 !== canonicalSha || canonicalSha !== expectedSha256) {
    throw new RuntimePublicError("assessment_policy_invalid", "configuration", "The assessment policy identity failed verification.", 409);
  }
  return policy as Record<string, unknown> & { candidate_registry: { sha256: string } };
}
