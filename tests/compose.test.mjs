import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {graph,fixtureRanges,node} from "./adoption-fixture.mjs";
import {compose,openCodeMap} from "../scripts/compose.mjs";
import {sourceRanges} from "../scripts/memory-change.mjs";
import {sha256} from "../scripts/memory-brief.mjs";

const files={"rule.mjs":"export const n=1","view.mjs":"import {n} from './rule.mjs';export const v=n"};
const input={request:"quotation",targets:["rule.mjs"],scope:Object.keys(files),compose:true};
const kit=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
function lab(t) {
  const cwd=mkdtempSync(join(tmpdir(),"vdhi-compose-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  return {cwd,put:(p,s)=>writeFileSync(join(cwd,p),s),get:p=>readFileSync(join(cwd,p),"utf8"),
    run(args,data,status=0,env={}){
      const p=spawnSync(process.execPath,[kit,...args],{cwd,input:JSON.stringify(data),encoding:"utf8",
        env:{HOME:cwd,PATH:process.env.PATH,...env}});
      assert.equal(p.status,status,p.stderr+p.stdout.slice(0,200));
      return JSON.parse(p.stdout);
    }};
}

test("Compose direct sends zero context, scope changes reroute and unseen changes hold",async t=>{
  const {put,run}=lab(t);
  for(const [p,s] of Object.entries(files)) put(p,s);
  const local={...input,local:true,scope:input.targets};
  const go=["work","--focus"];
  const direct=run(go,local,0,{VYDYKHAI_SPANNERCG:"missing"});
  assert.equal(direct.status,"DIRECT");
  assert.ok(!direct.packet && !direct.executionAuthorized && !direct.productAccepted);
  assert.deepEqual(run(go,{...local,scope:input.scope}).packet.verify,["view.mjs"]);
  assert.equal(run(go,input,2,{VYDYKHAI_SPANNERCG:"missing"}).reason,"CHECK_CODE_INDEX");
  assert.equal(run(go,{...local,scope:undefined},2).reason,"CONFIRM_SCOPE");
  assert.equal((await compose(input,{...files,"view.mjs":""},undefined,files)).reason,"CHECK_OUTSIDE_CHANGES");
  assert.equal((await compose(input,{...files,"view.mjs":"import(file)"})).reason,"RESOLVE_IMPORTS");
});

test("Compose joins live memory, preserves gates and refuses partial or ambiguous work",async()=>{
  const ready=await compose(input,files,graph());
  assert.equal(ready.status,"PREPARED");
  assert.ok(ready.packet.decisions.some(n=>n.ownerGate==="owner" && n.returnWhen));
  assert.deepEqual(ready.packet.verify,["view.mjs"]);
  assert.ok(!JSON.stringify(ready.packet).includes("export const"));
  const huge=graph(Array.from({length:20},(_,i)=>node("MEM-"+i,"DECISION","ENT-QUOTE","x".repeat(256))));
  for(const r of [await compose(input,files,huge),await compose({...input,request:"???"},files,graph()),
    await compose(input,files,graph(),files,{accepted:"untrusted"})]){
    assert.equal(r.status,"HELD");
    assert.ok(!r.packet);
  }
  const both=await compose(input,files,graph(),files,{map:{lookup:async()=>["rule.mjs","view.mjs"]}});
  assert.equal(both.impact.indexHits,2);
  assert.deepEqual(both.packet,ready.packet);
});

test("Compose repairs only confirmed historical gaps in a new draft and binds source bytes for replay",t=>{
  const {cwd,put,get,run}=lab(t);
  let i=0;
  const queries=["quotation","inventory","supplier offer","invoice projection"];
  const original=graph().replaceAll("| fixture | declared route",()=>"| "+queries[i++]+" | declared route")
    .replace("ENT-QUOTE | MEM-RATE | COVERED","ENT-QUOTE | none | COVERED");
  const source="Return an empty envelope for an unknown count.";
  const paths=["approved.md"],recover=["MEM-RATE"];
  const graphSha256=sha256(original);
  const checks=queries.map((request,i)=>({request,required:[["MEM-RATE","MEM-GOAL","MEM-DOWNSTREAM","MEM-DOWNSTREAM"][i]],
    ...(i===2?{transfers:[["ENT-QUOTE","ENT-DATA","ENT-DOWNSTREAM"]]}:{})}));
  const ranges=[...fixtureRanges,...sourceRanges(paths,{"approved.md":source},recover,graphSha256)];
  const review={ranges,expectations:[["dispatch label","ENT-QUOTE",source,"Check absent and zero"]],basis:[[0,paths]]};
  const data={graphSha256,compose:{sources:paths,recover},checks,
    changes:[{expectation:0,source:0,because:"accepted contract"}],review};
  put("old.md",original);put("approved.md",source);
  for(const [p,s] of Object.entries(files)) put(p,s);
  const gap=run(["work","--focus"],{...input,graph:"old.md"},2);
  assert.deepEqual(gap.missingCoverage,recover);
  const audit=["memory-recall","--audit","--graph","old.md"];
  const cmd=[...audit,"--candidate","draft.md"];
  assert.equal(run(cmd,{...data,compose:{recover:[],sources:paths}},1).code,"CONFIRM_HISTORICAL_IDS");
  assert.equal(run(cmd,{...data,graphSha256:"bad"},1).code,"STALE_GRAPH");
  assert.equal(existsSync(join(cwd,"draft.md")),false);
  const result=run(cmd,data);
  assert.equal(result.status,"DRAFT_ONLY");
  assert.equal(result.review.status,"READY_FOR_REVIEW");
  assert.equal(result.review.semanticTruth,"NOT_VERIFIED");
  assert.deepEqual(result.previousUncovered,recover);
  assert.equal(get("old.md"),original);
  const independent=run([...audit,"--against","draft.md"],review);
  assert.equal(independent.inventoryKey,result.review.inventoryKey);
  const env={VYDYKHAI_ACCEPTED_REVIEW:JSON.stringify(independent)};
  const query={...input,request:"dispatch label",graph:"draft.md"};
  const r=run(["work","--focus"],query,0,env);
  assert.deepEqual(r.packet.reuseFacts,result.ids);
  assert.ok(r.packet.decisions.some(n=>n.apply===source));
  put("approved.md","changed");
  assert.equal(run(["work","--focus"],query,2,env).reason,"REVIEW_CHANGED_FACT");
  assert.equal(run([...audit,"--against","draft.md"],{...review,ranges:fixtureRanges},2).status,"NEEDS_DISCOVERY");
});

test("SpannerCG real API indexes only a private snapshot, syncs same-size edits, removals and rejects traversal",
  {skip:!process.env.VYDYKHAI_SPANNERCG},async t=>{
    const map=await openCodeMap(process.env.VYDYKHAI_SPANNERCG);
    t.after(()=>map.close());
    const set={...files,"next.mjs":"export const n=1"};
    assert.deepEqual(await map.lookup(set,input.targets),["view.mjs"]);
    set["view.mjs"]=files["view.mjs"].replace("rule","next");
    assert.deepEqual(await map.lookup(set,input.targets),[]);
    assert.deepEqual(await map.lookup(set,["next.mjs"]),["view.mjs"]);
    delete set["view.mjs"];
    assert.deepEqual(await map.lookup(set,["next.mjs"]),[]);
    await assert.rejects(map.lookup({"../escape.ts":""},["../escape.ts"]));
  });

test("Compose keeps independent gaps visible without expanding a local grant or losing known consumers",async()=>{
  const mixed={...files,"unrelated.mjs":"import(unknown)"};
  const r=await compose({...input,scope:Object.keys(mixed)},mixed);
  assert.equal(r.status,"PREPARED");
  assert.deepEqual(r.impact.unresolved,["unrelated.mjs"]);
  assert.equal(r.packet.ownerReview.unresolvedImports,1);
  assert.equal(r.executionAuthorized,false);
  assert.deepEqual(r.packet.verify,["view.mjs"]);
  const unsafe=await compose({...input,scope:Object.keys(mixed),targets:["unrelated.mjs"]},mixed);
  assert.equal(unsafe.status,"HELD");
  const map={lookup:async(snapshot,roots,lines,omissions)=>{omissions.add("vendor/other.mjs");return ["view.mjs"];}};
  const result=await compose(input,files,undefined,files,{map});
  assert.equal(result.packet.ownerReview.indexOmissions,1);
  assert.deepEqual(result.impact.indexOmissions,["vendor/other.mjs"]);
});
