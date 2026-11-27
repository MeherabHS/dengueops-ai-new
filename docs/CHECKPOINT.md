# Checkpoint: how to resume work in a new session

Read this first in any new session. Then read [PROGRESS.md](PROGRESS.md) for where the work stands.

## 1. Read in this order

| # | File | Why |
|---|------|-----|
| 1 | `AGENTS.md` | Next.js 16 differs from training data; read `node_modules/next/dist/docs/` before writing Next code. |
| 2 | `docs/PROGRESS.md` | Current phase, last commit, uncommitted work, next step. |
| 3 | `docs/MASTER_PLAN_V2.md` | Owner-approved plan: guardrails, phases 1 → S → U → 2 → 2.5 → 3 → 4 → 5, drift register W1–W15. |
| 4 | `docs/RELATED_WORK.md` | Novelty scan and sources (needed for the engine and the paper). |
| 5 | `docs/DECISION_P2_V4_SCOPE.md` | Owner authorization for real-data model-selection decisions (p2-v4). |
| 6 | `docs/VECTOR_CLASSIFICATION_AND_HEATMAP_PLAN.md` | Vector AI extension and public dataset list (blocked until labelled images exist). |
| 7 | `config/policy_manifest.json` | Single source of governed policy identities (Phase 2). |
| 8 | `config/scientific_basis_registry.json` | Which formulas and methods may support scientific claims (Phase S). |

Claude Code memory (`~/.claude/projects/G--dengueops-ai-main/memory/`) also holds: the guardrails, the scientific-grounding rule, the paper workflow (after Phase 5 only), and the planned UI redesign.

## 2. Non-negotiable rules

1. **Nothing is adopted automatically.** AutoML proposes; a person approves.
2. **Every tuning attempt, classification and decision is saved once and fingerprinted** (content hash, fail-closed verification).
3. **The synthetic workflow stays byte-identical.** Real-data features get *new* policy versions, never edits to existing ones (`tests/governance/frozen_governed_documents.json` enforces this).
4. **No feature uses data it doesn't have.** The vector classifier waits for real labelled images.
5. **Scientific grounding.** Only established or validated methods, with sources. Nothing invented. Unvalidated items are labelled and kept out of claims.
6. **Git.** Commit only when the gate is green. Never push. End commit messages with the `Co-Authored-By` line.
7. **Security.** Don't read `.env.local` or other secrets. Don't bypass NetGuard or any sandbox; NetGuard changes are the owner's call.
8. **Autonomy.** The owner authorized autonomous work through Phase 4. Don't ping them before Phase 4 except for real blockers. After Phase 4, deliver screenshots of every working section plus a final report, published as an artifact.

## 3. Environment

- Windows 11, 6 cores / 12 threads, 24 GB RAM. Repo `G:\dengueops-ai-main`, branch `recovery/b5-governance-hardening`.
- Python: `.venv\Scripts\python.exe` (CPython 3.12.15, pinned in `requirements-lock.txt`). The reference interpreter is the uv CPython 3.12 build.
- Line endings: `.gitattributes` uses `eol=lf`; the machine has `core.autocrlf=true`. Write files from Python with `write_bytes(... "\n")`, never `write_text` (which writes CRLF on Windows). About 30 files show as modified only because of CRLF; they are not real changes, so leave them out of commits (`git diff --ignore-cr-at-eol --name-only` lists real changes).
- **NetGuard** (owner's firewall, `C:\ProgramData\NetGuard\netguard.cmd`): its Gatekeeper blocks node and python child processes as false positives (`process.env`, `f.set(`). The owner ran `gate off` and `trust G:\dengueops-ai-main` for testing. If Node tests time out at 30–60 s, check `netguard.cmd gatelog` and ask the owner. Don't change it yourself.
  Owner routine (2026-11-27): the owner turns the gate **off** at the start of a working session
  (`cmd //c "C:\ProgramData\NetGuard\netguard.cmd gate off"`) and back **on** at the end. Remind the owner to run
  `... gate on` before ending each session.

## 4. Verification gate (run serially, never overlap the Python and Node suites)

```bash
export DENGUEOPS_PYTHON_EXECUTABLE='G:\dengueops-ai-main\.venv\Scripts\python.exe' PYTHON="$DENGUEOPS_PYTHON_EXECUTABLE"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
.venv/Scripts/python.exe -B -m pytest tests -q -n 6 --dist=loadfile -p no:cacheprovider     # ~19 min
node --conditions=react-server --import=tsx --test --test-concurrency=1 \
  tests/product_v2_cross_version_routing.test.mjs tests/runtime_active_model_resolver.test.mjs \
  tests/runtime_degradation_cross_version.test.mjs tests/request_body_security.test.mjs tests/preparedness_scenario.test.mjs
node --import=tsx --test --test-concurrency=1 $(ls tests/*.test.mjs | grep -v -e product_v2_cross_version_routing -e runtime_active_model_resolver -e runtime_degradation_cross_version -e request_body_security -e preparedness_scenario)
npm run typecheck && npx eslint . && npm run build
```

Last green full gate (at commit `264d76a`): pytest 647 passed; Node 19 + 212 passed; typecheck clean; lint 0 errors (25 warnings); build green (11 pre-existing Turbopack file-tracing warnings).

## 5. Adding a new governed policy version (after Phase 2)

1. Create a **new** policy file. Never edit a frozen one.
2. Add its entry to `config/policy_manifest.json`: file, canonical SHA-256 (sorted-key JSON without the sha field), LF-normalized document SHA-256, bindings and traits.
3. Update the manifest pin in **both** `analytics/policy_manifest.py` (`MANIFEST_SHA256`) and `lib/runtime/policy-manifest.ts` (`POLICY_MANIFEST_SHA256`). `tests/test_policy_manifest.py` checks they agree.
4. Add the new file to `tests/governance/frozen_governed_documents.json` once it is final.
5. Add a schema branch additively (append to `$defs`/`oneOf`; don't reformat existing branches).

## 6. Screenshots

Start a built server with `npx next start -p 3100`, then capture with headless Edge:
`msedge.exe --headless=new --disable-gpu --hide-scrollbars --window-size=1440,2600 --virtual-time-budget=8000 --screenshot=<file> <url>`.
Public pages: `/`, `/benchmark`, `/dashboard`, `/preparedness`, `/methodology`, `/about`. `/forecast`, `/validation` and `/vector-surveillance` need a Super User login. Credentials are in `.env.local`, which Claude must not read, so ask the owner to sign in or to provide a test session. Charts may need a longer wait for their animation to finish. Save screenshots under `tmp/screenshots/` (git-ignored).
