import { randomUUID } from "node:crypto";
import { requireSuperUser } from "@/lib/auth/authorization";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { readEngineAssessment } from "@/lib/runtime/engine-assessment";
import { errorResponse } from "@/lib/runtime/errors";

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext<"/api/runtime/engine-assessments/[engineAssessmentId]">): Promise<Response> {
  const correlationId = randomUUID();
  try {
    await requireSuperUser(request);
    const { engineAssessmentId } = await context.params;
    const { commit, evidence, automl } = await readEngineAssessment(loadRuntimeConfig().runtimeRoot, engineAssessmentId);
    return Response.json({ ok: true, engineAssessmentId, committedAt: commit.committedAt, evidence, automl }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
