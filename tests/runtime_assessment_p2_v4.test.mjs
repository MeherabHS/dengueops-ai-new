import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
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

// Decision policy p2-v4 (docs/DECISION_P2_V4_SCOPE.md): a real-data assessment may receive a
// model-selection decision, but no forecast authorization, approved forecast or lifecycle promotion.
test("p2-v4 real-data assessment records a model-selection decision and never authorizes a forecast", { timeout: 240_000 }, async () => {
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
const forecast=await import("./app/api/runtime/decisions/[decisionId]/forecast/route.ts");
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
const before=await GET(new Request("http://localhost/assessment"),ctx);
const beforeBody=await before.json();
const post=async(decision,extra={})=>{
 const body={decision,reason:"Selecting a model on real retrospective DGHS evidence for the record.",expectedAssessmentSummarySha256:f.summarySha,...extra};
 const response=await POST(new Request("http://localhost/decisions",{method:"POST",headers:{"content-type":"application/json","x-dengueops-internal-decision-secret":process.env.DENGUEOPS_INTERNAL_DECISION_SECRET},body:JSON.stringify(body)}),ctx);
 return {status:response.status,body:await response.json()};
};
const refused=[];
for(const decision of ["keep_current_model","defer","reject_assessment"]) refused.push(await post(decision));
const approved=await post("approve_technical_winner",{uncertaintyLimitationsAcknowledged:true});
let forecastAttempt=null;
if(approved.body.ok){
 const response=await (forecast.default||forecast).POST(new Request("http://localhost/forecast",{method:"POST",headers:{"content-type":"application/json","x-dengueops-internal-decision-secret":process.env.DENGUEOPS_INTERNAL_DECISION_SECRET},body:JSON.stringify({expectedDecisionCommitSha256:approved.body.decisionCommitSha256})}),{params:Promise.resolve({decisionId:approved.body.decisionId})});
 forecastAttempt={status:response.status,body:await response.json()};
}
const after=await GET(new Request("http://localhost/assessment"),ctx);
console.log(JSON.stringify({before:{status:before.status,body:beforeBody},after:{status:after.status,body:await after.json()},refused,approved,forecastAttempt,validation:validationResult}));
`], { cwd: root, timeout: 60_000, windowsHide: true, env: { ...process.env,
      DENGUEOPS_RUNTIME_ROOT: fixture.runtime, DENGUEOPS_PYTHON_EXECUTABLE: python,
      DENGUEOPS_INTERNAL_DECISION_ENABLED: "true", DENGUEOPS_INTERNAL_DECISION_SECRET: "assessment-only-route-test-secret",
      DENGUEOPS_INTERNAL_OPERATOR_ID: "assessment-scope-test", TEST_FIXTURE: JSON.stringify(fixture),
      DENGUEOPS_SESSION_SECRET: "assessment-real-scope-isolated-session-secret",
    } });
    const result = JSON.parse(probed.stdout.trim().split(/\r?\n/).at(-1));

    // Validation and assessment display are unchanged.
    assert.equal(result.validation.status, 200, JSON.stringify(result.validation.body));
    assert.equal(result.validation.body.eligibility.assessDataset.eligible, true);
    assert.equal(result.validation.body.eligibility.assessDataset.policyVersion, "p2-v4");
    assert.equal(result.validation.body.activeModelAuthority, undefined);
    assert.equal(result.before.status, 200, JSON.stringify(result.before.body));
    const workflow = result.before.body.workflow;
    assert.equal(workflow.assessmentPolicy.policyVersion, "p2-v4");
    assert.equal(workflow.currentApprovedModelId, null);
    assert.equal(workflow.decision, null);
    assert.equal(workflow.decisionCompatibilityStatus, "phase2_model_selection_record_available");
    assert.equal(workflow.decisionScope, "model_selection_record");
    assert.equal(workflow.technicalWinnerDeployable, false);
    assert.ok(workflow.candidates.every(c => !c.currentApprovedModel && !c.deployableForOneRun));
    assert.ok(workflow.candidates.some(c => c.selectableForDecision && c.technicalWinner));
    assert.ok(workflow.candidates.filter(c => c.candidateClass !== "learned_model").every(c => !c.selectableForDecision));
    assert.match(result.before.body.limitations.join(" "), /Real retrospective DGHS/);

    // Choices outside the policy's allowedDecisions are refused before anything is written.
    for (const response of result.refused) {
      assert.equal(response.status, 409, JSON.stringify(response.body));
      assert.equal(response.body.error.code, "decision_not_allowed_by_policy");
    }

    // The technical-winner selection is recorded as a selection record with no authorization.
    assert.equal(result.approved.status, 201, JSON.stringify(result.approved.body));
    assert.equal(result.approved.body.decisionScope, "model_selection_record");
    assert.equal(result.approved.body.forecastAuthorized, false);
    assert.equal(result.approved.body.authorizationId, null);
    assert.equal(result.approved.body.authorizationStatus, "not_authorized");
    assert.equal(result.approved.body.selectedModelId, workflow.technicalWinnerModelId);
    assert.match(result.approved.body.limitations.join(" "), /authorizes no forecast/);

    // An approved forecast cannot be started from it.
    assert.equal(result.forecastAttempt.status, 409, JSON.stringify(result.forecastAttempt.body));
    assert.equal(result.forecastAttempt.body.error.code, "forecast_authorization_unavailable");

    // The re-read workflow shows the verified decision, still not authorized.
    assert.equal(result.after.status, 200, JSON.stringify(result.after.body));
    assert.equal(result.after.body.workflow.decision.decisionId, result.approved.body.decisionId);
    assert.equal(result.after.body.workflow.decision.forecastAuthorized, false);
    assert.equal(result.after.body.workflow.decision.forecastStatus, "not_authorized");

    // Storage: exactly one decision, no authorization, no run.
    const decisionIds = await readdir(path.join(fixture.runtime, "decisions"));
    assert.deepEqual(decisionIds, [result.approved.body.decisionId]);
    assert.deepEqual(await readdir(path.join(fixture.runtime, "authorizations")).catch(() => []), []);
    assert.deepEqual(await readdir(path.join(fixture.runtime, "runs")), []);

    // Python independently validates the record against the schema and refuses to forecast or promote from it.
    const checked = await runFile(python, ["-c", String.raw`
import json,sys
from pathlib import Path
sys.path.insert(0,"analytics")
from jsonschema import Draft202012Validator
import runtime_approved_forecast
root=Path(sys.argv[1])/"decisions"/sys.argv[2]
decision=json.loads((root/"decision.json").read_text(encoding="utf-8"))
commit=json.loads((root/"commit.json").read_text(encoding="utf-8"))
schema=lambda n: Draft202012Validator(json.loads(Path("config",n).read_text(encoding="utf-8")))
errors=[e.message for e in schema("runtime_decision.schema.json").iter_errors(decision)]+[e.message for e in schema("runtime_decision_commit.schema.json").iter_errors(commit)]
try:
    runtime_approved_forecast._load_decision_policy(decision); forecast_refused=False
except ValueError:
    forecast_refused=True
print(json.dumps(dict(errors=errors,forecastRefused=forecast_refused,scope=decision["decisionScope"],authorized=decision["forecastAuthorized"],authorizationId=decision["authorizationId"])))
`, fixture.runtime, result.approved.body.decisionId], { cwd: root, timeout: 60_000, windowsHide: true });
    const pythonView = JSON.parse(checked.stdout.trim().split(/\r?\n/).at(-1));
    assert.deepEqual(pythonView.errors, []);
    assert.equal(pythonView.forecastRefused, true);
    assert.equal(pythonView.scope, "model_selection_record");
    assert.equal(pythonView.authorized, false);
    assert.equal(pythonView.authorizationId, null);

    // Rendered UI: real-data labels, approval controls present, no forecast language.
    const summaryModule = tsxRequire("../components/forecast/ModelSuitabilitySummary.tsx", import.meta.url);
    const approvalModule = tsxRequire("../components/forecast/ApprovalPanel.tsx", import.meta.url);
    const render = (module, props) => renderToStaticMarkup(React.createElement(module.default ?? module, props));
    const summaryHtml = render(summaryModule, { assessment: result.before.body });
    const approvalHtml = render(approvalModule, { assessment: result.before.body, decision: null, busy: false });
    const recordedHtml = render(approvalModule, { assessment: result.after.body, decision: null, workflowDecision: result.after.body.workflow.decision, busy: false });
    assert.match(summaryHtml, /Real retrospective DGHS data/);
    assert.match(summaryHtml, /Selection record only/);
    assert.doesNotMatch(summaryHtml, /Decision pending|synthetic-benchmark-compatible|Synthetic Capability|qualification-run authorization/);
    assert.match(approvalHtml, /Approve technical winner/);
    assert.match(approvalHtml, /authorizes no forecast/);
    assert.doesNotMatch(approvalHtml, /qualification run\./);
    assert.match(recordedHtml, /Model-selection record only\. No forecast was authorized\./);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
