import { createHash, randomUUID } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
} from "node:fs/promises";
import path from "node:path";
import {resolveHistoricalActiveModelP2V1} from "./active-model";
import type { RuntimeConfig } from "./config";
import { loadVerifiedAssessmentPolicy } from "./assessment-policy";
import {
  decisionPolicyAuthorizesForecast,
  loadDecisionPolicy,
  type CommittedAssessmentPolicyIdentity,
} from "./decision-policy";
import { RuntimePublicError } from "./errors";
import {
  assessmentDecisionPaths,
  assessmentPaths,
  authorizationPaths,
  decisionPaths,
  runtimeCollectionPaths,
} from "./paths";
import { writeJsonAtomic } from "./store";

const sha256 = (value: Buffer) =>
  createHash("sha256").update(value).digest("hex");
const now = () => new Date().toISOString();
export type DecisionChoice =
  | "approve_technical_winner"
  | "approve_eligible_non_winner"
  | "keep_current_model"
  | "defer"
  | "reject_assessment";

async function jsonBytes(
  file: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ bytes: Buffer; value: Record<string, any> }> {
  const bytes = await readFile(file);
  return { bytes, value: JSON.parse(bytes.toString("utf8")) };
}
async function acquire(file: string): Promise<ReturnType<typeof open>> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  try {
    return await open(file, "wx", 0o600);
  } catch {
    throw new RuntimePublicError(
      "decision_locked",
      "storage",
      "Another model-use decision is being recorded.",
      409,
      true,
    );
  }
}
async function immutableDirectory(root: string): Promise<void> {
  if (process.platform === "win32") return;
  const files = [
    path.join(root, "decision.json"),
    path.join(root, "commit.json"),
    path.join(root, "authorization.json"),
  ];
  for (const file of files) await chmod(file, 0o444).catch(() => undefined);
  await chmod(root, 0o555).catch(() => undefined);
}

export async function readVerifiedAssessment(
  config: RuntimeConfig,
  assessmentId: string,
  expectedSummary?: string,
) {
  const root = assessmentPaths(config.runtimeRoot, assessmentId).committed;
  const stat = await lstat(root).catch(() => null);
  if (!stat?.isDirectory() || stat.isSymbolicLink())
    throw new RuntimePublicError(
      "assessment_not_found",
      "validation",
      "The committed assessment was not found.",
      404,
    );
  const commitFile = await jsonBytes(
    path.join(root, "metadata", "commit.json"),
  );
  const commit = commitFile.value;
  if (
    commit.status !== "committed" ||
    commit.assessmentId !== assessmentId ||
    commit.latestPointerUpdated !== false
  )
    throw new RuntimePublicError(
      "assessment_integrity_error",
      "storage",
      "The committed assessment failed integrity verification.",
      409,
    );
  const artifacts: Record<string, Buffer> = {};
  for (const [name, digest] of Object.entries(
    commit.artifactHashes as Record<string, string>,
  )) {
    const bytes = await readFile(path.join(root, "artifacts", name));
    if (sha256(bytes) !== digest)
      throw new RuntimePublicError(
        "assessment_integrity_error",
        "storage",
        "The committed assessment artifact hashes do not match.",
        409,
      );
    artifacts[name] = bytes;
  }
  const summaryHash = sha256(artifacts["assessment_summary.json"]);
  if (expectedSummary && expectedSummary !== summaryHash)
    throw new RuntimePublicError(
      "assessment_summary_changed",
      "validation",
      "The assessment summary differs from the reviewed evidence.",
      409,
    );
  const summary = JSON.parse(
    artifacts["assessment_summary.json"].toString("utf8"),
  );
  const comparison = JSON.parse(
    artifacts["candidate_model_comparison.json"].toString("utf8"),
  );
  const rolling = JSON.parse(
    artifacts["rolling_validation.json"].toString("utf8"),
  );
  const recommendation = JSON.parse(
    artifacts["recommendation.json"].toString("utf8"),
  );
  if (
    summary.evidenceHashes?.candidateComparisonSha256 !==
      sha256(artifacts["candidate_model_comparison.json"]) ||
    summary.evidenceHashes?.rollingValidationSha256 !==
      sha256(artifacts["rolling_validation.json"]) ||
    summary.evidenceHashes?.recommendationSha256 !==
      sha256(artifacts["recommendation.json"]) ||
    comparison.foldPlanSha256 !== summary.foldPlanSha256 ||
    rolling.foldPlanSha256 !== summary.foldPlanSha256 ||
    recommendation.foldPlanSha256 !== summary.foldPlanSha256
  )
    throw new RuntimePublicError(
      "assessment_integrity_error",
      "storage",
      "The assessment evidence bindings do not reconcile.",
      409,
    );
  const validationBytes = await readFile(
    path.join(root, "metadata", "validation.json"),
  );
  if (
    sha256(validationBytes) !== commit.validationRecordSha256 ||
    sha256(validationBytes) !== summary.provenance.validationRecordSha256
  )
    throw new RuntimePublicError(
      "assessment_integrity_error",
      "storage",
      "The committed assessment validation binding does not match.",
      409,
    );
  const validation = JSON.parse(validationBytes.toString("utf8"));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const assessmentPolicy = rolling.assessmentPolicy as Record<string, any>;
  const isPhaseTwo = summary.schemaVersion === "2.0";
  const policyIdentity: CommittedAssessmentPolicyIdentity | {
    schemaVersion: "2.0"; policyId: "RUNTIME.DATASET_ASSESSMENT.GOVERNANCE";
    policyVersion: "p2-v4"; policySha256: string;
  } = isPhaseTwo
    ? {
        schemaVersion: "2.0",
        policyId: assessmentPolicy?.policyId,
        policyVersion: assessmentPolicy?.policyVersion,
        policySha256: assessmentPolicy?.policySha256,
      }
    : {
        schemaVersion: "1.0",
        policyId: assessmentPolicy?.policyId,
        policyVersion: assessmentPolicy?.policyVersion,
        policySha256: assessmentPolicy?.policySha256,
      };
  if (
    commit.schemaVersion !== (isPhaseTwo ? "2.0" : "1.0") ||
    assessmentPolicy?.policyId !== "RUNTIME.DATASET_ASSESSMENT.GOVERNANCE" ||
    assessmentPolicy?.policySha256 !== commit.assessmentPolicySha256 ||
    assessmentPolicy?.policySha256 !== summary.provenance.assessmentPolicySha256 ||
    (isPhaseTwo
      ? !["p2-v1", "p2-v2", "p2-v3", "p2-v4"].includes(assessmentPolicy.policyVersion) ||
        commit.assessmentPolicyId !== assessmentPolicy.policyId ||
        commit.assessmentPolicyVersion !== assessmentPolicy.policyVersion
      : assessmentPolicy.policyVersion !== "p1.4d-1-v1")
  )
    throw new RuntimePublicError(
      "assessment_integrity_error",
      "storage",
      "The committed assessment policy identity does not reconcile.",
      409,
    );

  if (policyIdentity.policyVersion === "p2-v4") {
    const policy = await loadVerifiedAssessmentPolicy(config.repositoryRoot, summary.deploymentId,
      policyIdentity.policyVersion, policyIdentity.policySha256);
    if (commit.candidateRegistrySha256 !== policy.candidate_registry.sha256
      || summary.decisionCompatibilityStatus !== "phase2_decision_policy_not_yet_available") {
      throw new RuntimePublicError("assessment_integrity_error", "storage", "Assessment-only evidence bindings do not reconcile.", 409);
    }
  }

  let dynamicEvidence: null | {
    labelledRows: number;
    plannedFoldCount: number;
    selectedEvaluationPeriod: { start: string; end: string };
  } = null;
  if (isPhaseTwo) {
    const labelledRows = Number(summary.labelledRows);
    const plannedFoldCount = Number(summary.foldPolicy?.plannedFoldCount);
    const selectedEvaluationPeriod = summary.foldPolicy?.selectedEvaluationPeriod;
    const samePeriod = (value: unknown) =>
      JSON.stringify(value) === JSON.stringify(selectedEvaluationPeriod);
    if (
      !Number.isSafeInteger(labelledRows) ||
      labelledRows < 157 ||
      validation.counts?.labelledRows !== labelledRows ||
      rolling.labelledRows !== labelledRows ||
      comparison.labelledRows !== labelledRows ||
      recommendation.labelledRows !== labelledRows ||
      !Number.isSafeInteger(plannedFoldCount) ||
      plannedFoldCount < 52 ||
      plannedFoldCount > 68 ||
      rolling.plannedFoldCount !== plannedFoldCount ||
      comparison.plannedFoldCount !== plannedFoldCount ||
      recommendation.plannedFoldCount !== plannedFoldCount ||
      rolling.folds?.length !== plannedFoldCount ||
      !selectedEvaluationPeriod ||
      typeof selectedEvaluationPeriod.start !== "string" ||
      typeof selectedEvaluationPeriod.end !== "string" ||
      !samePeriod(rolling.selectedEvaluationPeriod) ||
      !samePeriod(comparison.selectedEvaluationPeriod) ||
      comparison.technicalWinnerModelId !== summary.technicalWinnerModelId ||
      comparison.candidateRegistrySha256 !== commit.candidateRegistrySha256 ||
      rolling.candidateRegistrySha256 !== commit.candidateRegistrySha256
    )
      throw new RuntimePublicError(
        "assessment_integrity_error",
        "storage",
        "The Phase 2 assessment row, fold, period, winner, or registry evidence does not reconcile.",
        409,
      );
    dynamicEvidence = {
      labelledRows,
      plannedFoldCount,
      selectedEvaluationPeriod,
    };
  } else if (
    summary.labelledRows !== 173 ||
    summary.foldPolicy?.plannedFoldCount !== 68 ||
    rolling.plannedFoldCount !== 68 ||
    comparison.plannedFoldCount !== 68 ||
    rolling.folds?.length !== 68
  ) {
    throw new RuntimePublicError(
      "assessment_integrity_error",
      "storage",
      "The historical Phase 1 assessment shape does not reconcile.",
      409,
    );
  }
  if (
    summary.assessmentStatus !== "assessment_complete" ||
    summary.approvalStatus !== "approval_pending" ||
    summary.adoptionStatus !== "not_adopted" ||
    summary.recommendationStatus !== "evidence_only" ||
    summary.recommendationStrength !== "not_available"
  )
    throw new RuntimePublicError(
      "assessment_not_decision_ready",
      "validation",
      "The assessment is not eligible for a model-use decision.",
      409,
    );
  return {
    root,
    commit,
    commitSha256: sha256(commitFile.bytes),
    summary,
    summarySha256: summaryHash,
    comparison,
    rolling,
    recommendation,
    validation,
    policyIdentity,
    isPhaseTwo,
    dynamicEvidence,
  };
}

export async function recordDecision(
  config: RuntimeConfig,
  assessmentId: string,
  choice: DecisionChoice,
  reason: string,
  expectedSummary: string,
  correlationId: string,
  requestedModelId: string | null = null,
  technicalWinnerNotSelectedAcknowledged = false,
  uncertaintyLimitationsAcknowledged = false,
) {
  const index = assessmentDecisionPaths(config.runtimeRoot, assessmentId);
  const lock = await acquire(index.lock);
  try {
    const existingIndex = await jsonBytes(index.active).catch(() => null);
    if (existingIndex) {
      const existing = await readVerifiedDecision(
        config,
        String(existingIndex.value.decisionId),
      );
      if (
        existingIndex.value.assessmentId !== assessmentId ||
        existingIndex.value.decisionCommitSha256 !==
          existing.decisionCommitSha256
      )
        throw new RuntimePublicError(
          "decision_index_integrity_error",
          "storage",
          "The active model-use decision index failed integrity verification.",
          409,
        );
      if (
        existing.decision.decision === choice &&
        existing.decision.reason === reason &&
        existing.decision.selectedModelId === (requestedModelId ?? existing.decision.technicalWinnerModelId)
      )
        return existing;
      if (existing.decision.decision !== "defer")
        throw new RuntimePublicError(
          "decision_conflict",
          "validation",
          "A final model-use decision already exists for this assessment.",
          409,
        );
    }
    const evidence = await readVerifiedAssessment(
      config,
      assessmentId,
      expectedSummary,
    );
    const policy = await loadDecisionPolicy(
      config.repositoryRoot,
      evidence.summary.deploymentId,
      evidence.policyIdentity,
    );
    // Fail closed before anything is written: the policy's own allowedDecisions list is authoritative.
    if (!(policy.allowedDecisions as readonly string[]).includes(choice))
      throw new RuntimePublicError(
        "decision_not_allowed_by_policy",
        "validation",
        "The governed decision policy for this assessment does not allow this decision.",
        409,
      );
    if (
      evidence.commit.assessmentPolicySha256 !==
        policy.allowedAssessmentPolicySha256 ||
      evidence.commit.candidateRegistrySha256 !==
        policy.candidateRegistrySha256 ||
      evidence.summary.provenance.assessmentPolicySha256 !==
        policy.allowedAssessmentPolicySha256
    )
      throw new RuntimePublicError(
        "decision_policy_mismatch",
        "validation",
        "The assessment is outside the active decision policy.",
        409,
      );
    const registrySha256 = sha256(
      await readFile(
        path.join(config.repositoryRoot, "config",
          policy.policyVersion === "p2-v3" || policy.policyVersion === "p2-v4" ? "candidate_models.json" :
          policy.policyVersion === "p2-v2" ? "candidate_models_p2-v1.json" :
          "candidate_models_p1.2a-v1.json"),
      ),
    );
    if (registrySha256 !== policy.candidateRegistrySha256)
      throw new RuntimePublicError(
        "candidate_registry_changed",
        "validation",
        "The governed candidate registry identity has changed.",
        409,
      );
    const age = Date.now() - Date.parse(evidence.summary.committedAt);
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age >
        Math.min(
          config.decisionValiditySeconds,
          policy.assessmentValiditySeconds,
        ) *
          1000
    )
      throw new RuntimePublicError(
        "assessment_expired",
        "validation",
        "The assessment is outside the governed decision validity period.",
        409,
      );
    const winner = evidence.summary.technicalWinnerModelId as string | null;
    const candidates = evidence.summary.candidates as Array<
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Record<string, any>
    >;
    const winnerCandidate =
      candidates.find((value) => value.modelId === winner) ?? null;
    const comparisonCandidates = evidence.comparison.candidates as Array<
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      Record<string, any>
    >;
    const comparisonWinner =
      comparisonCandidates.find((value) => value.modelId === winner) ?? null;
    const requiredFolds = evidence.isPhaseTwo
      ? evidence.dynamicEvidence!.plannedFoldCount
      : 68;
    if (
      evidence.isPhaseTwo &&
      (policy.schemaVersion !== "2.0" ||
        evidence.summary.schemaVersion !== policy.allowedAssessmentSchemaVersion ||
        evidence.comparison.technicalWinnerModelId !== winner ||
        Boolean(winnerCandidate) !== Boolean(comparisonWinner) ||
        (winnerCandidate &&
          (winnerCandidate.parametersSha256 !== comparisonWinner?.parametersSha256 ||
            winnerCandidate.successfulFolds !== comparisonWinner?.successfulFolds ||
            winnerCandidate.failedFolds !== comparisonWinner?.failedFolds ||
            winnerCandidate.selectionEligible !== comparisonWinner?.selectionEligible)))
    )
      throw new RuntimePublicError(
        "technical_winner_evidence_mismatch",
        "validation",
        "The committed Phase 2 technical-winner evidence does not reconcile.",
        409,
      );
    const isDecisionV2 = policy.policyVersion === "p2-v2" || policy.policyVersion === "p2-v3" || policy.policyVersion === "p2-v4";
    const authorizesForecast = decisionPolicyAuthorizesForecast(policy);
    const current = !isDecisionV2 && "currentModelId" in policy
      ? candidates.find((value) => value.modelId === policy.currentModelId) ?? null
      : null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let selected: Record<string, any> | null = null;
    if (choice === "approve_technical_winner") selected = winnerCandidate;
    if (choice === "approve_eligible_non_winner") selected = candidates.find((value) => value.modelId === requestedModelId) ?? null;
    if (choice === "keep_current_model") selected = current;
    const selectedComparison = selected
      ? comparisonCandidates.find((value) => value.modelId === selected!.modelId) ?? null
      : null;
    if (selected && (!selectedComparison ||
        selected.parametersSha256 !== selectedComparison.parametersSha256 ||
        selected.successfulFolds !== selectedComparison.successfulFolds ||
        selected.failedFolds !== selectedComparison.failedFolds ||
        (isDecisionV2 &&
          (!("allowedCandidateIds" in policy) || !policy.allowedCandidateIds.includes(selected.modelId))) ||
        selected.completionStatus !== "complete" ||
        selected.selectionEligible !== true ||
        selected.successfulFolds !== requiredFolds ||
        selected.failedFolds !== 0 ||
        (isDecisionV2
          ? selected.candidateClass !== "learned_model" ||
            !["technical_winner", "eligible_non_winner"].includes(selected.status) ||
            selected.modelFamily !== selectedComparison.modelFamily ||
            selected.preprocessingIdentity !== selectedComparison.preprocessingIdentity ||
            selected.foldPlanSha256 !== evidence.summary.foldPlanSha256
          : selected.deployabilityClass !== "deployable_learned_model")))
      throw new RuntimePublicError(
        "selected_model_not_deployable",
        "validation",
        "The selected assessment model is not governed for runtime forecasting.",
        409,
      );
    if (choice === "approve_eligible_non_winner" && (
      !isDecisionV2 || !selected || selected.modelId === winner || selected.status !== "eligible_non_winner" ||
      requestedModelId !== selected.modelId || technicalWinnerNotSelectedAcknowledged !== true ||
      uncertaintyLimitationsAcknowledged !== true
    )) throw new RuntimePublicError(
      "eligible_override_invalid", "validation",
      "The selected override is not an eligible committed learned candidate.", 409,
    );
    if (isDecisionV2 && choice === "approve_technical_winner" && (
      requestedModelId !== null || !selected || selected.status !== "technical_winner" || uncertaintyLimitationsAcknowledged !== true
    )) throw new RuntimePublicError(
      "technical_winner_approval_invalid", "validation",
      "The technical-winner approval does not satisfy the governed acknowledgement contract.", 409,
    );
    if (choice === "approve_technical_winner" && !selected)
      throw new RuntimePublicError(
        "technical_winner_unavailable",
        "validation",
        "The assessment has no deployable technical winner.",
        409,
      );
    if (choice === "keep_current_model" && !isDecisionV2 && "currentModelId" in policy) {
      const active=evidence.isPhaseTwo?await resolveHistoricalActiveModelP2V1({
        repositoryRoot:config.repositoryRoot,
        runtimeRoot:config.runtimeRoot,
        deploymentId:evidence.summary.deploymentId,
      }):null;
      const profile=active?null:JSON.parse(await readFile(path.join(config.repositoryRoot,"config","deployments",evidence.summary.deploymentId,"profile.json"),"utf8"));
      if (
        !selected ||
        selected.parametersSha256 !== policy.currentModelParameterSha256 ||
        (active?active.modelId!==policy.currentModelId||active.parameterSha256!==policy.currentModelParameterSha256:profile.model?.model_id!==policy.currentModelId||profile.model?.model_parameters_sha256!==policy.currentModelParameterSha256)
      )
        throw new RuntimePublicError(
          "current_model_identity_mismatch",
          "validation",
          "The current Random Forest identity is not valid for this assessment.",
          409,
        );
    }
    const decisionId = randomUUID(),
      authorizationId = selected && authorizesForecast ? randomUUID() : null,
      createdAt = now();
    const supersedes = existingIndex
      ? String(existingIndex.value.decisionId)
      : null;
    const status =
      choice === "approve_technical_winner"
        ? "approved_technical_winner"
        : choice === "approve_eligible_non_winner"
          ? "approved_eligible_non_winner"
        : choice === "keep_current_model"
          ? "current_model_retained"
          : choice === "defer"
            ? "deferred"
            : "assessment_rejected";
    const decision = {
      schemaVersion: policy.schemaVersion,
      decisionId,
      assessmentId,
      assessmentCommitSha256: evidence.commitSha256,
      ...(evidence.isPhaseTwo
        ? {
            assessmentSchemaVersion: "2.0",
            assessmentLabelledRows: evidence.dynamicEvidence!.labelledRows,
            assessmentPlannedFoldCount:
              evidence.dynamicEvidence!.plannedFoldCount,
            selectedEvaluationPeriod:
              evidence.dynamicEvidence!.selectedEvaluationPeriod,
          }
        : {}),
      assessmentSummarySha256: evidence.summarySha256,
      comparisonSha256:
        evidence.summary.evidenceHashes.candidateComparisonSha256,
      recommendationSha256:
        evidence.summary.evidenceHashes.recommendationSha256,
      foldPlanSha256: evidence.summary.foldPlanSha256,
      datasetId: evidence.summary.datasetId,
      deploymentId: evidence.summary.deploymentId,
      validationRecordSha256:
        evidence.summary.provenance.validationRecordSha256,
      assessmentPolicyId: policy.allowedAssessmentPolicyId,
      assessmentPolicyVersion: policy.allowedAssessmentPolicyVersion,
      assessmentPolicySha256: policy.allowedAssessmentPolicySha256,
      decisionPolicyId: policy.policyId,
      decisionPolicyVersion: policy.policyVersion,
      decisionPolicySha256: policy.policySha256,
      candidateRegistrySha256: policy.candidateRegistrySha256,
      technicalWinnerModelId: winner,
      technicalWinnerParameterSha256: winnerCandidate?.parametersSha256 ?? null,
      decision: choice,
      selectedModelId: selected?.modelId ?? null,
      selectedModelParameterSha256: selected?.parametersSha256 ?? null,
      ...(isDecisionV2 ? {
        selectionType: choice === "approve_technical_winner" ? "technical_winner" : "eligible_non_winner_override",
        selectedModelFamily: selected?.modelFamily ?? null,
        selectedModelPreprocessingIdentity: selected?.preprocessingIdentity ?? null,
        selectedCandidateStatus: selected?.status ?? null,
        featureOrderSha256: "featureOrderSha256" in policy ? policy.featureOrderSha256 : null,
        technicalWinnerNotSelectedAcknowledged: choice === "approve_eligible_non_winner" ? true : false,
        uncertaintyLimitationsAcknowledged: true,
        deploymentModelAdopted: false,
      } : {}),
      decisionScope: policy.decisionScope,
      operatorType: "trusted_internal_unverified",
      operatorIdentifier: config.internalOperatorId,
      institutionalApproval: false,
      reason,
      limitationsAcknowledged: true,
      decisionStatus: status,
      forecastAuthorized: Boolean(selected) && authorizesForecast,
      authorizationId,
      createdAt,
      correlationId,
      supersedesDecisionId: supersedes,
      supersessionStatus: supersedes ? "supersedes_defer" : "active",
    };
    const dPaths = decisionPaths(config.runtimeRoot, decisionId);
    const temporary = `${dPaths.root}.tmp-${process.pid}-${Date.now()}`;
    await mkdir(temporary, { recursive: false, mode: 0o700 });
    const decisionBytes = Buffer.from(`${JSON.stringify(decision, null, 2)}\n`);
    await writeJsonAtomic(path.join(temporary, "decision.json"), decision);
    const decisionCommit = {
      schemaVersion: policy.schemaVersion,
      decisionId,
      assessmentId,
      decisionSha256: sha256(decisionBytes),
      assessmentCommitSha256: evidence.commitSha256,
      decisionPolicySha256: policy.policySha256,
      ...(evidence.isPhaseTwo
        ? {
            assessmentSchemaVersion: "2.0",
            assessmentSummarySha256: evidence.summarySha256,
            assessmentPolicyId: policy.allowedAssessmentPolicyId,
            assessmentPolicyVersion: policy.allowedAssessmentPolicyVersion,
            assessmentPolicySha256: policy.allowedAssessmentPolicySha256,
            decisionPolicyId: policy.policyId,
            decisionPolicyVersion: policy.policyVersion,
            foldPlanSha256: evidence.summary.foldPlanSha256,
            assessmentLabelledRows: evidence.dynamicEvidence!.labelledRows,
            assessmentPlannedFoldCount:
              evidence.dynamicEvidence!.plannedFoldCount,
          }
        : {}),
      status: "committed",
      committedAt: createdAt,
      latestPointerUpdated: false,
      deploymentProfileModified: false,
    };
    await writeJsonAtomic(path.join(temporary, "commit.json"), decisionCommit);
    await rename(temporary, dPaths.root);
    await immutableDirectory(dPaths.root);
    const decisionCommitBytes = await readFile(dPaths.commit);
    const decisionCommitSha256 = sha256(decisionCommitBytes);
    await mkdir(index.root, { recursive: true, mode: 0o700 });
    await writeJsonAtomic(index.active, {
      schemaVersion: "1.0",
      assessmentId,
      decisionId,
      decisionCommitSha256,
      authorizationId,
      updatedAt: createdAt,
    });
    if (authorizationId && selected) {
      try {
        const a = authorizationPaths(config.runtimeRoot, authorizationId);
        const temp = `${a.root}.tmp-${process.pid}-${Date.now()}`;
        await mkdir(temp, { recursive: false, mode: 0o700 });
        const expiresAt = new Date(
          Date.parse(createdAt) +
            Math.min(
              config.decisionValiditySeconds,
              policy.assessmentValiditySeconds,
            ) *
              1000,
        ).toISOString();
        const authorization = {
          schemaVersion: policy.schemaVersion,
          authorizationId,
          decisionId,
          decisionCommitSha256,
          assessmentId,
          assessmentCommitSha256: evidence.commitSha256,
          ...(evidence.isPhaseTwo
            ? {
                assessmentPolicyId: policy.allowedAssessmentPolicyId,
                assessmentPolicyVersion:
                  policy.allowedAssessmentPolicyVersion,
                assessmentPolicySha256:
                  policy.allowedAssessmentPolicySha256,
                decisionPolicyId: policy.policyId,
                decisionPolicyVersion: policy.policyVersion,
                decisionPolicySha256: policy.policySha256,
                assessmentLabelledRows:
                  evidence.dynamicEvidence!.labelledRows,
                assessmentPlannedFoldCount:
                  evidence.dynamicEvidence!.plannedFoldCount,
                foldPlanSha256: evidence.summary.foldPlanSha256,
              }
            : {}),
          datasetId: evidence.summary.datasetId,
          deploymentId: evidence.summary.deploymentId,
          selectedModelId: selected.modelId,
          selectedModelParameterSha256: selected.parametersSha256,
          ...(isDecisionV2 ? {
            selectedModelFamily: selected.modelFamily,
            selectedModelPreprocessingIdentity: selected.preprocessingIdentity,
            candidateRegistrySha256: policy.candidateRegistrySha256,
            featureOrderSha256: "featureOrderSha256" in policy ? policy.featureOrderSha256 : null,
            selectionType: choice === "approve_technical_winner" ? "technical_winner" : "eligible_non_winner_override",
            technicalWinnerModelId: winner,
            technicalWinnerNotSelectedAcknowledged: choice === "approve_eligible_non_winner",
            uncertaintyLimitationsAcknowledged: true,
            deploymentModelAdopted: false,
          } : {}),
          workflowMode: "approved_assessment_forecast",
          scope: "one_run",
          initialStatus: "available",
          createdAt,
          expiresAt,
          policyId: policy.policyId,
          policyVersion: policy.policyVersion,
          policySha256: policy.policySha256,
        };
        await writeJsonAtomic(
          path.join(temp, "authorization.json"),
          authorization,
        );
        const authorizationBytes = await readFile(
          path.join(temp, "authorization.json"),
        );
        await writeJsonAtomic(path.join(temp, "commit.json"), {
          schemaVersion: "1.0",
          authorizationId,
          decisionId,
          authorizationSha256: sha256(authorizationBytes),
          decisionCommitSha256,
          status: "committed",
          committedAt: createdAt,
        });
        await rename(temp, a.root);
        await immutableDirectory(a.root);
      } catch {
        throw new RuntimePublicError(
          "authorization_creation_incomplete",
          "storage",
          "The decision was committed, but its one-run authorization could not be completed. Controlled recovery is required.",
          500,
        );
      }
    }
    return readVerifiedDecision(config, decisionId);
  } finally {
    await lock.close();
    await rm(index.lock, { force: true });
  }
}

export async function readVerifiedDecision(
  config: RuntimeConfig,
  decisionId: string,
) {
  const paths = decisionPaths(config.runtimeRoot, decisionId);
  const [decisionFile, commitFile] = await Promise.all([
    jsonBytes(paths.decision),
    jsonBytes(paths.commit),
  ]).catch(() => {
    throw new RuntimePublicError(
      "decision_not_found",
      "validation",
      "The model-use decision was not found.",
      404,
    );
  });
  const decision = decisionFile.value,
    commit = commitFile.value;
  const phaseTwo = decision.schemaVersion === "2.0";
  const assessmentIdentity: CommittedAssessmentPolicyIdentity = phaseTwo
    ? {
        schemaVersion: "2.0",
        policyId: decision.assessmentPolicyId,
        policyVersion: decision.assessmentPolicyVersion,
        policySha256: decision.assessmentPolicySha256,
      }
    : {
        schemaVersion: "1.0",
        policyId: decision.assessmentPolicyId,
        policyVersion: decision.assessmentPolicyVersion,
        policySha256: decision.assessmentPolicySha256,
      };
  const policy = await loadDecisionPolicy(
    config.repositoryRoot,
    decision.deploymentId,
    assessmentIdentity,
  );
  const policyV2 = policy.policyVersion === "p2-v2" || policy.policyVersion === "p2-v3" || policy.policyVersion === "p2-v4" ? policy : null;
  if (
    decision.schemaVersion !== policy.schemaVersion ||
    decision.decisionPolicyId !== policy.policyId ||
    decision.decisionPolicyVersion !== policy.policyVersion ||
    decision.decisionPolicySha256 !== policy.policySha256 ||
    decision.candidateRegistrySha256 !== policy.candidateRegistrySha256 ||
    commit.status !== "committed" ||
    commit.schemaVersion !== policy.schemaVersion ||
    commit.decisionId !== decisionId ||
    commit.decisionSha256 !== sha256(decisionFile.bytes) ||
    commit.assessmentCommitSha256 !== decision.assessmentCommitSha256 ||
    commit.decisionPolicySha256 !== decision.decisionPolicySha256 ||
    (phaseTwo &&
      (commit.assessmentSchemaVersion !== decision.assessmentSchemaVersion ||
        commit.assessmentSummarySha256 !== decision.assessmentSummarySha256 ||
        commit.assessmentPolicyId !== decision.assessmentPolicyId ||
        commit.assessmentPolicyVersion !== decision.assessmentPolicyVersion ||
        commit.assessmentPolicySha256 !== decision.assessmentPolicySha256 ||
        commit.decisionPolicyId !== decision.decisionPolicyId ||
        commit.decisionPolicyVersion !== decision.decisionPolicyVersion ||
        commit.foldPlanSha256 !== decision.foldPlanSha256 ||
        commit.assessmentLabelledRows !== decision.assessmentLabelledRows ||
        commit.assessmentPlannedFoldCount !==
          decision.assessmentPlannedFoldCount)) ||
    (decision.decisionPolicyVersion === "p2-v4" &&
      (decision.decisionScope !== "model_selection_record" ||
        decision.forecastAuthorized !== false ||
        decision.authorizationId !== null)) ||
    (decision.decisionPolicyVersion !== "p2-v4" && decision.decisionScope !== "one_run") ||
    (["p2-v2", "p2-v3", "p2-v4"].includes(decision.decisionPolicyVersion) &&
      (!policyV2 ||
        decision.featureOrderSha256 !== policyV2.featureOrderSha256 ||
        decision.deploymentModelAdopted !== false ||
        decision.uncertaintyLimitationsAcknowledged !== true ||
        !policyV2.allowedCandidateIds.includes(decision.selectedModelId) ||
        !["technical_winner", "eligible_non_winner"].includes(decision.selectedCandidateStatus))) ||
    commit.latestPointerUpdated !== false
  )
    throw new RuntimePublicError(
      "decision_integrity_error",
      "storage",
      "The model-use decision failed integrity verification.",
      409,
    );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let authorization: null | Record<string, any> = null,
    authorizationCommitSha256: string | null = null,
    committedRunId: string | null = null,
    authorizationStatus:
      | "not_authorized"
      | "authorization_incomplete"
      | "available"
      | "reserved"
      | "consumed" =
      "not_authorized";
  if (decision.authorizationId) {
    const p = authorizationPaths(config.runtimeRoot, decision.authorizationId);
    let pair: Awaited<ReturnType<typeof jsonBytes>>[] | null = null;
    try {
      pair = await Promise.all([
        jsonBytes(p.authorization),
        jsonBytes(p.commit),
      ]);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        throw new RuntimePublicError(
          "authorization_integrity_error",
          "storage",
          "The forecast authorization files could not be verified.",
          409,
        );
    }
    if (!pair) {
      authorizationStatus = "authorization_incomplete";
      return {
        decision,
        commit,
        decisionCommitSha256: sha256(commitFile.bytes),
        authorization,
        authorizationCommitSha256,
        authorizationStatus,
        committedRunId,
      };
    }
    const [a, c] = pair;
    authorizationCommitSha256 = sha256(c.bytes);
    if (
      a.value.schemaVersion !== decision.schemaVersion ||
      a.value.authorizationId !== decision.authorizationId ||
      a.value.decisionId !== decisionId ||
      c.value.authorizationSha256 !== sha256(a.bytes) ||
      c.value.authorizationId !== decision.authorizationId ||
      c.value.decisionId !== decisionId ||
      c.value.decisionCommitSha256 !== sha256(commitFile.bytes) ||
      c.value.status !== "committed" ||
      a.value.decisionCommitSha256 !== sha256(commitFile.bytes) ||
      a.value.assessmentId !== decision.assessmentId ||
      a.value.assessmentCommitSha256 !== decision.assessmentCommitSha256 ||
      a.value.datasetId !== decision.datasetId ||
      a.value.deploymentId !== decision.deploymentId ||
      a.value.selectedModelId !== decision.selectedModelId ||
      a.value.selectedModelParameterSha256 !==
        decision.selectedModelParameterSha256 ||
      a.value.workflowMode !== "approved_assessment_forecast" ||
      a.value.scope !== "one_run" ||
      a.value.initialStatus !== "available" ||
      a.value.policyId !== decision.decisionPolicyId ||
      a.value.policyVersion !== decision.decisionPolicyVersion ||
      a.value.policySha256 !== decision.decisionPolicySha256 ||
      !Number.isFinite(Date.parse(a.value.createdAt)) ||
      !Number.isFinite(Date.parse(a.value.expiresAt)) ||
      Date.parse(a.value.expiresAt) <= Date.parse(a.value.createdAt) ||
      (phaseTwo &&
        (a.value.assessmentPolicyId !== decision.assessmentPolicyId ||
          a.value.assessmentPolicyVersion !== decision.assessmentPolicyVersion ||
          a.value.assessmentPolicySha256 !== decision.assessmentPolicySha256 ||
          a.value.decisionPolicyId !== decision.decisionPolicyId ||
          a.value.decisionPolicyVersion !== decision.decisionPolicyVersion ||
          a.value.decisionPolicySha256 !== decision.decisionPolicySha256 ||
          a.value.assessmentLabelledRows !== decision.assessmentLabelledRows ||
          a.value.assessmentPlannedFoldCount !==
            decision.assessmentPlannedFoldCount ||
          a.value.foldPlanSha256 !== decision.foldPlanSha256)) ||
      (["p2-v2", "p2-v3"].includes(decision.decisionPolicyVersion) &&
        (a.value.selectedModelFamily !== decision.selectedModelFamily ||
          a.value.selectedModelPreprocessingIdentity !== decision.selectedModelPreprocessingIdentity ||
          a.value.candidateRegistrySha256 !== decision.candidateRegistrySha256 ||
          a.value.featureOrderSha256 !== decision.featureOrderSha256 ||
          a.value.selectionType !== decision.selectionType ||
          a.value.technicalWinnerModelId !== decision.technicalWinnerModelId ||
          a.value.technicalWinnerNotSelectedAcknowledged !== decision.technicalWinnerNotSelectedAcknowledged ||
          a.value.uncertaintyLimitationsAcknowledged !== true ||
          a.value.deploymentModelAdopted !== false))
    )
      throw new RuntimePublicError(
        "authorization_integrity_error",
        "storage",
        "The forecast authorization failed integrity verification.",
        409,
      );
    authorization = a.value;
    const consumption = await jsonBytes(p.consumption).catch((error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new RuntimePublicError(
        "authorization_integrity_error",
        "storage",
        "The forecast authorization consumption record failed integrity verification.",
        409,
      );
    });
    if (consumption) {
      if (
        consumption.value.authorizationId !== decision.authorizationId ||
        consumption.value.decisionId !== decisionId ||
        consumption.value.eventType !== "consumed" ||
        typeof consumption.value.jobId !== "string" ||
        typeof consumption.value.runId !== "string"
      )
        throw new RuntimePublicError(
          "authorization_integrity_error",
          "storage",
          "The forecast authorization consumption record failed integrity verification.",
          409,
        );
      authorizationStatus = "consumed";
      committedRunId = consumption.value.runId;
    } else {
      const reservation = await jsonBytes(p.reservation).catch((error) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw new RuntimePublicError(
          "authorization_integrity_error",
          "storage",
          "The forecast authorization reservation failed integrity verification.",
          409,
        );
      });
      if (reservation) {
        if (
          reservation.value.schemaVersion !== "1.0" ||
          reservation.value.authorizationId !== decision.authorizationId ||
          reservation.value.decisionId !== decisionId ||
          reservation.value.eventType !== "reserved" ||
          typeof reservation.value.jobId !== "string" ||
          typeof reservation.value.runId !== "string"
        )
          throw new RuntimePublicError(
            "authorization_integrity_error",
            "storage",
            "The forecast authorization reservation failed integrity verification.",
            409,
          );
        authorizationStatus = "reserved";
      } else authorizationStatus = "available";
    }
    if (authorizationStatus === "reserved") {
      const runs = runtimeCollectionPaths(config.runtimeRoot).runs;
      for (const entry of await readdir(runs, { withFileTypes: true }).catch(
        () => [],
      )) {
        if (!entry.isDirectory()) continue;
        const run = await jsonBytes(
          path.join(runs, entry.name, "metadata", "run.json"),
        ).catch(() => null);
        const commitRun = await jsonBytes(
          path.join(runs, entry.name, "metadata", "commit.json"),
        ).catch(() => null);
        if (
          run?.value.authorizationId === decision.authorizationId &&
          commitRun?.value.status === "committed"
        ) {
          authorizationStatus = "consumed";
          committedRunId = entry.name;
          break;
        }
      }
    }
    if (committedRunId) {
      const committedRun = await jsonBytes(
        path.join(
          runtimeCollectionPaths(config.runtimeRoot).runs,
          committedRunId,
          "metadata",
          "commit.json",
        ),
      ).catch(() => null);
      if (
        !committedRun ||
        committedRun.value.status !== "committed" ||
        committedRun.value.runId !== committedRunId ||
        committedRun.value.decisionId !== decisionId ||
        committedRun.value.authorizationId !== decision.authorizationId ||
        committedRun.value.selectedModelId !== decision.selectedModelId
      )
        throw new RuntimePublicError(
          "approved_forecast_integrity_error",
          "storage",
          "The committed selected-model forecast failed decision binding verification.",
          409,
        );
    }
  }
  return {
    decision,
    commit,
    decisionCommitSha256: sha256(commitFile.bytes),
    authorization,
    authorizationCommitSha256,
    authorizationStatus,
    committedRunId,
  };
}

export async function readVerifiedAssessmentDecisionState(
  config: RuntimeConfig,
  assessmentId: string,
) {
  const index = assessmentDecisionPaths(config.runtimeRoot, assessmentId);
  const active = await jsonBytes(index.active).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new RuntimePublicError(
      "decision_index_integrity_error",
      "storage",
      "The assessment decision index could not be verified.",
      409,
    );
  });
  if (!active) return null;
  const value = active.value;
  if (
    value.schemaVersion !== "1.0" ||
    value.assessmentId !== assessmentId ||
    typeof value.decisionId !== "string" ||
    typeof value.decisionCommitSha256 !== "string"
  )
    throw new RuntimePublicError(
      "decision_index_integrity_error",
      "storage",
      "The assessment decision index failed identity verification.",
      409,
    );
  const verified = await readVerifiedDecision(config, value.decisionId);
  if (
    verified.decision.assessmentId !== assessmentId ||
    verified.decisionCommitSha256 !== value.decisionCommitSha256 ||
    verified.decision.authorizationId !== value.authorizationId
  )
    throw new RuntimePublicError(
      "decision_index_integrity_error",
      "storage",
      "The assessment decision index does not match immutable decision evidence.",
      409,
    );
  return {
    decisionId: verified.decision.decisionId as string,
    outcome: verified.decision.decision as DecisionChoice,
    decisionStatus: verified.decision.decisionStatus as string,
    selectedModelId: (verified.decision.selectedModelId as string | null) ?? null,
    forecastAuthorized: verified.decision.forecastAuthorized === true,
    authorizationId: (verified.decision.authorizationId as string | null) ?? null,
    authorizationStatus: verified.authorizationStatus,
    committedRunId: verified.committedRunId,
    decisionCommitSha256: verified.decisionCommitSha256,
    createdAt: verified.decision.createdAt as string,
  };
}
