import { randomUUID } from "node:crypto";
import { requireSuperUserMutation } from "@/lib/auth/authorization";
import { readBoundedJson } from "@/lib/http/request-body";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { decideAndForecast, type EngineDecisionBody } from "@/lib/runtime/engine-forecast";
import { errorResponse, RuntimePublicError } from "@/lib/runtime/errors";

export const runtime = "nodejs";

export async function POST(request: Request, context: RouteContext<"/api/runtime/engine-assessments/[engineAssessmentId]/decision">): Promise<Response> {
  const correlationId = randomUUID();
  try {
    const session = await requireSuperUserMutation(request);
    const { engineAssessmentId } = await context.params;
    const body = await readBoundedJson<Partial<EngineDecisionBody> & Record<string, unknown>>(request);
    const allowed = new Set(["variantId", "reason", "acknowledgeAlternative", "expectedEvidenceSha256"]);
    if (Object.keys(body).some((key) => !allowed.has(key))) {
      throw new RuntimePublicError("unexpected_engine_decision_field", "validation", "The decision request contains an unsupported field.", 400);
    }
    const result = await decideAndForecast(loadRuntimeConfig(), engineAssessmentId, {
      variantId: String(body.variantId ?? ""), reason: String(body.reason ?? ""), acknowledgeAlternative: body.acknowledgeAlternative === true,
      expectedEvidenceSha256: String(body.expectedEvidenceSha256 ?? ""),
    }, session.sub);
    return Response.json({ ok: true, ...result }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
