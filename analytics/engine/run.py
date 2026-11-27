"""CLI: python -m engine.run --contract C --registry R --dengue D [--climate K] --out evidence.json

Run from the analytics/ directory (or with analytics/ on sys.path).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .assess import assess
from .candidates import load_registry
from .contract import load_contract, load_dataset


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--contract", required=True, type=Path)
    parser.add_argument("--registry", required=True, type=Path)
    parser.add_argument("--dengue", required=True, type=Path)
    parser.add_argument("--climate", type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(argv)
    contract = load_contract(args.contract)
    registry, candidates = load_registry(args.registry)
    sources = {"dengue": args.dengue, **({"climate": args.climate} if args.climate else {})}
    frame = load_dataset(contract, sources)
    evidence = assess(frame, contract, registry, candidates)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes((json.dumps(evidence, indent=1, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8"))
    print(json.dumps({"evidenceSha256": evidence["evidenceSha256"], "ranking": evidence["ranking"][:5],
                      "recommendation": evidence["recommendation"].get("statement")}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
