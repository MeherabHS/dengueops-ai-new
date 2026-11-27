import { randomUUID } from "node:crypto";
import { requireSuperUser } from "@/lib/auth/authorization";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { readEngineForecast } from "@/lib/runtime/engine-forecast";
import { errorResponse } from "@/lib/runtime/errors";

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext<"/api/runtime/engine-forecasts/[forecastId]">): Promise<Response> {
  const correlationId = randomUUID();
  try {
    await requireSuperUser(request);
    const { forecastId } = await context.params;
    return Response.json({ ok: true, forecast: await readEngineForecast(loadRuntimeConfig().runtimeRoot, forecastId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
