"""CLI: python -m engine.run_automl --contract C --registry R --search S --dengue D [--climate K] --out F [--workers N]"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

from .automl import load_search_policy, run_automl
from .candidates import load_registry
from .contract import load_contract, load_dataset


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("contract", "registry", "search", "dengue", "out"):
        parser.add_argument(f"--{name}", required=True, type=Path)
    parser.add_argument("--climate", type=Path)
    parser.add_argument("--workers", type=int, default=1)
    args = parser.parse_args(argv)
    contract = load_contract(args.contract)
    registry, candidates = load_registry(args.registry)
    policy = load_search_policy(args.search, registry, candidates)
    frame = load_dataset(contract, {"dengue": args.dengue, **({"climate": args.climate} if args.climate else {})})
    started = time.time()
    evidence = run_automl(frame, contract, registry, candidates, policy, workers=args.workers)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes((json.dumps(evidence, indent=1, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8"))
    print(json.dumps({"evidenceSha256": evidence["evidenceSha256"], "seconds": round(time.time() - started, 1),
                      "ranking": evidence["ranking"][:6], "proposal": evidence["proposal"]["statement"]}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
