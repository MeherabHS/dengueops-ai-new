import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { findPython } from "./node_python_runner.mjs";

const runFile = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const python = findPython().command;

// Phase 2.5: the governed engine assessment is started by a Super User, executed by the worker,
// committed with hashes, and read back only after integrity verification. It never adopts a model.
test("engine assessment: guarded start, worker commit, verified read, tamper refusal", { timeout: 1_200_000 }, async () => {
  const base = await mkdtemp(path.join(tmpdir(), "engine-assessment-"));
  try {
    const built = await runFile(python, ["-c", String.raw`
import json,sys
from pathlib import Path
sys.path.insert(0,"analytics")
from tests.assessment_scope_fixtures import division_upload
from tests.test_runtime_assessment_commit import build_ready_assessment_runtime
cases,climate=division_upload(180)
runtime,workspace,pending,job=build_ready_assessment_runtime(Path(sys.argv[1]),assessment_policy_version="p2-v4",dengue_bytes=cases,climate_bytes=climate)
pending.unlink()
print(json.dumps(dict(runtime=str(runtime),workspaceId=job["workspaceId"],validationRecordSha256=job["validationRecordSha256"])))
`, base], { cwd: root, timeout: 120_000, windowsHide: true });
    const fixture = JSON.parse(built.stdout.trim().split(/\r?\n/).at(-1));
    const env = { ...process.env, DENGUEOPS_SESSION_SECRET: "engine-assessment-isolated-session-secret", DENGUEOPS_RUNTIME_ROOT: fixture.runtime, DENGUEOPS_PYTHON_EXECUTABLE: python, TEST_FIXTURE: JSON.stringify(fixture) };

    const started = await runFile(process.execPath, ["--conditions=react-server", "--import", "tsx", "-e", String.raw`
const routes=await import("./app/api/runtime/engine-assessments/route.ts");
const session=await import("./lib/auth/session.ts");
const {POST}=routes.default||routes;
const {createSessionToken,sessionCookieName}=session.default||session;
const f=JSON.parse(process.env.TEST_FIXTURE);
const token=await createSessionToken("engine-test-super-user");
const headers={host:"localhost:3000",origin:"http://localhost:3000","content-type":"application/json",cookie:sessionCookieName()+"="+token};
const call=async(body,h=headers)=>{const r=await POST(new Request("http://localhost:3000/api/runtime/engine-assessments",{method:"POST",headers:h,body:JSON.stringify(body)}));return {status:r.status,body:await r.json()};};
const good={workspaceId:f.workspaceId,validationRecordSha256:f.validationRecordSha256,contractId:"dhaka_division_dghs_weekly"};
const anonymous=await call(good,{host:"localhost:3000",origin:"http://localhost:3000","content-type":"application/json"});
const tampered=await call({...good,validationRecordSha256:"f".repeat(64)});
const unknownContract=await call({...good,contractId:"opendengue_bgd_national_monthly"});
const extra=await call({...good,adopt:true});
const first=await call(good);
const second=await call(good);
console.log(JSON.stringify({anonymous,tampered,unknownContract,extra,first,second}));
`], { cwd: root, timeout: 60_000, windowsHide: true, env });
    const start = JSON.parse(started.stdout.trim().split(/\r?\n/).at(-1));
    assert.ok([401, 403].includes(start.anonymous.status), JSON.stringify(start.anonymous));
    assert.equal(start.tampered.status, 409);
    assert.equal(start.tampered.body.error.code, "validation_record_mismatch");
    assert.equal(start.unknownContract.status, 400, "monthly contract is CLI-only, not enabled for runtime uploads");
    assert.equal(start.extra.status, 400);
    assert.equal(start.first.status, 202, JSON.stringify(start.first));
    assert.equal(start.second.body.engineAssessmentId, start.first.body.engineAssessmentId, "start is idempotent per workspace");
    assert.equal(start.second.body.recovered, true);

    await runFile(python, ["-c", String.raw`
import sys
from pathlib import Path
sys.path.insert(0,"analytics")
from runtime_worker import run_once
runtime=Path(sys.argv[1])
assert run_once(runtime,"engine-node-test")
failed=list((runtime/"jobs/failed").glob("*.json"))
assert not failed, failed[0].read_text() if failed else ""
assert len(list((runtime/"jobs/completed").glob("*.json")))==1
`, fixture.runtime], { cwd: root, timeout: 900_000, windowsHide: true, env });

    const read = await runFile(process.execPath, ["--conditions=react-server", "--import", "tsx", "-e", String.raw`
const detail=await import("./app/api/runtime/engine-assessments/[engineAssessmentId]/route.ts");
const list=await import("./app/api/runtime/engine-assessments/route.ts");
const session=await import("./lib/auth/session.ts");
const {appendFile}=await import("node:fs/promises");
const {createSessionToken,sessionCookieName}=session.default||session;
const token=await createSessionToken("engine-test-super-user");
const headers={host:"localhost:3000",cookie:sessionCookieName()+"="+token};
const id=process.env.ENGINE_ID,ctx={params:Promise.resolve({engineAssessmentId:id})};
const get=async()=>{const r=await (detail.default||detail).GET(new Request("http://localhost:3000/x",{headers}),ctx);return {status:r.status,body:await r.json()};};
const verified=await get();
const listed=await (list.default||list).GET(new Request("http://localhost:3000/x",{headers}));
const listBody=await listed.json();
await appendFile(process.env.DENGUEOPS_RUNTIME_ROOT+"/engine-assessments/"+id+"/artifacts/evidence.json"," ");
const afterTamper=await get();
const listAfter=await (await (list.default||list).GET(new Request("http://localhost:3000/x",{headers}))).json();
console.log(JSON.stringify({verified,listBody,afterTamper,listAfter}));
`], { cwd: root, timeout: 60_000, windowsHide: true, env: { ...env, ENGINE_ID: start.first.body.engineAssessmentId } });
    const result = JSON.parse(read.stdout.trim().split(/\r?\n/).at(-1));
    assert.equal(result.verified.status, 200, JSON.stringify(result.verified));
    const evidence = result.verified.body.evidence;
    assert.ok(evidence.ranking.length >= 2);
    assert.ok(evidence.significance.comparisons.length >= 1, "DM comparisons present");
    assert.equal(evidence.recommendation.adoption, "proposal_only_requires_human_decision");
    assert.ok(evidence.candidates.every((c) => !("predictions" in c)), "per-fold predictions are not exposed");
    const automl = result.verified.body.automl;
    assert.equal(automl.status, "complete", JSON.stringify(automl).slice(0, 300));
    assert.equal(automl.proposal.adoption, "proposal_only_requires_human_decision");
    assert.equal(automl.proposal.proposedVariant, automl.ranking[0]);
    assert.ok(automl.tuningEffect.length > 0 && automl.evidenceCard.interpretability.length > 0);
    assert.ok(automl.variants.every((v) => !("predictions" in v)));
    assert.equal(result.listBody.items.length, 1);
    assert.equal(result.afterTamper.status, 409);
    assert.equal(result.afterTamper.body.error.code, "engine_assessment_integrity_failed");
    assert.equal(result.listAfter.items.length, 0, "unverifiable evidence is excluded from listings");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
