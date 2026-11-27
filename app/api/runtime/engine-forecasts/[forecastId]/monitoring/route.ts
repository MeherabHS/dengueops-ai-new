import { randomUUID } from "node:crypto";
import { requireSuperUserMutation } from "@/lib/auth/authorization";
import { readBoundedJson } from "@/lib/http/request-body";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { monitorEngineForecast } from "@/lib/runtime/engine-forecast";
import { errorResponse, RuntimePublicError } from "@/lib/runtime/errors";

export const runtime = "nodejs";

export async function POST(request: Request, context: RouteContext<"/api/runtime/engine-forecasts/[forecastId]/monitoring">): Promise<Response> {
  const correlationId = randomUUID();
  try {
    await requireSuperUserMutation(request);
    const { forecastId } = await context.params;
    const body = await readBoundedJson<Record<string, unknown>>(request);
    if (Object.keys(body).some((key) => !["workspaceId", "validationRecordSha256"].includes(key))) {
      throw new RuntimePublicError("unexpected_monitoring_field", "validation", "The monitoring request contains an unsupported field.", 400);
    }
    const report = await monitorEngineForecast(loadRuntimeConfig(), forecastId, { workspaceId: String(body.workspaceId ?? ""), validationRecordSha256: String(body.validationRecordSha256 ?? "") });
    return Response.json({ ok: true, report }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
