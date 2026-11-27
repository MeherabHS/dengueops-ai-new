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

// The engine upload check is contract-driven: a Super User uploads files, the governed dataset contract
// decides the columns, calendar and history needed, and the record is bound to that contract version.
test("engine upload check: guarded, contract-bound, plain-language rejections", { timeout: 600_000 }, async () => {
  const base = await mkdtemp(path.join(tmpdir(), "engine-validate-"));
  try {
    const result = await runFile(process.execPath, ["--conditions=react-server", "--import", "tsx", "-e", String.raw`
const route=await import("./app/api/runtime/engine-validate/route.ts");
const session=await import("./lib/auth/session.ts");
const {POST}=route.default||route;
const {createSessionToken,sessionCookieName}=session.default||session;
const token=await createSessionToken("engine-validate-super-user");
const auth={host:"localhost:3000",origin:"http://localhost:3000",cookie:sessionCookieName()+"="+token};
const rows=(n,dropCases=false)=>{const out=[];const start=Date.UTC(2020,0,6);for(let i=0;i<n;i++){const d=new Date(start+i*7*864e5);const iso=d.toISOString().slice(0,10);
  const t=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate()));const day=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-day+3);
  const y=t.getUTCFullYear();const w=1+Math.round(((t-Date.UTC(y,0,4))/864e5-3+((new Date(Date.UTC(y,0,4)).getUTCDay()+6)%7))/7);
  out.push({y,w,iso,c:Math.round(150+100*Math.sin(i/8.3))});}return out;};
const csv=(n,kind,dropCases)=>{const r=rows(n);if(kind==="dengue"){return "epi_year,epi_week,date_start,geography_id"+(dropCases?"":",cases")+"\n"+r.map(x=>x.y+","+x.w+","+x.iso+",BGD-DHAKA-DIVISION"+(dropCases?"":","+x.c)).join("\n")+"\n";}
  return "epi_year,epi_week,date_start,geography_id,rainfall_mm,avg_temp_c,humidity_pct\n"+r.map((x,i)=>x.y+","+x.w+","+x.iso+",BGD-DHAKA-DIVISION,"+(20+i%30)+","+(27+i%3)+","+(70+i%10)).join("\n")+"\n";};
const send=async(fields,headers=auth)=>{const f=new FormData();for(const [k,v] of Object.entries(fields)){f.append(k,typeof v==="string"&&!k.endsWith("File")?v:new File([v],k+".csv",{type:"text/csv"}));}
  const r=await POST(new Request("http://localhost:3000/api/runtime/engine-validate",{method:"POST",headers,body:f}));return {status:r.status,body:await r.json()};};
const good=await send({contractId:"dhaka_division_dghs_weekly",dengueFile:csv(170,"dengue"),climateFile:csv(170,"climate")});
const missing=await send({contractId:"dhaka_division_dghs_weekly",dengueFile:csv(170,"dengue",true),climateFile:csv(170,"climate")});
const extra=await send({contractId:"dhaka_division_dghs_weekly",dengueFile:csv(170,"dengue"),climateFile:csv(170,"climate"),deploymentId:"x"});
const anonymous=await send({contractId:"dhaka_division_dghs_weekly",dengueFile:csv(170,"dengue"),climateFile:csv(170,"climate")},{host:"localhost:3000",origin:"http://localhost:3000"});
const unknown=await send({contractId:"not_a_contract",dengueFile:csv(170,"dengue"),climateFile:csv(170,"climate")});
console.log(JSON.stringify({good,missing,extra,anonymous,unknown}));
`], { cwd: root, timeout: 300_000, windowsHide: true, env: { ...process.env, DENGUEOPS_SESSION_SECRET: "engine-validate-isolated-session-secret-01", DENGUEOPS_RUNTIME_ROOT: path.join(base, "runtime"), DENGUEOPS_PYTHON_EXECUTABLE: python } });
    const out = JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
    assert.equal(out.good.status, 200, JSON.stringify(out.good));
    assert.equal(out.good.body.status, "ready");
    assert.equal(out.good.body.workflowMode, "engine_assessment");
    assert.equal(out.good.body.contract.id, "dhaka_division_dghs_weekly");
    assert.match(out.good.body.validationRecordSha256, /^[0-9a-f]{64}$/);
    assert.ok(out.good.body.counts.testPeriods >= out.good.body.eligibility.engineAssessment.minimumTestPeriods);
    assert.equal(out.missing.status, 422);
    assert.ok(out.missing.body.issues.some((i) => i.code === "dengue_missing_columns" && i.message.includes("cases")));
    assert.equal(out.extra.status, 400);
    assert.equal(out.extra.body.error.code, "unexpected_multipart_field");
    assert.ok(out.anonymous.status === 401 || out.anonymous.status === 403, JSON.stringify(out.anonymous));
    assert.ok(out.unknown.status >= 400 && out.unknown.status < 600 && out.unknown.body.ok === false);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
