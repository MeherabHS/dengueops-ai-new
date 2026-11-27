import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { RuntimePublicError } from "./errors";
import { policyFamily } from "./policy-manifest";

const POLICY_ID = "RUNTIME.INTERNAL_ONE_RUN_MODEL_DECISION" as const;
const ASSESSMENT_POLICY_ID = "RUNTIME.DATASET_ASSESSMENT.GOVERNANCE" as const;
const DEPLOYMENT_ID = "dhaka_south" as const;
// Decision-policy files, their bound assessment identities and candidate-registry
// hashes are resolved from the hashed policy manifest (config/policy_manifest.json).
interface Binding {
  version: string;
  assessmentVersion: string;
  assessmentSha256: string;
  registryFile: string;
  registrySha256: string;
}
const FEATURE_ORDER_SHA = "aeccbe517da452e1132f08c02599418523fb003280b11ff9cda66cfb3aa55a85";

interface RuntimeDecisionPolicyCommon {
  policyId: typeof POLICY_ID;
  policyStatus: "active" | "inactive" | "suspended";
  policySha256: string;
  deploymentId: typeof DEPLOYMENT_ID;
  allowedAssessmentPolicyId: typeof ASSESSMENT_POLICY_ID;
  allowedAssessmentPolicySha256: string;
  candidateRegistrySha256: string;
  decisionScope: "one_run";
  recommendationStatusAccepted: "evidence_only";
  recommendationStrengthAccepted: "not_available";
  allowedDecisions: ["approve_technical_winner", "keep_current_model", "defer", "reject_assessment"];
  allowedDeployableCandidateClasses: ["deployable_learned_model"];
  currentModelId: "random_forest";
  currentModelParameterSha256: string;
  baselineApprovalAllowed: false;
  deploymentWideAdoptionAllowed: false;
  institutionalApproval: false;
  operatorType: "trusted_internal_unverified";
  assessmentValiditySeconds: number;
  limitations: string[];
  prohibitedClaims: string[];
}

export interface RuntimeDecisionPolicyPhaseOne extends RuntimeDecisionPolicyCommon {
  schemaVersion: "1.0";
  policyVersion: "p1.4d-3-e-v1";
  allowedAssessmentPolicyVersion: "p1.4d-1-v1";
  authorizationPolicy: {
    scope: "one_run";
    oneAuthorizationPerFinalDecision: true;
    oneRunPerAuthorization: true;
    automaticRetryAllowed: false;
    consumeAfterCommittedLatestPointer: true;
  };
}

export interface RuntimeDecisionPolicyPhaseTwo extends RuntimeDecisionPolicyCommon {
  schemaVersion: "2.0";
  policyVersion: "p2-v1";
  allowedAssessmentSchemaVersion: "2.0";
  allowedAssessmentPolicyVersion: "p2-v1";
  successfulFoldRequirement: {
    source: "committed_assessment_planned_fold_count";
    failedFolds: 0;
    reconcileAcross: ["assessment_summary", "rolling_validation", "candidate_model_comparison", "selected_candidate"];
  };
  selectedModelTrainingPolicy: {
    scope: "all_validated_labelled_rows";
    minimumLabelledRows: 157;
    selectedEvaluationWindowMayLimitTraining: false;
  };
  authorizationPolicy: {
    scope: "one_run";
    oneAuthorizationPerFinalDecision: true;
    oneRunPerAuthorization: true;
    oneReservationPerAuthorization: true;
    automaticRetryAllowed: false;
    consumeAfterCommittedLatestPointer: true;
  };
}

export interface RuntimeDecisionPolicyPhaseTwoV2 {
  schemaVersion: "2.0";
  policyId: typeof POLICY_ID;
  policyVersion: "p2-v2" | "p2-v3";
  policyStatus: "active";
  policySha256: string;
  deploymentId: typeof DEPLOYMENT_ID;
  allowedAssessmentSchemaVersion: "2.0";
  allowedAssessmentPolicyId: typeof ASSESSMENT_POLICY_ID;
  allowedAssessmentPolicyVersion: "p2-v2" | "p2-v3";
  allowedAssessmentPolicySha256: string;
  candidateRegistrySha256: string;
  featureOrderSha256: typeof FEATURE_ORDER_SHA;
  decisionScope: "one_run";
  allowedDecisions: ["approve_technical_winner", "approve_eligible_non_winner"];
  allowedCandidateStatuses: ["technical_winner", "eligible_non_winner"];
  allowedCandidateIds: string[];
  baselineApprovalAllowed: false;
  diagnosticApprovalAllowed: false;
  arbitraryParametersAllowed: false;
  deploymentWideAdoptionAllowed: false;
  institutionalApproval: false;
  operatorType: "trusted_internal_unverified";
  assessmentValiditySeconds: number;
  successfulFoldRequirement: { source: "committed_assessment_planned_fold_count"; successfulFolds: "all_planned"; failedFolds: 0; reconcileAcross: string[] };
  overrideRequirements: { reasonRequired: true; technicalWinnerNotSelectedAcknowledged: true; uncertaintyLimitationsAcknowledged: true; originalTechnicalWinnerPreserved: true };
  selectedModelTrainingPolicy: { scope: "all_validated_labelled_rows"; minimumLabelledRows: 157; selectedEvaluationWindowMayLimitTraining: false };
  authorizationPolicy: { scope: "one_run"; oneAuthorizationPerFinalDecision: true; oneRunPerAuthorization: true; oneReservationPerAuthorization: true; automaticRetryAllowed: false; consumeAfterCommittedLatestPointer: true };
  limitations: string[];
  prohibitedClaims: string[];
}

/**
 * Decision policy p2-v4: model-selection record on real retrospective DGHS assessments.
 * It authorizes no forecast (see docs/DECISION_P2_V4_SCOPE.md).
 */
export interface RuntimeDecisionPolicyPhaseTwoV4
  extends Omit<RuntimeDecisionPolicyPhaseTwoV2, "policyVersion" | "allowedAssessmentPolicyVersion" | "allowedAssessmentPolicySha256" | "candidateRegistrySha256" | "decisionScope" | "selectedModelTrainingPolicy" | "authorizationPolicy"> {
  policyVersion: "p2-v4";
  allowedAssessmentPolicyVersion: "p2-v4";
  allowedAssessmentPolicySha256: string;
  candidateRegistrySha256: string;
  decisionScope: "model_selection_record";
  dataScope: {
    assessmentDataClass: "real_retrospective_surveillance";
    geographyId: "BGD-DHAKA-DIVISION";
    acceptedAssessmentDecisionCompatibilityStatus: "phase2_decision_policy_not_yet_available";
    scopeRecord: "docs/DECISION_P2_V4_SCOPE.md";
    scopeAuthorization: string;
  };
  authorizationPolicy: {
    scope: "none";
    forecastAuthorizationCreated: false;
    approvedForecastAllowed: false;
    quickForecastAllowed: false;
    lifecyclePromotionAllowed: false;
    monitoringAllowed: false;
  };
}

export type RuntimeDecisionPolicy =
  | RuntimeDecisionPolicyPhaseOne
  | RuntimeDecisionPolicyPhaseTwo
  | RuntimeDecisionPolicyPhaseTwoV2
  | RuntimeDecisionPolicyPhaseTwoV4;

/** True when a decision under this policy may create a one-run forecast authorization. */
export function decisionPolicyAuthorizesForecast(policy: RuntimeDecisionPolicy): boolean {
  return policy.policyVersion !== "p2-v4";
}

export type CommittedAssessmentPolicyIdentity =
  | { schemaVersion: "1.0"; policyId: typeof ASSESSMENT_POLICY_ID; policyVersion: "p1.4d-1-v1"; policySha256: string }
  | { schemaVersion: "2.0"; policyId: typeof ASSESSMENT_POLICY_ID; policyVersion: "p2-v1" | "p2-v2" | "p2-v3" | "p2-v4"; policySha256: string };

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

const invalid = () => new RuntimePublicError(
  "decision_policy_invalid",
  "configuration",
  "The governed internal decision policy is unavailable or invalid.",
  503,
);

function assertCommon(policy: RuntimeDecisionPolicyPhaseOne | RuntimeDecisionPolicyPhaseTwo, binding: Binding): void {
  if (
    policy.policyStatus !== "active" ||
    policy.policyId !== POLICY_ID ||
    policy.deploymentId !== DEPLOYMENT_ID ||
    policy.allowedAssessmentPolicyId !== ASSESSMENT_POLICY_ID ||
    policy.candidateRegistrySha256 !== binding.registrySha256 ||
    policy.decisionScope !== "one_run" ||
    policy.recommendationStatusAccepted !== "evidence_only" ||
    policy.recommendationStrengthAccepted !== "not_available" ||
    JSON.stringify(policy.allowedDecisions) !== JSON.stringify(["approve_technical_winner", "keep_current_model", "defer", "reject_assessment"]) ||
    JSON.stringify(policy.allowedDeployableCandidateClasses) !== JSON.stringify(["deployable_learned_model"]) ||
    policy.currentModelId !== "random_forest" ||
    policy.baselineApprovalAllowed !== false ||
    policy.deploymentWideAdoptionAllowed !== false ||
    policy.institutionalApproval !== false ||
    policy.operatorType !== "trusted_internal_unverified" ||
    !Number.isSafeInteger(policy.assessmentValiditySeconds) ||
    policy.assessmentValiditySeconds < 1 ||
    policy.authorizationPolicy.scope !== "one_run" ||
    policy.authorizationPolicy.oneAuthorizationPerFinalDecision !== true ||
    policy.authorizationPolicy.oneRunPerAuthorization !== true ||
    policy.authorizationPolicy.automaticRetryAllowed !== false ||
    policy.authorizationPolicy.consumeAfterCommittedLatestPointer !== true
  ) throw invalid();
}

function assertPhaseTwoV2(policy: RuntimeDecisionPolicyPhaseTwoV2, learned: string[], binding: Binding): void {
  const expectedAssessmentVersion = binding.assessmentVersion;
  const expectedAssessmentSha = binding.assessmentSha256;
  const expectedRegistrySha = binding.registrySha256;
  if (
    policy.policyStatus !== "active" || policy.policyId !== POLICY_ID || policy.policyVersion !== binding.version ||
    policy.deploymentId !== DEPLOYMENT_ID || policy.allowedAssessmentPolicyId !== ASSESSMENT_POLICY_ID ||
    policy.allowedAssessmentPolicyVersion !== expectedAssessmentVersion || policy.allowedAssessmentPolicySha256 !== expectedAssessmentSha ||
    policy.candidateRegistrySha256 !== expectedRegistrySha || policy.featureOrderSha256 !== FEATURE_ORDER_SHA ||
    JSON.stringify(policy.allowedDecisions) !== JSON.stringify(["approve_technical_winner", "approve_eligible_non_winner"]) ||
    JSON.stringify(policy.allowedCandidateStatuses) !== JSON.stringify(["technical_winner", "eligible_non_winner"]) ||
    !Array.isArray(policy.allowedCandidateIds) || policy.allowedCandidateIds.length === 0 ||
    new Set(policy.allowedCandidateIds).size !== policy.allowedCandidateIds.length ||
    policy.allowedCandidateIds.some((modelId) => !learned.includes(modelId)) ||
    policy.baselineApprovalAllowed !== false ||
    policy.diagnosticApprovalAllowed !== false || policy.arbitraryParametersAllowed !== false ||
    policy.deploymentWideAdoptionAllowed !== false || policy.decisionScope !== "one_run" ||
    policy.authorizationPolicy.scope !== "one_run" || policy.authorizationPolicy.oneAuthorizationPerFinalDecision !== true ||
    policy.authorizationPolicy.oneRunPerAuthorization !== true || policy.authorizationPolicy.oneReservationPerAuthorization !== true ||
    policy.authorizationPolicy.automaticRetryAllowed !== false || policy.authorizationPolicy.consumeAfterCommittedLatestPointer !== true
  ) throw invalid();
}

async function learnedSelectableCandidates(repositoryRoot: string, registryFile: string, expectedSha256: string): Promise<string[]> {
  let registryBytes: Buffer;
  let registry: { candidates?: Array<Record<string, unknown>> };
  try {
    // registryFile is repository-relative, as declared in the policy manifest.
    registryBytes = await readFile(path.join(repositoryRoot, registryFile));
    registry = JSON.parse(registryBytes.toString("utf8")) as { candidates?: Array<Record<string, unknown>> };
  } catch {
    throw invalid();
  }
  if (createHash("sha256").update(registryBytes).digest("hex") !== expectedSha256 || !Array.isArray(registry.candidates)) throw invalid();
  const learned = registry.candidates
    .filter((candidate) =>
      candidate.candidate_class === "learned_model" &&
      candidate.selection_role === "learned_selectable" &&
      candidate.selectable === true)
    .map((candidate) => String(candidate.model_id));
  if (learned.length === 0 || new Set(learned).size !== learned.length) throw invalid();
  return learned;
}

const P2_V4_POLICY_KEYS = [
  "schemaVersion", "policyId", "policyVersion", "policyStatus", "policySha256", "deploymentId",
  "allowedAssessmentSchemaVersion", "allowedAssessmentPolicyId", "allowedAssessmentPolicyVersion",
  "allowedAssessmentPolicySha256", "candidateRegistrySha256", "featureOrderSha256", "decisionScope",
  "allowedDecisions", "allowedCandidateStatuses", "allowedCandidateIds", "baselineApprovalAllowed",
  "diagnosticApprovalAllowed", "arbitraryParametersAllowed", "deploymentWideAdoptionAllowed",
  "institutionalApproval", "operatorType", "assessmentValiditySeconds", "successfulFoldRequirement",
  "overrideRequirements", "dataScope", "authorizationPolicy", "limitations", "prohibitedClaims",
] as const;

function assertPhaseTwoV4(policy: RuntimeDecisionPolicyPhaseTwoV4, learned: string[], binding: Binding): void {
  const authorization = policy.authorizationPolicy;
  if (
    !hasExactKeys(policy, P2_V4_POLICY_KEYS) ||
    policy.schemaVersion !== "2.0" || policy.policyStatus !== "active" || policy.policyId !== POLICY_ID ||
    policy.deploymentId !== DEPLOYMENT_ID || policy.allowedAssessmentSchemaVersion !== "2.0" ||
    policy.allowedAssessmentPolicyId !== ASSESSMENT_POLICY_ID ||
    policy.policyVersion !== binding.version ||
    policy.allowedAssessmentPolicyVersion !== binding.assessmentVersion ||
    policy.allowedAssessmentPolicySha256 !== binding.assessmentSha256 ||
    policy.candidateRegistrySha256 !== binding.registrySha256 || policy.featureOrderSha256 !== FEATURE_ORDER_SHA ||
    policy.decisionScope !== "model_selection_record" ||
    JSON.stringify(policy.allowedDecisions) !== JSON.stringify(["approve_technical_winner", "approve_eligible_non_winner"]) ||
    JSON.stringify(policy.allowedCandidateStatuses) !== JSON.stringify(["technical_winner", "eligible_non_winner"]) ||
    !Array.isArray(policy.allowedCandidateIds) || policy.allowedCandidateIds.length === 0 ||
    new Set(policy.allowedCandidateIds).size !== policy.allowedCandidateIds.length ||
    policy.allowedCandidateIds.some((modelId) => !learned.includes(modelId)) ||
    policy.baselineApprovalAllowed !== false || policy.diagnosticApprovalAllowed !== false ||
    policy.arbitraryParametersAllowed !== false || policy.deploymentWideAdoptionAllowed !== false ||
    policy.institutionalApproval !== false || policy.operatorType !== "trusted_internal_unverified" ||
    !Number.isSafeInteger(policy.assessmentValiditySeconds) || policy.assessmentValiditySeconds < 1 ||
    policy.dataScope?.assessmentDataClass !== "real_retrospective_surveillance" ||
    policy.dataScope?.acceptedAssessmentDecisionCompatibilityStatus !== "phase2_decision_policy_not_yet_available" ||
    !hasExactKeys(authorization, ["scope", "forecastAuthorizationCreated", "approvedForecastAllowed", "quickForecastAllowed", "lifecyclePromotionAllowed", "monitoringAllowed"]) ||
    authorization.scope !== "none" || authorization.forecastAuthorizationCreated !== false ||
    authorization.approvedForecastAllowed !== false || authorization.quickForecastAllowed !== false ||
    authorization.lifecyclePromotionAllowed !== false || authorization.monitoringAllowed !== false
  ) throw invalid();
}

function hasExactKeys(value: unknown, expected: readonly string[]): boolean {
  return Boolean(value) && typeof value === "object" &&
    Object.keys(value as Record<string, unknown>).sort().join("|") === [...expected].sort().join("|");
}

export async function loadDecisionPolicy(
  repositoryRoot: string,
  deploymentId: string,
  assessment: CommittedAssessmentPolicyIdentity,
): Promise<RuntimeDecisionPolicy> {
  if (deploymentId !== DEPLOYMENT_ID || assessment.policyId !== ASSESSMENT_POLICY_ID) {
    throw new RuntimePublicError("decision_deployment_not_allowed", "validation", "The deployment or assessment policy is not authorized for internal model decisions.", 403);
  }

  const decisionFamily = await policyFamily(repositoryRoot, "decision_policy");
  const assessmentFamily = await policyFamily(repositoryRoot, "assessment_policy");
  const match = Object.entries(decisionFamily.versions).find(([, entry]) => {
    const bound = entry.assessment_binding;
    return bound !== undefined && Object.hasOwn(assessmentFamily.versions, bound.version) &&
      assessment.schemaVersion === bound.schema_version && assessment.policyVersion === bound.version &&
      assessment.policySha256 === assessmentFamily.versions[bound.version].canonical_sha256;
  });
  if (!match) throw new RuntimePublicError("decision_policy_mismatch", "validation", "The committed assessment is outside the governed decision policies.", 409);
  const [resolvedVersion, entry] = match;
  if (!entry.assessment_binding || !entry.candidate_registry_file || !entry.candidate_registry_sha256) throw invalid();
  const binding: Binding = {
    version: resolvedVersion,
    assessmentVersion: entry.assessment_binding.version,
    assessmentSha256: assessmentFamily.versions[entry.assessment_binding.version].canonical_sha256,
    registryFile: entry.candidate_registry_file,
    registrySha256: entry.candidate_registry_sha256,
  };
  const validator = entry.traits.validator;
  const filename = path.basename(entry.file);

  const file = path.join(repositoryRoot, "config", "deployments", deploymentId, filename);
  let policy: RuntimeDecisionPolicy;
  try {
    policy = JSON.parse(await readFile(file, "utf8")) as RuntimeDecisionPolicy;
  } catch {
    throw invalid();
  }
  const withoutHash = { ...policy } as Record<string, unknown>;
  delete withoutHash.policySha256;
  const digest = createHash("sha256").update(canonical(withoutHash), "utf8").digest("hex");
  if (policy.policySha256 !== digest || policy.policySha256 !== entry.canonical_sha256 || policy.policyVersion !== resolvedVersion) throw invalid();
  if (validator === "phase_two_v4") {
    const v4 = policy as RuntimeDecisionPolicyPhaseTwoV4;
    const learned = await learnedSelectableCandidates(repositoryRoot, binding.registryFile, v4.candidateRegistrySha256);
    assertPhaseTwoV4(v4, learned, binding);
    if (assessment.policyVersion !== binding.assessmentVersion || assessment.policySha256 !== v4.allowedAssessmentPolicySha256) throw invalid();
    return v4;
  }
  if (validator === "phase_two_v2") {
    const learned = await learnedSelectableCandidates(repositoryRoot, binding.registryFile, policy.candidateRegistrySha256);
    assertPhaseTwoV2(policy as RuntimeDecisionPolicyPhaseTwoV2, learned, binding);
  }
  else if (validator === "phase_one" || validator === "phase_two_v1") assertCommon(policy as RuntimeDecisionPolicyPhaseOne | RuntimeDecisionPolicyPhaseTwo, binding);
  else throw invalid();

  if (validator === "phase_two_v2") {
    const phaseTwoV2 = policy as RuntimeDecisionPolicyPhaseTwoV2;
    if (assessment.policyVersion !== phaseTwoV2.allowedAssessmentPolicyVersion ||
        assessment.policySha256 !== phaseTwoV2.allowedAssessmentPolicySha256) throw invalid();
    return phaseTwoV2;
  }

  if (assessment.schemaVersion === "1.0") {
    if (
      !hasExactKeys(policy, ["schemaVersion", "policyId", "policyVersion", "policyStatus", "policySha256", "deploymentId", "allowedAssessmentPolicyId", "allowedAssessmentPolicyVersion", "allowedAssessmentPolicySha256", "candidateRegistrySha256", "decisionScope", "recommendationStatusAccepted", "recommendationStrengthAccepted", "allowedDecisions", "allowedDeployableCandidateClasses", "currentModelId", "currentModelParameterSha256", "baselineApprovalAllowed", "deploymentWideAdoptionAllowed", "institutionalApproval", "operatorType", "assessmentValiditySeconds", "authorizationPolicy", "limitations", "prohibitedClaims"]) ||
      !hasExactKeys(policy.authorizationPolicy, ["scope", "oneAuthorizationPerFinalDecision", "oneRunPerAuthorization", "automaticRetryAllowed", "consumeAfterCommittedLatestPointer"]) ||
      policy.schemaVersion !== "1.0" ||
      validator !== "phase_one" ||
      policy.policyVersion !== binding.version ||
      policy.allowedAssessmentPolicyVersion !== binding.assessmentVersion ||
      policy.allowedAssessmentPolicySha256 !== binding.assessmentSha256 ||
      "allowedAssessmentSchemaVersion" in policy ||
      "successfulFoldRequirement" in policy ||
      "selectedModelTrainingPolicy" in policy ||
      "oneReservationPerAuthorization" in policy.authorizationPolicy
    ) throw invalid();
    return policy;
  }

  const phaseTwoPolicy = policy as RuntimeDecisionPolicyPhaseTwo;
  if (
    !hasExactKeys(policy, ["schemaVersion", "policyId", "policyVersion", "policyStatus", "policySha256", "deploymentId", "allowedAssessmentSchemaVersion", "allowedAssessmentPolicyId", "allowedAssessmentPolicyVersion", "allowedAssessmentPolicySha256", "candidateRegistrySha256", "decisionScope", "recommendationStatusAccepted", "recommendationStrengthAccepted", "allowedDecisions", "allowedDeployableCandidateClasses", "currentModelId", "currentModelParameterSha256", "baselineApprovalAllowed", "deploymentWideAdoptionAllowed", "institutionalApproval", "operatorType", "assessmentValiditySeconds", "successfulFoldRequirement", "selectedModelTrainingPolicy", "authorizationPolicy", "limitations", "prohibitedClaims"]) ||
    !hasExactKeys(phaseTwoPolicy.successfulFoldRequirement, ["source", "failedFolds", "reconcileAcross"]) ||
    !hasExactKeys(phaseTwoPolicy.selectedModelTrainingPolicy, ["scope", "minimumLabelledRows", "selectedEvaluationWindowMayLimitTraining"]) ||
    !hasExactKeys(policy.authorizationPolicy, ["scope", "oneAuthorizationPerFinalDecision", "oneRunPerAuthorization", "oneReservationPerAuthorization", "automaticRetryAllowed", "consumeAfterCommittedLatestPointer"]) ||
    phaseTwoPolicy.schemaVersion !== "2.0" ||
    validator !== "phase_two_v1" ||
    phaseTwoPolicy.policyVersion !== binding.version ||
    phaseTwoPolicy.allowedAssessmentSchemaVersion !== "2.0" ||
    phaseTwoPolicy.allowedAssessmentPolicyVersion !== binding.assessmentVersion ||
    phaseTwoPolicy.allowedAssessmentPolicySha256 !== binding.assessmentSha256 ||
    phaseTwoPolicy.successfulFoldRequirement.source !== "committed_assessment_planned_fold_count" ||
    phaseTwoPolicy.successfulFoldRequirement.failedFolds !== 0 ||
    JSON.stringify(phaseTwoPolicy.successfulFoldRequirement.reconcileAcross) !== JSON.stringify(["assessment_summary", "rolling_validation", "candidate_model_comparison", "selected_candidate"]) ||
    phaseTwoPolicy.selectedModelTrainingPolicy.scope !== "all_validated_labelled_rows" ||
    phaseTwoPolicy.selectedModelTrainingPolicy.minimumLabelledRows !== 157 ||
    phaseTwoPolicy.selectedModelTrainingPolicy.selectedEvaluationWindowMayLimitTraining !== false ||
    phaseTwoPolicy.authorizationPolicy.oneReservationPerAuthorization !== true
  ) throw invalid();
  return phaseTwoPolicy;
}
