import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { RuntimePublicError } from "./errors";
import { assertContained } from "./paths";
import { loadPolicyManifest } from "./policy-manifest";

// Bed-occupancy planning scenario (docs/PREPAREDNESS_SCENARIO_SCOPE.md). Little's law: occupied beds equal the
// admission rate times the average length of stay (Little 1961). DGHS weekly counts are hospital admissions, so the
// approved forecast is the admission rate. Outputs are planning scenarios, never directives; hospital-level figures
// are a labelled proportional split. Every input is a fingerprinted, versioned document.

type Source = { citation: string; url: string; date: string; kind: "peer_reviewed" | "government" | "news_report" | "official_registry"; note?: string };
type Hospital = {
  key: string; name: string; capacity_reference_id: string | null; within_scope: boolean;
  dengue_designation: { year: number; source: Source } | null;
  reported_dengue_beds: { value: number; confidence: "high" | "medium" | "low"; source: Source } | null;
};
export interface PreparednessPolicy {
  schema_version: "1.0"; policy_id: string; policy_version: string; policy_sha256: string; description: string; scope_record: string;
  data_scope: { geography_id: string; geography_label: string; forecast_unit: string };
  method: "littles_law_occupancy";
  length_of_stay_days: { low: number; central: number; high: number; sources: Source[] };
  forecast_range_coverage: number;
  city_share: { value: number; basis: string; verification: "verified_source" | "unverified_assumption"; sources: Source[] };
  public_hospital_share: { value: number; basis: string; sources: Source[] };
  synthetic_dengue_bed_share: number;
  capacity_reference: { file: string; document_sha256: string };
  hospitals: Hospital[];
  prohibited_outputs: string[];
}

export type BedBasis = "reported" | "synthetic" | "unknown";
export interface HospitalScenario {
  key: string; name: string; officialBeds: number | null; officialBedsBasis: string | null;
  designation: { year: number; source: Source } | null;
  dengueBeds: number | null; dengueBedsBasis: BedBasis; dengueBedsSource: Source | null; confidence: "high" | "medium" | "low" | null;
  projected: { low: number; central: number; high: number } | null; overCapacityIn: "none" | "high_only" | "central";
}
export interface PreparednessScenario {
  policy: { version: string; sha256: string };
  forecast: { forecastId: string; forecastSha256: string; targetPeriod: string; pointForecast: number; lower: number; upper: number; coverage: number };
  lengthOfStay: PreparednessPolicy["length_of_stay_days"];
  cityShare: PreparednessPolicy["city_share"];
  publicShare: PreparednessPolicy["public_hospital_share"];
  syntheticDengueBedShare: number;
  occupied: { low: number; central: number; high: number };        // whole forecast area
  cityOccupied: { low: number; central: number; high: number };    // Dhaka city hospitals (city share applied)
  publicOccupied: { low: number; central: number; high: number };  // city public hospitals (both shares applied)
  publicDengueBeds: { reported: number; synthetic: number; total: number; unknownHospitals: number };
  hospitals: HospitalScenario[];
  geographyLabel: string;
}

const sha = (bytes: Buffer) => createHash("sha256").update(bytes.toString("utf8").replace(/\r\n/g, "\n")).digest("hex");
const invalid = () => new RuntimePublicError("preparedness_policy_invalid", "configuration", "The preparedness scenario policy failed verification.", 503);

/** Field checks mirroring config/engine/preparedness_policy.schema.json for everything the computation uses. */
export function wellFormedPreparednessPolicy(p: PreparednessPolicy): boolean {
  const los = p.length_of_stay_days;
  const positive = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;
  return p.schema_version === "1.0" && p.method === "littles_law_occupancy"
    && positive(los?.low) && positive(los?.central) && positive(los?.high) && los.low <= los.central && los.central <= los.high
    && Array.isArray(los.sources) && los.sources.length > 0
    && positive(p.forecast_range_coverage) && p.forecast_range_coverage < 1
    && positive(p.city_share?.value) && p.city_share.value <= 1
    && positive(p.public_hospital_share?.value) && p.public_hospital_share.value <= 1
    && positive(p.synthetic_dengue_bed_share) && p.synthetic_dengue_bed_share <= 1
    && Array.isArray(p.hospitals) && p.hospitals.length > 0
    && ["directives", "priority_rankings", "supply_stock"].every((item) => p.prohibited_outputs?.includes(item));
}

export async function loadPreparednessPolicy(repositoryRoot: string): Promise<{ policy: PreparednessPolicy; officialBeds: Map<string, { beds: number | null; basis: string | null }> }> {
  const manifest = await loadPolicyManifest(repositoryRoot) as unknown as {
    engine?: { preparedness_policies?: Record<string, { file: string; policy_sha256: string; document_sha256: string }>; current_preparedness_policy?: string };
  };
  const version = manifest.engine?.current_preparedness_policy ?? "";
  const entry = manifest.engine?.preparedness_policies?.[version];
  if (!entry) throw invalid();
  const bytes = await readFile(assertContained(repositoryRoot, path.join(repositoryRoot, entry.file))).catch(() => { throw invalid(); });
  if (sha(bytes) !== entry.document_sha256) throw invalid();
  const policy = JSON.parse(bytes.toString("utf8")) as PreparednessPolicy;
  if (policy.policy_sha256 !== entry.policy_sha256 || policy.policy_version !== version || !wellFormedPreparednessPolicy(policy)) throw invalid();
  const referenceBytes = await readFile(assertContained(repositoryRoot, path.join(repositoryRoot, policy.capacity_reference.file))).catch(() => { throw invalid(); });
  if (sha(referenceBytes) !== policy.capacity_reference.document_sha256) throw invalid();
  const reference = JSON.parse(referenceBytes.toString("utf8")) as { hospitals: Array<{ hospitalId: string; selectedBedCapacity?: { quantity: number | null; basis: string } }> };
  const officialBeds = new Map(reference.hospitals.map((h) => [h.hospitalId, { beds: h.selectedBedCapacity?.quantity ?? null, basis: h.selectedBedCapacity?.basis ?? null }]));
  for (const hospital of policy.hospitals) {
    if (hospital.capacity_reference_id && !officialBeds.has(hospital.capacity_reference_id)) throw invalid();
  }
  return { policy, officialBeds };
}

const round = (value: number) => Math.round(value);

/** Pure computation, so it can be tested and re-derived from the fingerprinted inputs. */
export function computeScenario(input: {
  policy: PreparednessPolicy; officialBeds: Map<string, { beds: number | null; basis: string | null }>;
  forecast: { forecastId: string; forecastSha256: string; targetPeriod: string; pointForecast: number; intervals: Array<{ coverage: number; lower: number; upper: number }> };
}): PreparednessScenario {
  const { policy, officialBeds, forecast } = input;
  const interval = forecast.intervals.find((i) => Math.abs(i.coverage - policy.forecast_range_coverage) < 1e-9);
  if (!interval || !(forecast.pointForecast >= 0)) throw new RuntimePublicError("preparedness_forecast_incompatible", "validation", "The approved forecast has no range at the coverage the preparedness policy needs.", 409);
  const los = policy.length_of_stay_days;
  // Little's law: L = lambda * W, with lambda = weekly admissions / 7 (per day) and W = length of stay (days).
  const occupied = {
    low: (interval.lower / 7) * los.low,
    central: (forecast.pointForecast / 7) * los.central,
    high: (interval.upper / 7) * los.high,
  };
  const city = policy.city_share.value;
  const cityOccupied = { low: occupied.low * city, central: occupied.central * city, high: occupied.high * city };
  const share = policy.public_hospital_share.value;
  const publicOccupied = { low: cityOccupied.low * share, central: cityOccupied.central * share, high: cityOccupied.high * share };

  const inScope = policy.hospitals.filter((h) => h.within_scope);
  const rows = inScope.map((h) => {
    const official = h.capacity_reference_id ? officialBeds.get(h.capacity_reference_id) ?? null : null;
    const officialCount = official?.beds ?? null;
    let dengueBeds: number | null = null; let basis: BedBasis = "unknown";
    if (h.reported_dengue_beds) { dengueBeds = h.reported_dengue_beds.value; basis = "reported"; }
    else if (officialCount) { dengueBeds = Math.max(1, round(officialCount * policy.synthetic_dengue_bed_share)); basis = "synthetic"; }
    return { h, officialCount, officialBasis: official?.basis ?? null, dengueBeds, basis };
  });
  const reported = rows.filter((r) => r.basis === "reported").reduce((a, r) => a + (r.dengueBeds ?? 0), 0);
  const synthetic = rows.filter((r) => r.basis === "synthetic").reduce((a, r) => a + (r.dengueBeds ?? 0), 0);
  const total = reported + synthetic;
  const hospitals: HospitalScenario[] = rows.map((r) => {
    // Labelled assumption: public-hospital patients spread in proportion to dengue beds.
    const weight = total > 0 && r.dengueBeds ? r.dengueBeds / total : 0;
    const projected = r.dengueBeds ? { low: publicOccupied.low * weight, central: publicOccupied.central * weight, high: publicOccupied.high * weight } : null;
    const overCapacityIn = projected && r.dengueBeds ? (projected.central > r.dengueBeds ? "central" : projected.high > r.dengueBeds ? "high_only" : "none") : "none";
    return {
      key: r.h.key, name: r.h.name, officialBeds: r.officialCount, officialBedsBasis: r.officialBasis, designation: r.h.dengue_designation,
      dengueBeds: r.dengueBeds, dengueBedsBasis: r.basis, dengueBedsSource: r.h.reported_dengue_beds?.source ?? null,
      confidence: r.h.reported_dengue_beds?.confidence ?? null,
      projected: projected ? { low: round(projected.low), central: round(projected.central), high: round(projected.high) } : null,
      overCapacityIn,
    };
  });
  return {
    policy: { version: policy.policy_version, sha256: policy.policy_sha256 },
    forecast: { forecastId: forecast.forecastId, forecastSha256: forecast.forecastSha256, targetPeriod: forecast.targetPeriod,
      pointForecast: forecast.pointForecast, lower: interval.lower, upper: interval.upper, coverage: interval.coverage },
    lengthOfStay: los, cityShare: policy.city_share, publicShare: policy.public_hospital_share, syntheticDengueBedShare: policy.synthetic_dengue_bed_share,
    occupied: { low: round(occupied.low), central: round(occupied.central), high: round(occupied.high) },
    cityOccupied: { low: round(cityOccupied.low), central: round(cityOccupied.central), high: round(cityOccupied.high) },
    publicOccupied: { low: round(publicOccupied.low), central: round(publicOccupied.central), high: round(publicOccupied.high) },
    publicDengueBeds: { reported, synthetic, total, unknownHospitals: rows.filter((r) => r.basis === "unknown").length },
    hospitals, geographyLabel: policy.data_scope.geography_label,
  };
}
