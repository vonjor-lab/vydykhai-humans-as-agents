import test from "node:test";
import assert from "node:assert/strict";
import {planHygiene} from "../scripts/checkpoint-review.mjs";

function resources(){
  const digest="1".repeat(64), backup="archive:backup";
  const inventory=["working","master","copy","draft","donor"].map((id,i)=>({id,resource:"output:"+i,digest}));
  const rows=[...inventory.map(i=>i.resource),backup].map(id=>({id,state:"present",owner:"dev",
    purpose:"lab",evidence:"observed",active:false,unique:false,uses:[],digest,rollback:backup}));
  Object.assign(rows[0],{active:true,uses:[rows[4].id]});
  rows[1].original=true;
  rows[3].unique=true;
  Object.assign(rows[5],{restored:digest,independent:true,restoreEvidence:"read back"});
  const checkpoint={receiptId:"cp",resources:{phase:"run",ids:rows.map(r=>r.id)}};
  const observation={receipt:"cp",phase:"run",rows,evidence:"inventory"};
  return {checkpoint,observation,inventory,run:proposal=>planHygiene(checkpoint,observation,inventory,proposal)};
}
test("A9 inventory keeps one set of names, distinguishes originals and verifies a proposed plan",()=>{
  const {inventory,run,observation}=resources();
  inventory.reverse();
  const {focus}=run();
  assert.deepEqual(focus,[{id:"working",next:"KEEP"},{id:"master",next:"KEEP"},
    {id:"copy",next:"REVIEW_RETIREMENT",source:"master"},{id:"draft",next:"PRESERVE_AND_REVIEW"},
    {id:"donor",next:"KEEP"}]);
  assert.equal(run(focus.toReversed()).executionAuthorized,false);
  for(const patch of [{id:"output:2"},{source:"archive:backup"},{next:"DELETE"},{rollback:"extra"}]){
    const altered=structuredClone(focus);
    Object.assign(altered[2],patch);
    assert.equal(run(altered).status,"HELD");
  }
  assert.equal(run(focus.slice(1)).status,"HELD");
  observation.rows[5].restored="stale";
  assert.equal(run(focus).status,"HELD");
  assert.equal(run().focus[2].next,"VERIFY_RESTORE");
});
test("A9 inventory fails closed on ambiguous, absent or stale identities",()=>{
  for (const patch of [i=>i.pop(),i=>i[1].id=i[0].id,i=>i[1].resource=i[0].resource,i=>i[0].digest="old"]){
    const {inventory,run}=resources();
    patch(inventory);
    assert.equal(run().reason,"RESTORE_INVENTORY");
  }
  const {observation:{rows},run}=resources();
  rows[0].original=true;
  assert.equal(run().focus[2].next,"VERIFY_ORIGINAL");
  rows[0].original=rows[1].original=false;
  assert.equal(run().focus[2].next,"VERIFY_ORIGINAL");
});

import {mkdtemp,writeFile,rm,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {prepareWork} from "../scripts/vydykhai.mjs";
import {focusWork,withReferences} from "../scripts/work-focus.mjs";
const request="Preserve the previous booking when the selected seat disappears";
const targets=["src/save.ts"];
async function sample(t){
  const root=await mkdtemp(path.join(tmpdir(),"source-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(path.join(root,"src"));
  const put=(name,text)=>writeFile(path.join(root,name),text);
  await put(targets[0],"export const store=1");
  await put("src/view.ts","import './save'");
  await put("rules.md","Other unrelated work\nPreserve the previous booking if a seat disappears: STALE_SEAT\n");
  return {root,put};
}
test("A9 shares one owner snapshot, surfaces relevant evidence, holds on drift and never accepts",async t=>{
  const {root,put}=await sample(t);
  const input={request,targets:[...targets],scope:["src"],references:["rules.md"]};
  const result=await prepareWork(input,root);
  assert.deepEqual(result.focus.verify,["src/view.ts"]);
  assert.deepEqual(result.focus.references,[{file:"rules.md",line:2,text:"Preserve the previous booking if a seat disappears: STALE_SEAT"}]);
  assert.ok(!JSON.stringify(result).includes("store=1"));
  input.targets.push("src/view.ts");
  result.focus.targets.push("src/view.ts");
  await put(targets[0],"export const store=2");
  const current=await result.check();
  assert.equal(current.productAccepted,false);
  assert.deepEqual(current.impact.changed,targets);
  await put("src/view.ts","");
  const after=await result.check();
  assert.equal(after.status,"HELD");
  assert.deepEqual(after.impact.outside,["src/view.ts"]);
  await put("rules.md","changed");
  assert.equal((await result.check()).reason,"REFRESH_SOURCES");
  await assert.rejects(prepareWork({...input,references:["src"]},root),/NAME_PUBLIC_FILES/);
});
test("A9 a local request is unchanged, optional leads fit the existing brief limit",()=>{
  const minimal={request,targets};
  assert.deepEqual(focusWork(minimal,{[targets[0]]:""}).focus,minimal);
  const refs=Object.fromEntries(Array.from({length:5},(_,i)=>[i+".md",request+" "+i]));
  const brief=withReferences({purpose:request},refs);
  assert.equal(brief.references.length,3);
  assert.ok(Buffer.byteLength(JSON.stringify(brief.references))<=768);
  assert.deepEqual(withReferences(minimal,{"none.md":"unrelated work"}),minimal);
  assert.equal(focusWork({...minimal,request:request.repeat(100)},{[targets[0]]:""}).status,"HELD");
});

import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readdir} from "node:fs/promises";
test("A9 a shared read-only kit runs both existing commands without installing into the worker tree",async t=>{
  const {root}=await sample(t);
  const run=(mode,data,exit=0)=>{
    const file=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
    const r=spawnSync(process.execPath,[file,"work",mode],{cwd:root,input:JSON.stringify(data),encoding:"utf8"});
    assert.equal(r.status,exit,r.stderr);
    return JSON.parse(r.stdout);
  };
  const job={request,targets,references:["rules.md"],scope:["src"]};
  const out=run("--focus",job);
  assert.deepEqual(out.focus,(await prepareWork(job,root)).focus);
  const input=resources(), rendered=run("--hygiene",input);
  assert.equal(rendered.focus.length,5);
  assert.ok(!JSON.stringify(rendered).includes("output:"));
  assert.equal(run("--hygiene",{...input,proposal:[]},2).status,"HELD");
  assert.deepEqual((await readdir(root)).sort(),["rules.md","src"]);
});

test("A9 a wrong source returns just the first actionable difference in project terms",()=>{
  const {run,inventory}=resources();
  const proposal=run().focus;
  proposal[2].source="archive:backup";
  assert.deepEqual(run(proposal).difference,{id:"copy",next:"REVIEW_RETIREMENT",source:"master"});
  inventory[0].id="archive:backup";
  assert.equal(run().status,"HELD");
});
test("A9 ties or duplicates in approved notes cannot supply an arbitrary rule",()=>{
  const brief={purpose:"preserve existing counter values"};
  const a="preserve existing counter values for open records";
  assert.equal(withReferences(brief,{"a.md":a+"\n"+a+" only"}),brief);
  assert.equal(withReferences(brief,{"a.md":a,"b.md":a}).references.length,1);
  const large={...brief,control:"x".repeat(4000)};
  assert.equal(withReferences(large,{"a.md":a}),large);
});
