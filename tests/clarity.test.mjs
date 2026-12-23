import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,mkdirSync,existsSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {graph,node} from "./adoption-fixture.mjs";
import {clarity,compose} from "../scripts/compose.mjs";
import {draftChanges,repairProbe} from "../scripts/memory-change.mjs";
import {sha256} from "../scripts/memory-brief.mjs";
import {validateMemoryGraph} from "../scripts/vydykhai.mjs";

const manifest=JSON.parse(readFileSync(new URL("../vydykhai.json",import.meta.url)));
const validate=g=>validateMemoryGraph(g,manifest,{inspectionOnly:true});
const files={"rule.mjs":"export const n=1","view.mjs":"import {n} from './rule.mjs';export const v=n"};
const spec={clarity:true,request:"quotation",targets:["rule.mjs"],scope:Object.keys(files)};
function lab(t) {
  const cwd=mkdtempSync(join(tmpdir(),"vdhi-clarity-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
  return {cwd,put:(p,s)=>writeFileSync(join(cwd,p),s),get:p=>readFileSync(join(cwd,p),"utf8"),
    run(data,status=0,args=["work","--focus"]){
      const p=spawnSync(process.execPath,[cli,...args],{cwd,input:JSON.stringify(data),encoding:"utf8",
        env:{HOME:cwd,PATH:process.env.PATH,VYDYKHAI_SPANNERCG:"missing"}});
      assert.equal(p.status,status,p.stderr+p.stdout.slice(0,200));
      return JSON.parse(p.stdout);
    }};
}

test("Clarity direct is byte exact and a new dependency or a missing graph stops dispatch",t=>{
  const {put,run}=lab(t);
  for(const [p,s] of Object.entries(files)) put(p,s);
  const local={...spec,scope:spec.targets,request:"  quotation\n",local:true};
  const r=run(local);
  assert.equal(r.status,"DIRECT");
  assert.equal(r.assignment,local.request);
  assert.equal(r.impact.index,"OFF");
  assert.ok(!r.packet && !r.executionAuthorized && !r.productAccepted);
  assert.equal(run({...spec,local:true},2).reason,"RESTORE_GRAPH");
  assert.equal(run({...local,index:true},2).reason,"CHECK_CODE_INDEX");
  assert.equal(run({...local,receipt:r.receipt},2).reason,"RESTORE_BASE_AND_RECEIPT");
  put("rule.mjs","import(path)");
  assert.equal(run(local,2).reason,"RESOLVE_IMPORTS");
});

test("Clarity groups repeated obligations only after preserving all meaning, owner gates and receivers",async()=>{
  const large=graph(Array.from({length:18},(_,i)=>node("MEM-"+i,"DECISION","ENT-QUOTE","rule "+i)));
  assert.equal((await compose(spec,files,large)).status,"HELD");
  const ready=await clarity(spec,files,large);
  assert.equal(ready.status,"PREPARED");
  const input=JSON.parse(ready.assignment);
  assert.ok(Buffer.byteLength(ready.assignment)<=4096);
  assert.deepEqual(input.verify,["view.mjs"]);
  assert.ok(input.constraints.some(x=>x.ownerGate==="owner" && x.returnWhen==="before the next consumer"));
  assert.equal(ready.refs.length,22);
  assert.ok(!ready.packet && !ready.assignment.includes("revision-2"));
  const rules=input.constraints.flatMap(x=>x.rules);
  for(let i=0;i<18;i++) assert.ok(rules.includes("rule "+i));
  const tooBig=graph(Array.from({length:18},(_,i)=>node("MEM-"+i,"DECISION","ENT-QUOTE","x".repeat(260))));
  for(const held of [await clarity(spec,files,tooBig),await clarity({...spec,request:"unknown"},files,graph())]){
    assert.equal(held.status,"HELD");
    assert.ok(!held.assignment && !held.receipt);
  }
});

test("Clarity return pins actual base, request and memory and keeps resource reconciliation with owner",t=>{
  const {cwd,put,run}=lab(t);
  mkdirSync(join(cwd,"base"));
  for (const [file,s] of Object.entries(files)) {put(file,s);put("base/"+file,s);}
  put("g.md",graph());
  const input={...spec,graph:"g.md"};
  const first=run(input),back={...input,base:"base",receipt:first.receipt};
  put("rule.mjs","export const n=2");
  const review=run(back);
  assert.equal(review.status,"REVIEW");
  assert.ok(!review.assignment && !review.executionAuthorized && !review.productAccepted);
  assert.deepEqual(review.impact.affected,["rule.mjs","view.mjs"]);
  const hygiene={checkpoint:{receiptId:"time1",resources:{phase:"run",ids:["runtime:access:stage"]}},
    observation:{receipt:"time1",phase:"run",evidence:"listing",rows:[]}};
  assert.equal(run({...back,hygiene},2).reason,"SCOPE_DIFFERS");
  hygiene.observation.rows.push({id:"runtime:access:stage",state:"absent",evidence:"listing"});
  assert.equal(run({...back,hygiene}).hygiene.plan[0].next,"VERIFY_ACCESS");
  assert.equal(run({...back,request:"inventory"},2).reason,"RECONCILE_BASE");
  put("g.md",graph().replace("Keep stable","Keep existing"));
  assert.equal(run(back,2).reason,"RECONCILE_BASE");
  put("g.md",graph());put("view.mjs","");
  assert.equal(run(back,2).reason,"CHECK_OUTSIDE_CHANGES");
  put("base/rule.mjs","export const n=3");
  assert.equal(run(back,2).reason,"RECONCILE_BASE");
});

test("Clarity separates an older check and a later observation and drops stale proof from a new draft",async()=>{
  const original=graph(),fact={about:"quotation",when:"partner export",apply:"Both enabled",because:"Decision",
    verify:"One enabled in prior run",source:["policy","r3"]};
  const a=draftChanges(original,{graphSha256:sha256(original),changes:[fact]},validate);
  const g=a.candidate.replace(fact.verify,fact.verify+"\n- Latest verification: Both observed");
  const r=await clarity(spec,files,g);
  const row=JSON.parse(r.assignment).constraints.find(x=>x.rules.includes(fact.apply));
  assert.equal(row.lastObservation,"Both observed");
  assert.equal(row.priorCheck,fact.verify);
  assert.equal(row.recheck,undefined);
  const b=draftChanges(g,{graphSha256:sha256(g),changes:[{...fact,previous:fact.apply,
    apply:"Three enabled",verify:"Observe all three",source:["policy","r4"]}]},validate);
  assert.equal(b.status,"DRAFT_ONLY",b.code);
  assert.ok(!b.candidate.includes("Both observed") && g.includes("Both observed"));
});

test("Clarity repairs a single failed probe only after independent exact replay of all four",t=>{
  const {put,get,run,cwd}=lab(t);
  const probes=[["CURRENT","quotation","MEM-RATE"],["NEXT","inventory","MEM-GOAL"],
    ["CROSS_DOMAIN","supplier offer","MEM-DOWNSTREAM"],["PRIOR_MISS","invoice projection","MEM-DOWNSTREAM"]]
    .map(([slot,request,id])=>({slot,request,required:[id],source:"control",
      ...(slot==="CROSS_DOMAIN"?{transfers:[["ENT-QUOTE","ENT-DATA","ENT-DOWNSTREAM"]]}:{})}));
  const original=graph(),healthy=draftChanges(original,{graphSha256:sha256(original),probes},validate).candidate;
  const g=healthy.replace("check MEM-RATE","check MEM-RATE and MEM-GOAL").replace("PASS / retrieval only","checked against sources");
  const repair={slot:"CURRENT",request:"quotation",expected:"check MEM-RATE MEM-GOAL",source:"control"};
  const input={graphSha256:sha256(g),repairProbe:repair};
  put("old.md",g);
  const args=["memory-recall","--audit","--graph","old.md","--candidate","draft.md"];
  assert.equal(run({...input,repairProbe:{...repair,expected:"check MEM-RATE"}},1,args).code,"RETAIN_PROBE");
  assert.equal(run({...input,graphSha256:"bad"},1,args).status,"BLOCKED");
  assert.equal(existsSync(join(cwd,"draft.md")),false);
  const bad=g.replace("check MEM-GOAL","check MEM-WRONG");
  assert.equal(repairProbe(bad,{...input,graphSha256:sha256(bad)},validate).code,"REPLAY_FAILED");
  const r=run(input,0,args);
  assert.equal(r.status,"DRAFT_ONLY");
  assert.equal(r.admission,"NOT_GRANTED");
  assert.equal(r.checked,4);
  assert.deepEqual(validate(get("draft.md")),[]);
  assert.equal(get("old.md"),g);
  assert.equal(run(input,1,args).status,"BLOCKED");
});

test("Clarity judge excludes failed chains from speed wins and rejects dirty sessions and foreign parents",async()=>{
  const {score,template}=await import("./acceptance/clarity-score.mjs");
  const b=template(), hash=sha256("fixture");
  Object.assign(b,{historical:false,blind:true,cli:"test",graph:hash,oracle:hash});
  Object.assign(b.versions,{B:"a".repeat(40),K:"b".repeat(40)});
  for (const k of Object.keys(b.tasks)) b.tasks[k]=hash;
  b.starts.L=b.starts.P=hash;
  for (const r of b.rows){
    Object.assign(r,{profile:b.profile,session:r.arm+r.step,parent:hash,result:hash,isolated:true,log:hash,
      baseline:true,behavior:true,handoff:true,coordination:true,independent:true,hygiene:true,
      input:10,cached:6,output:2,ms:r.arm==="K"?4:6,humanMs:0,commands:1});
  }
  const ok=score(b);
  assert.equal(ok.results.K.chain.newTokens,18);
  assert.equal(ok.comparisons.A.transfer.msDelta,-4);
  const row=s=>b.rows.findIndex(r=>r.arm==="K" && r.step===s);
  const h=b.rows[row("H")];
  h.parent=sha256("foreign");
  assert.throws(()=>score(b));
  h.parent=hash;h.session="AP";
  assert.throws(()=>score(b));
  h.session="KH";h.hygiene=false;
  assert.throws(()=>score(b));
  b.rows[row("G")]=template().rows[row("G")];
  const failed=score(b);
  assert.equal(failed.comparisons.A.chain,null);
  assert.equal(failed.results.K.chain.ms,8);
  assert.equal(failed.adoptionAuthorized,false);
});
