"""Equivalence check: dc-v1 + e1 (+ a1) and dc-v2 + e2 (+ a2) must produce identical data and results.

Usage (from the repository root): python analytics/engine/equivalence.py <dhaka_dengue_csv> <dhaka_climate_csv> [--automl]
Only identity fields (versions, hashes, schema versions) and the declared-only extra fields may differ."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from engine.assess import assess  # noqa: E402
from engine.automl import load_search_policy, run_automl  # noqa: E402
from engine.candidates import load_registry  # noqa: E402
from engine.contract import dataset_sha256, load_contract, load_dataset  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
E = ROOT / "config" / "engine"
IDENTITY = {"evidenceSha256", "evidenceSchemaVersion", "contract", "registry", "searchPolicy", "environment"}
DECLARED_ONLY = {"adjustedPValue", "coverageByLevel", "rankingMetrics", "test", "loss", "multiplicity"}


def strip(value, top=True):
    if isinstance(value, dict):
        return {k: strip(v, False) for k, v in value.items()
                if not (top and k in IDENTITY) and k not in DECLARED_ONLY}
    if isinstance(value, list):
        return [strip(v, False) for v in value]
    return value


def compare(name, a, b):
    sa, sb = strip(a), strip(b)
    if sa == sb:
        print(f"  {name}: identical")
        return True
    for key in sorted(set(sa) | set(sb)):
        if sa.get(key) != sb.get(key):
            print(f"  {name}: DIFFERS at {key}")
    return False


def run(label, sources, v1_contract, v2_contract, automl):
    print(label)
    c1, c2 = load_contract(E / v1_contract), load_contract(E / v2_contract)
    f1, f2 = load_dataset(c1, sources), load_dataset(c2, sources)
    same_frame = f1.equals(f2) and dataset_sha256(f1) == dataset_sha256(f2)
    print(f"  data: {'identical' if same_frame else 'DIFFERENT'} ({len(f1)} periods)")
    r1, k1 = load_registry(E / "candidate_registry_e1.json")
    r2, k2 = load_registry(E / "candidate_registry_e2.json")
    ok = same_frame and compare("assessment", assess(f1, c1, r1, k1), assess(f2, c2, r2, k2))
    if automl:
        p1 = load_search_policy(E / "search_policy_a1.json", r1, k1)
        p2 = load_search_policy(E / "search_policy_a2.json", r2, k2)
        ok = compare("automl", run_automl(f1, c1, r1, k1, p1, workers=6), run_automl(f2, c2, r2, k2, p2, workers=6)) and ok
    return ok


if __name__ == "__main__":
    automl = "--automl" in sys.argv
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    ok = run("OpenDengue Bangladesh monthly", {"dengue": ROOT / "data" / "opendengue_bangladesh_raw.csv"},
             "contract_opendengue_bgd_national_monthly.json", "contract_opendengue_bgd_national_monthly_dc-v2.json", automl)
    if len(args) == 2:
        ok = run("Dhaka Division weekly (real DGHS)", {"dengue": Path(args[0]), "climate": Path(args[1])},
                 "contract_dhaka_division_dghs_weekly.json", "contract_dhaka_division_dghs_weekly_dc-v2.json", automl) and ok
    print("EQUIVALENT" if ok else "NOT EQUIVALENT")
    sys.exit(0 if ok else 1)
