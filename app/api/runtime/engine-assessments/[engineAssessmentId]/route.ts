import { randomUUID } from "node:crypto";
import { requireSuperUser } from "@/lib/auth/authorization";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { loadTuningSpec, readEngineAssessment } from "@/lib/runtime/engine-assessment";
import { readEngineDecision, readEngineForecast } from "@/lib/runtime/engine-forecast";
import { errorResponse } from "@/lib/runtime/errors";

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext<"/api/runtime/engine-assessments/[engineAssessmentId]">): Promise<Response> {
  const correlationId = randomUUID();
  try {
    await requireSuperUser(request);
    const { engineAssessmentId } = await context.params;
    const config = loadRuntimeConfig();
    const { commit, evidence, automl } = await readEngineAssessment(config.runtimeRoot, engineAssessmentId);
    const decision = await readEngineDecision(config.runtimeRoot, engineAssessmentId);
    const forecast = decision ? await readEngineForecast(config.runtimeRoot, String(decision.forecastId)).catch(() => null) : null;
    const tuning = await loadTuningSpec(config.repositoryRoot).catch(() => null);
    return Response.json({
      ok: true, engineAssessmentId, committedAt: commit.committedAt,
      reviewedEvidenceSha256: commit.automlEvidenceSha256 ?? commit.evidenceSha256,
      evidence, automl, decision, forecast, tuning,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
