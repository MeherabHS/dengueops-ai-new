import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { findPython } from "./node_python_runner.mjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { require as tsxRequire } from "tsx/cjs/api";

const runFile = promisify(execFile);
const root = path.resolve(import.meta.dirname, "..");
const python = findPython().command;

test("p2-v4 committed real-data assessment displays without assignment and refuses all decisions", { timeout: 180_000 }, async () => {
  const base = await mkdtemp(path.join(tmpdir(), "assessment-real-scope-"));
  try {
    const built = await runFile(python, ["-c", String.raw`
import hashlib,json,sys
from pathlib import Path
sys.path.insert(0,"analytics")
from tests.assessment_scope_fixtures import division_upload
from tests.test_runtime_assessment_commit import build_ready_assessment_runtime
from runtime_worker import run_once
cases,climate=division_upload()
runtime,_,pending,job=build_ready_assessment_runtime(Path(sys.argv[1]),assessment_policy_version="p2-v4",dengue_bytes=cases,climate_bytes=climate)
assert run_once(runtime,"p2-v4-node-test")
assert (runtime/"jobs/completed"/pending.name).exists(),(runtime/"jobs/failed"/pending.name).read_text()
summary=runtime/"assessments"/job["assessmentId"]/"artifacts/assessment_summary.json"
print(json.dumps(dict(runtime=str(runtime),assessmentId=job["assessmentId"],summarySha=hashlib.sha256(summary.read_bytes()).hexdigest())))
`, base], { cwd: root, timeout: 140_000, windowsHide: true });
    const fixture = JSON.parse(built.stdout.trim().split(/\r?\n/).at(-1));
    const probed = await runFile(process.execPath, ["--conditions=react-server", "--import", "tsx", "-e", String.raw`
const detail=await import("./app/api/runtime/assessments/[assessmentId]/route.ts");
const decisions=await import("./app/api/runtime/assessments/[assessmentId]/decisions/route.ts");
const validation=await import("./app/api/runtime/validate/route.ts");
const session=await import("./lib/auth/session.ts");
const {readFile}=await import("node:fs/promises");
const {GET}=detail.default||detail,{POST}=decisions.default||decisions;
const f=JSON.parse(process.env.TEST_FIXTURE),ctx={params:Promise.resolve({assessmentId:f.assessmentId})};
const {createSessionToken,sessionCookieName}=session.default||session;
const form=new FormData();
for(const [field,name] of [["dengueFile","dengue_cases.csv"],["climateFile","climate_data.csv"]]){
 const data=await readFile(f.runtime+"/assessments/"+f.assessmentId+"/inputs/canonical/"+name);
 form.set(field,new File([data],name,{type:"text/csv"}));
}
form.set("deploymentId","dhaka_south");form.set("workflowMode","assess_dataset");
const token=await createSessionToken("assessment-scope-super-user");
const validated=await (validation.default||validation).POST(new Request("http://localhost:3000/api/runtime/validate",{method:"POST",headers:{host:"localhost:3000",origin:"http://localhost:3000",cookie:sessionCookieName()+"="+token},body:form}));
const validationResult={status:validated.status,body:await validated.json()};
const result=await GET(new Request("http://localhost/assessment"),ctx);
const outputs=[];
for(const decision of ["approve_technical_winner","approve_eligible_non_winner","keep_current_model","defer","reject_assessment"]){
 const body={decision,reason:"Review retrospective assessment scope only.",expectedAssessmentSummarySha256:f.summarySha};
 if(decision.startsWith("approve_"))body.uncertaintyLimitationsAcknowledged=true;
 if(decision==="approve_eligible_non_winner"){body.selectedModelId="random_forest";body.technicalWinnerNotSelectedAcknowledged=true;}
 const response=await POST(new Request("http://localhost/decisions",{method:"POST",headers:{"content-type":"application/json","x-dengueops-internal-decision-secret":process.env.DENGUEOPS_INTERNAL_DECISION_SECRET},body:JSON.stringify(body)}),ctx);
 outputs.push({status:response.status,body:await response.json()});
}
console.log(JSON.stringify({status:result.status,body:await result.json(),decisions:outputs,validation:validationResult}));
`], { cwd: root, timeout: 30_000, windowsHide: true, env: { ...process.env,
      DENGUEOPS_RUNTIME_ROOT: fixture.runtime, DENGUEOPS_PYTHON_EXECUTABLE: python,
      DENGUEOPS_INTERNAL_DECISION_ENABLED: "true", DENGUEOPS_INTERNAL_DECISION_SECRET: "assessment-only-route-test-secret",
      DENGUEOPS_INTERNAL_OPERATOR_ID: "assessment-scope-test", TEST_FIXTURE: JSON.stringify(fixture),
      DENGUEOPS_SESSION_SECRET: "assessment-real-scope-isolated-session-secret",
    } });
    const result = JSON.parse(probed.stdout.trim().split(/\r?\n/).at(-1));
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.validation.status, 200, JSON.stringify(result.validation.body));
    assert.equal(result.validation.body.eligibility.assessDataset.eligible, true);
    assert.equal(result.validation.body.eligibility.assessDataset.policyVersion, "p2-v4");
    assert.equal(result.validation.body.activeModelAuthority, undefined);
    assert.equal(result.body.workflow.assessmentPolicy.policyVersion, "p2-v4");
    assert.equal(result.body.workflow.currentApprovedModelId, null);
    assert.equal(result.body.workflow.technicalWinnerDeployable, false);
    assert.equal(result.body.workflow.decision, null);
    assert.equal(result.body.workflow.decisionCompatibilityStatus, "phase2_decision_policy_not_yet_available");
    assert.ok(result.body.workflow.candidates.every(c => !c.currentApprovedModel && !c.deployableForOneRun));
    for (const response of result.decisions) {
      assert.equal(response.status, 409, JSON.stringify(response.body));
      assert.equal(response.body.error.code, "assessment_only_decisions_disabled");
      assert.match(response.body.error.message, /real retrospective DGHS.*not enabled/);
    }
    assert.deepEqual(await readdir(path.join(fixture.runtime, "decisions")).catch(() => []), []);
    assert.deepEqual(await readdir(path.join(fixture.runtime, "runs")), []);
    assert.match(result.body.limitations.join(" "), /Real retrospective DGHS/);
    const summaryModule = tsxRequire("../components/forecast/ModelSuitabilitySummary.tsx", import.meta.url);
    const approvalModule = tsxRequire("../components/forecast/ApprovalPanel.tsx", import.meta.url);
    const summaryHtml = renderToStaticMarkup(React.createElement(summaryModule.default ?? summaryModule, { assessment: result.body }));
    const approvalHtml = renderToStaticMarkup(React.createElement(approvalModule.default ?? approvalModule, { assessment: result.body, decision: null, busy: false }));
    assert.match(summaryHtml, /Real retrospective DGHS data/);
    assert.doesNotMatch(summaryHtml, /Decision pending|synthetic-benchmark-compatible|Synthetic Capability/);
    assert.match(approvalHtml, /Assessment only/);
    assert.doesNotMatch(approvalHtml, /<button/);
    for (const name of ["components/forecast/ModelSuitabilitySummary.tsx", "components/forecast/DatasetValidationSummary.tsx", "components/forecast/ApprovalPanel.tsx", "components/validation/RuntimeAssessmentWorkflow.tsx"]) {
      assert.match(await readFile(path.join(root, name), "utf8"), /Real retrospective DGHS data/);
    }
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
