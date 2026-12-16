import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,realpathSync,symlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {graph,node,healthyState} from "./adoption-fixture.mjs";
import {deriveMemoryRoute} from "../scripts/memory-route.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const transfer=["ENT-QUOTE","ENT-DATA","ENT-DOWNSTREAM"];
const rule=node("MEM-LEGACY","DECISION","ENT-DATA","Retain the base price",{"Applies / exceptions":"No tier supplied","Source / checked":"sales.md#3"});
const pointer=node("MEM-PTR","POINTER","ENT-QUOTE","Obtain role check",{
  "Protected pointer (POINTER only)":"owner | vault:fake-reader | staging read | check role | receipt:demo | recheck on return"});
const fixed=graph([rule,pointer]).replace("invoice projection","invoice projection / paymentMode");
const broken=graph().replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL");
const source="sales.md";
const facts=[
  ["forward","supplier offer","new tier"],
  ["reverse","How is payment_mode calculated?","reads saved offer"],
  ["condition","quotation","no tier supplied"],
  ["neighbour","inventory","stock remains"],
  ["access","quotation","read role"]
].map(([kind,request,expect],i)=>({source,line:i+1,kind,request,expect}));
Object.assign(facts[2],{given:"legacy",expected:"950",control:"new",absent:"1075"});
const results=[{observed:"950",preserved:"1075",evidence:"example@3"}];
const access=["ENT-QUOTE"];
const checks=[{transfers:[transfer],access},{required:transfer},{required:["MEM-LEGACY"],access},
  {required:["ENT-OTHER"],exclude:transfer},{access}];
const start={work:"WORK-1",state:"state.md",graph:"memory.md",sources:[source]};
function fixture(t){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),"vdhi-checkpoint-")));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const put=(name,text)=>writeFileSync(join(dir,name),text);
  const get=name=>readFileSync(join(dir,name),"utf8");
  function run(args,input,code=0,kit=dir){
    const p=spawnSync(process.execPath,[join(kit,"scripts/vydykhai.mjs"),...args],{cwd:dir,
      input:input && JSON.stringify(input),encoding:"utf8",timeout:20000});
    assert.equal(p.status,code,p.stderr||p.stdout.slice(-600));
    return code===1?p.stderr:p.stdout;
  }
  run(["install",dir],null,0,root);
  put(source,"export new tier\nread saved offer\nif missing use base\nstock stays separate\nrole viewer");
  put(start.state,healthyState);
  const step=(input,code=0)=>{
    const text=run(input?["adoption-step","--stdin"]:["adoption-step"],input,code);
    return code===1?text:JSON.parse(text);
  };
  return {dir,step,put,get,run};
}

test("unhinted reverse wording brings the actual input condition, without starting producer or sibling",()=>{
  const r=deriveMemoryRoute(fixed,"Explain the payment mode calculation",{impact:true});
  assert.deepEqual(r.roots,["ENT-DOWNSTREAM"]);
  assert.ok(r.items.some(n=>n.scope==="No tier supplied"));
  assert.ok(transfer.every(id=>r.anchors.some(a=>a.id===id)));
  assert.ok(!r.impact.required.includes("ENT-QUOTE"));
  assert.ok(!r.impact.required.includes("ENT-OTHER"));
  assert.ok(!r.items.some(n=>n.id==="MEM-RATE"));
  const ambiguous=fixed.replace("MODULE | inventory","MODULE | inventory / paymentMode");
  assert.equal(deriveMemoryRoute(ambiguous,"payment_mode",{impact:true}).reason,"NO_ANCHOR_MATCH");
});

test("cold owner freezes primary observations before lookup, restarts in place and checks a private repair",t=>{
  const {step,get,put,run}=fixture(t);
  assert.equal(step().action,"SELECT_SOURCES");
  const first=JSON.parse(run(["adoption-step","--begin",start.state,start.work,start.graph,source]));
  assert.equal(first.action,"COLLECT_FACTS");
  assert.deepEqual(first.refs[0].condition,[3]);
  assert.ok(!JSON.stringify(first).includes("viewer"));
  assert.match(step({cursor:first.cursor,facts:facts.slice(1)},1),/Cite/);
  // Interrupt after the durable observation. No graph even exists yet.
  assert.match(step({cursor:first.cursor,facts},1),/ENOENT/);
  put(start.graph,broken);
  const map=step();
  assert.equal(map.action,"MAP_FACTS");
  assert.deepEqual(map.facts,facts);
  assert.match(step({cursor:first.cursor,facts},1),/Stale cursor/);
  const repair=step({cursor:map.cursor,graphSha256:map.graphSha256,checks});
  assert.equal(repair.action,"REPAIR_SHADOW");
  assert.ok(repair.originalGaps.includes(0));
  assert.ok(repair.findings.some(f=>f.absentCondition));
  assert.ok(repair.findings.some(f=>f.accessReview.some(a=>a.state==="MISSING_POINTER")));
  assert.match(get(repair.draft),/ENT-DOWNSTREAM [|] consumes [|] ENT-DATA .*sales.md#L1/);
  assert.equal(get(start.graph),broken);
  put(repair.draft,fixed);
  run(["update",".","--from",root],null,0,root);
  assert.equal(JSON.parse(run(["adoption-plan","--json"])).transition.action,"RESUME_PREPARATION");
  const resumed=step();
  assert.equal(resumed.cursor,repair.cursor);
  assert.equal(resumed.changed,true);
  assert.deepEqual(resumed.findings,[]);
  assert.equal(get(repair.draft),fixed);
  const result=step({cursor:repair.cursor,review:true,results});
  assert.equal(result.action,"INDEPENDENT_REVIEW",JSON.stringify(result));
  assert.deepEqual(result.verifyAccess,access);
  assert.deepEqual(step(),result);
  assert.equal(result.executionAuthorized,false);
  assert.ok(!JSON.stringify(result).includes("fake-reader"));
  assert.equal(get(start.graph),broken);
  assert.equal(get(start.state),healthyState);
  put(start.state,healthyState.replace("WORKING","WAITING"));
  assert.equal(step(null,2).action,"RECONCILE_OWNER");
  put(start.state,healthyState);
  put(source,"changed");
  assert.equal(step(null,2).reason,"STATE_OR_SOURCE_CHANGED");
});
test("failed repair is sticky, a matching rule id cannot conceal a missing exception",t=>{
  const {step,put}=fixture(t);
  put(start.graph,broken);
  const map=step({cursor:step(start).cursor,facts});
  const repair=step({cursor:map.cursor,graphSha256:map.graphSha256,checks});
  put(repair.draft,fixed.replace("No tier supplied","new purchases only"));
  const failed=step({cursor:repair.cursor,review:true,results},2);
  assert.equal(failed.action,"WAIT_CHECKPOINT");
  assert.ok(failed.findings.some(f=>f.absentCondition));
  assert.deepEqual(step(null,2),failed);
  put(repair.draft,fixed);
  assert.equal(step(null,2).reason,"DRAFT_CHANGED");
});
test("refuses ambiguous, paused or redirected sources before checkpoint writes",t=>{
  const {dir,step,put}=fixture(t);
  const unknown=step({...start,work:"OTHER-WORK"},2);
  assert.equal(unknown.reason,"NO_MATCHING_LEASE");
  assert.equal(unknown.executionAuthorized,false);
  put(start.state,healthyState.replace("| WORKING | task-one |","| WAITING | task-one |"));
  assert.equal(step(start,2).reason,"INACTIVE_LEASE");
  put(start.state,healthyState.replace("Human attention: NONE","Human attention: owner hold"));
  assert.equal(step(start,2).reason,"CHECK_HUMAN_ATTENTION");
  put(start.state,healthyState);
  symlinkSync(source,join(dir,"alias"));
  assert.match(step({...start,sources:["alias"]},1),/Unsafe/);
  assert.match(step({...start,sources:[".env"]},1),/non-secret/);

  assert.equal(step().action,"SELECT_SOURCES");
});

test("ordinary forward and reverse questions deliver the retained condition to the actual worker packet",t=>{
  const {put,dir}=fixture(t);
  put("memory.md",graph([rule]).replace("invoice projection","invoice projection / paymentMode / расчёт платежа")
    .replace("supplier offer","supplier offer / предложение поставщика"));
  put("rule.ts","export const fee=1;");
  for(const [request,applicable] of [
    ["Что поменяется в предложении поставщика?",true],["Explain payment_mode calculation",true],
    ["Зачем используется расчёт платежа?",true],["Show inventory",false]]){
    const p=spawnSync(process.execPath,[join(dir,"scripts/vydykhai.mjs"),"work","--focus"],{cwd:dir,
      input:JSON.stringify({targets:["rule.ts"],request,graph:"memory.md"}),encoding:"utf8",timeout:20000});
    assert.equal(p.status,0,p.stderr);
    const result=JSON.parse(p.stdout);
    assert.equal(result.status,"FOCUS");
    assert.equal(result.executionAuthorized,false);
    assert.equal(JSON.stringify(result.focus).includes("No tier supplied"),applicable,request);
  }
});

test("a correct graph cannot substitute for the independently observed control",t=>{
  const {step,put}=fixture(t);
  put(start.graph,fixed);
  const a=step(start);
  assert.equal(a.independentReading,"HOST_CHECK_REQUIRED");
  assert.match(step({cursor:a.cursor,facts:facts.map(f=>({...f,control:f.given}))},1),/distinguishing/);
  const m=step({cursor:a.cursor,facts});
  const ready=step({cursor:m.cursor,graphSha256:m.graphSha256,checks});
  assert.equal(ready.action,"CHECK_EXAMPLES");
  assert.match(step({cursor:ready.cursor,review:true},1),/both outcomes/);
  const fail=step({cursor:ready.cursor,review:true,results:[{...results[0],preserved:"950"}]},2);
  assert.deepEqual(fail.failed,[0]);
  assert.equal(fail.action,"WAIT_CHECKPOINT");
  assert.deepEqual(step(null,2),fail);
});
test("a graph disguised as a source is rejected and wrong rule provenance requires repair",t=>{
  const {step,put}=fixture(t);
  put("other.md",fixed);
  assert.match(step({...start,sources:["other.md"]},1),/independent source/);
  put(start.graph,fixed.replace("sales.md#3","elsewhere.md"));
  const m=step({cursor:step(start).cursor,facts});
  const repair=step({cursor:m.cursor,graphSha256:m.graphSha256,checks});
  assert.equal(repair.action,"REPAIR_SHADOW");
  for(const i of [0,1])assert.ok(repair.findings.find(f=>f.index===i).missingRulesFor.includes(2));
});

test("changed revision or bundle preserves the prior checkpoint and cannot silently start a new one",async t=>{
  const {step,get,put,run,dir}=fixture(t);
  const first=step(start);
  assert.equal(first.action,"COLLECT_FACTS");
  put(start.graph,broken);
  const map=step({cursor:first.cursor,facts});
  const repair=step({cursor:map.cursor,graphSha256:map.graphSha256,checks});
  assert.equal(repair.action,"REPAIR_SHADOW");
  const original=get(repair.draft), before=get(".vydykhai-lock.json");
  const lock=JSON.parse(before);
  const plan=()=>JSON.parse(run(["adoption-plan","--json"]));
  const pending=plan();
  assert.equal(pending.transition.action,"RESUME_PREPARATION");
  lock.sourceRevision="f".repeat(40);
  put(".vydykhai-lock.json",JSON.stringify(lock));
  assert.equal(plan().transition.action,"RECONCILE_OWNER");
  assert.equal(step(null,2).reason,"REVIEW_PRIOR_CHECKPOINT");
  put(".vydykhai-lock.json",before);
  const {adoptionStep}=await import("../scripts/adoption-step.mjs");
  const next={...pending,id:"a".repeat(64)};
  for(const input of [null,start]){
    const result=await adoptionStep(dir,next,input,()=>[]);
    assert.equal(result.action,"RECONCILE_OWNER");
    assert.equal(result.executionAuthorized,false);
  }
  assert.equal(step().cursor,repair.cursor);
  assert.equal(get(repair.draft),original);
  assert.equal(get(start.graph),broken);
  assert.equal(get(start.state),healthyState);
});
