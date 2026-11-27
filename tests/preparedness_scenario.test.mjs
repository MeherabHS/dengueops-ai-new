import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

const root = path.resolve(import.meta.dirname, "..");
const scenario = await import("../lib/runtime/preparedness-scenario.ts");
const { computeScenario, loadPreparednessPolicy } = scenario.default || scenario;

const forecast = { forecastId: "f", forecastSha256: "a".repeat(64), targetPeriod: "2026-09-21", pointForecast: 4822,
  intervals: [{ coverage: 0.5, lower: 4780, upper: 4935 }, { coverage: 0.9, lower: 4346, upper: 5394 }] };

test("Little's law occupancy follows the governed policy and labels every bed source", async () => {
  const { policy, officialBeds } = await loadPreparednessPolicy(root);
  const s = computeScenario({ policy, officialBeds, forecast });
  const los = policy.length_of_stay_days;
  assert.equal(s.occupied.central, Math.round((4822 / 7) * los.central));
  assert.equal(s.occupied.low, Math.round((4346 / 7) * los.low));
  assert.equal(s.occupied.high, Math.round((5394 / 7) * los.high));
  assert.equal(s.cityOccupied.central, Math.round((4822 / 7) * los.central * policy.city_share.value));
  assert.equal(s.publicOccupied.central, Math.round((4822 / 7) * los.central * policy.city_share.value * policy.public_hospital_share.value));
  assert.equal(policy.city_share.verification, "unverified_assumption", "an uncited share must stay labelled as an assumption");
  assert.ok(s.occupied.low <= s.occupied.central && s.occupied.central <= s.occupied.high);
  // Every in-scope hospital is listed; out-of-scope ones (outside the city) are not.
  assert.equal(s.hospitals.length, policy.hospitals.filter((h) => h.within_scope).length);
  assert.ok(!s.hospitals.some((h) => /outside/i.test(h.name)));
  // Reported beds keep their source; synthetic beds are derived from the official total; unknown stays unknown.
  for (const h of s.hospitals) {
    if (h.dengueBedsBasis === "reported") assert.ok(h.dengueBedsSource?.url.startsWith("https://"));
    if (h.dengueBedsBasis === "synthetic") assert.equal(h.dengueBeds, Math.max(1, Math.round((h.officialBeds ?? 0) * policy.synthetic_dengue_bed_share)));
    if (h.dengueBedsBasis === "unknown") assert.equal(h.projected, null);
  }
  const split = s.hospitals.reduce((total, h) => total + (h.projected ? (s.publicOccupied.central * (h.dengueBeds ?? 0)) / s.publicDengueBeds.total : 0), 0);
  assert.ok(Math.abs(split - s.publicOccupied.central) < 1e-6, "the proportional split adds up to the public total");
  assert.deepEqual(s.policy, { version: policy.policy_version, sha256: policy.policy_sha256 });
});

test("a forecast without the policy's range coverage is refused", async () => {
  const { policy, officialBeds } = await loadPreparednessPolicy(root);
  assert.throws(() => computeScenario({ policy, officialBeds, forecast: { ...forecast, intervals: [{ coverage: 0.5, lower: 1, upper: 2 }] } }), /coverage/);
});

test("an edited preparedness policy fails closed", async () => {
  const copy = await mkdtemp(path.join(tmpdir(), "preparedness-policy-"));
  try {
    for (const dir of ["config"]) await cp(path.join(root, dir), path.join(copy, dir), { recursive: true });
    const file = path.join(copy, "config", "engine", "preparedness_policy_pp1.json");
    const text = await readFile(file, "utf8");
    await writeFile(file, text.replace('"central": 5', '"central": 9'));
    await assert.rejects(() => loadPreparednessPolicy(copy), (error) => error.code === "preparedness_policy_invalid");
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
});
