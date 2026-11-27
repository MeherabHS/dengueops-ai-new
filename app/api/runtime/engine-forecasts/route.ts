import { randomUUID } from "node:crypto";
import { requireSuperUser } from "@/lib/auth/authorization";
import { loadRuntimeConfig } from "@/lib/runtime/config";
import { listEngineForecasts } from "@/lib/runtime/engine-forecast";
import { errorResponse } from "@/lib/runtime/errors";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<Response> {
  const correlationId = randomUUID();
  try {
    await requireSuperUser(request);
    return Response.json({ ok: true, items: await listEngineForecasts(loadRuntimeConfig().runtimeRoot) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = errorResponse(error, correlationId);
    return Response.json(failure.body, { status: failure.status });
  }
}
