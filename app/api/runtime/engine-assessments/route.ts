import { randomUUID } from "node:crypto";
import { requireSuperUser, requireSuperUserMutation } from "@/lib/auth/authorization";
import { readBoundedJson } from "@/lib/http/request-body";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { listEngineAssessments, startEngineAssessment, type StartEngineAssessmentBody } from "@/lib/runtime/engine-assessment";
import { errorResponse, RuntimePublicError } from "@/lib/runtime/errors";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const correlationId = randomUUID();
  try {
    await requireSuperUserMutation(request);
    const body = await readBoundedJson<Partial<StartEngineAssessmentBody> & Record<string, unknown>>(request);
    const allowed = new Set(["workspaceId", "validationRecordSha256", "contractId"]);
    if (Object.keys(body).some((key) => !allowed.has(key))) {
      throw new RuntimePublicError("unexpected_engine_assessment_field", "validation", "The engine assessment request contains an unsupported field.", 400);
    }
    const result = await startEngineAssessment(loadRuntimeConfig(), {
      workspaceId: String(body.workspaceId ?? ""), validationRecordSha256: String(body.validationRecordSha256 ?? ""),
      contractId: String(body.contractId ?? ""),
    });
    return Response.json(result, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}

export async function GET(request: Request): Promise<Response> {
  const correlationId = randomUUID();
  try {
    await requireSuperUser(request);
    const items = await listEngineAssessments(loadRuntimeConfig().runtimeRoot);
    return Response.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
