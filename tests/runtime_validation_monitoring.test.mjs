import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const read=path=>readFile(new URL(`../${path}`,import.meta.url),"utf8");

test("Validation page exposes read-only lifecycle-aware monitoring",async()=>{
  const page=await read("app/archive/evidence/page.tsx"),panel=await read("components/validation/ForecastOutcomeMonitoringSummary.tsx"),client=await read("lib/runtime/client.ts");
  assert.match(page,/ForecastOutcomeMonitoringSummary/);
  assert.match(panel,/quick_forecast_p1/);assert.match(panel,/quick_forecast_p2/);assert.match(panel,/approved_forecast_p1/);assert.match(panel,/approved_forecast_p2/);
  assert.match(panel,/does not classify model health/);assert.match(panel,/Performance monitoring awaiting verified outcomes/);assert.match(panel,/not an invalid-policy/);assert.match(panel,/Unknown source rejected/);
  assert.match(panel,/<details[\s\S]*Technical evidence[\s\S]*summary\.policyVersion/);
  assert.match(client,/\/api\/runtime\/monitoring\/summary/);
  assert.doesNotMatch(panel+client,/x-dengueops-internal-monitoring-secret|DENGUEOPS_INTERNAL_MONITORING_SECRET/);
  assert.doesNotMatch(panel,/fetch\([^)]*forecast-outcomes|method:\s*["']POST/);
});
