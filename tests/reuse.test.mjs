import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,symlinkSync,rmSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fixtureRanges,graph} from "./adoption-fixture.mjs";
import {draftChanges} from "../scripts/memory-change.mjs";
import {sha256} from "../scripts/memory-brief.mjs";
import {deriveMemoryRoute} from "../scripts/memory-route.mjs";
import {reviewInventory,recheck,knowledge} from "../scripts/memory-review.mjs";
import {validateMemoryGraph} from "../scripts/vydykhai.mjs";

const manifest=JSON.parse(readFileSync(new URL("../vydykhai.json",import.meta.url)));
const validate=g=>validateMemoryGraph(g,manifest,{inspectionOnly:true});
const probes=["CURRENT","NEXT","CROSS_DOMAIN","PRIOR_MISS"].map(slot=>({
  slot,request:slot==="NEXT"?"inventory":"quotation",source:"historical control",
  required:[slot==="NEXT"?"MEM-GOAL":"MEM-RATE"],
  ...(slot==="CROSS_DOMAIN"?{transfers:[["ENT-QUOTE","ENT-DATA","ENT-DOWNSTREAM"]]}:{})
}));
const fact={about:"quotation",when:"partner export",apply:"Absent stays absent. Explicit zero is a number.",
  because:"Separate decision retained from a rejected trial",verify:"Compare missing, zero, positive on reopen",
  source:["history","revision-4"]};
const changes=[fact],graphSha256=sha256(graph());
const {candidate,ids:[id]}=draftChanges(graph(),{graphSha256,changes,probes},validate);
const review={ranges:[...fixtureRanges,fact.source],expectations:[
  [fact.when,"ENT-QUOTE",fact.apply,fact.verify],
  ["quotation","ENT-DOWNSTREAM","Keep stable quote ids","public consumer result"]],
  basis:[[0,["history.md","policy.md"]],[1,["ids.md"]]]};
const files={"history.md":"accepted clause","policy.md":"v1","ids.md":"id policy"};
const read=async paths=>Object.fromEntries(paths.map(p=>[p,files[p]]));
const issued=await reviewInventory(graph(),candidate,review,read);
const approved=JSON.stringify(issued);
const lookup=async (g=candidate,request="quotation",reader=read,input=approved)=>{
  const route=deriveMemoryRoute(g,request,{impact:true});
  return knowledge(route,await recheck(route,g,input,reader));
};

test("Reuse scopes the rule to reviewed evidence, not the current set of consumers",async()=>{
  assert.equal(issued.status,"READY_FOR_REVIEW");
  assert.doesNotMatch(approved,/accepted clause|Absent stays absent/);
  const added=candidate.replace("Declared routes: 4","Declared routes: 5").replace("## Current Memory Nodes",
    "| ENT-OTHER | consumes | ENT-DATA | new recipient | registry |\n## Current Memory Nodes");
  assert.deepEqual(validate(added),[]);
  const view=await lookup(added);
  assert.ok(view.reuseFacts.includes(id));
  assert.equal(view.to.length,2);
  assert.equal(view.executionAuthorized,false);
  assert.equal(view.semanticTruth,"NOT_VERIFIED");
  assert.ok(Buffer.byteLength(JSON.stringify(view))<=4096);
  const unrelated=await lookup(candidate,"inventory",assert.fail);
  assert.equal(unrelated.reuseFacts,undefined);
  assert.ok((await lookup(candidate.replace("private/inventory/","another/"))).reuseFacts.includes(id));
  for (const [from,to] of [[fact.apply,"Omit zero"],["public/quote.md","new.md"],[fact.verify,"New test"]]) {
    const changed=await lookup(candidate.replace(from,to));
    assert.deepEqual(changed.changed,[id]);
    assert.equal(changed.decisions,undefined);
  }
  const gone=await lookup(graph());
  assert.deepEqual(gone.changed,[id]);
  assert.equal(gone.status,"NEEDS_DISCOVERY");
});

test("Reuse fails closed on a changed input, missing review and unproved meaning",async()=>{
  const changed=await lookup(candidate,"quotation",async p=>({...await read(p),"policy.md":"v2"}));
  assert.deepEqual(changed.changed,[id]);
  assert.deepEqual(changed.retained.map(n=>n.id),["MEM-DOWNSTREAM"]);
  assert.equal(changed.decisions,undefined);
  assert.equal(changed.next,"REVIEW_CHANGED_FACT");
  assert.deepEqual(changed.changedSources,["policy.md"]);
  const bad=await lookup(candidate,"quotation",assert.fail,approved.replace("history.md","other.md"));
  assert.equal(bad.next,"RESTORE_ACCEPTED_REVIEW");
  assert.equal((await lookup(candidate,"quotation",assert.fail,"")).reuseFacts,undefined);
  const missing=await lookup(candidate,"quotation",async()=>{throw Error("private path")});
  assert.equal(missing.changed.length,2);
  assert.doesNotMatch(JSON.stringify(missing),/private path/);
  const wrong=await reviewInventory(graph(),candidate.replace(fact.apply,"Wrong"),review,assert.fail);
  assert.equal(wrong.status,"NEEDS_DISCOVERY");
  assert.equal(wrong.pins,undefined);
  const blocked=await reviewInventory(graph(),candidate,{...review,basis:[[0,["../other"]]]},assert.fail);
  assert.equal(blocked.status,"BLOCKED");
  const pending=candidate.replace("## Live Retrieval Probes",
    "| EV-7 | change | changed | ENT-QUOTE | hold | wait | source | PENDING |\n## Live Retrieval Probes");
  const view=await lookup(pending);
  assert.equal(view.status,"NEEDS_DISCOVERY");
  assert.equal(view.decisions,undefined);
  assert.equal(view.retained,undefined);
  assert.match(view.gap,/Pending event/);
});

test("Reuse installed CLI combines drafting and comparison, checks inputs again on native map and focus",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"reuse-cli-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const run=(args,code=0,input,accepted="")=>{
    const p=spawnSync(process.execPath,args,{cwd,encoding:"utf8",input:input&&JSON.stringify(input),
      env:{HOME:cwd,PATH:process.env.PATH,VYDYKHAI_ACCEPTED_REVIEW:accepted}});
    assert.equal(p.status,code,p.stderr+p.stdout.slice(0,600));
    return p.stdout;
  };
  run([fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url)),"install",cwd]);
  const cli=(args,...rest)=>JSON.parse(run(["scripts/vydykhai.mjs",...args],...rest));
  for (const [p,v] of Object.entries({...files,"g.md":graph(),"file.ts":"source"})) writeFileSync(join(cwd,p),v);
  const draft=["memory-recall","--audit","--graph","g.md","--candidate"];
  const first=cli([...draft,"draft.md"],0,{graphSha256,changes,probes,review});
  assert.equal(first.status,"DRAFT_ONLY");
  assert.deepEqual(first.review,issued);
  assert.equal(readFileSync(join(cwd,"g.md"),"utf8"),graph());
  const map=["memory-recall","--map","--graph","draft.md","--request","unknown wording","--target","public/quote.md"];
  assert.equal(cli(map).reuseFacts,undefined);
  assert.ok(cli(map,0,null,approved).reuseFacts.includes(id));
  const spec={targets:["file.ts"],request:"quotation",graph:"draft.md"};
  assert.ok(cli(["work","--focus"],0,spec,approved).focus.reuseFacts.includes(id));
  symlinkSync("policy.md",join(cwd,"indirect.md"));
  for (const p of ["indirect.md","scripts","../escape",".env"]) {
    const r=cli(["memory-recall","--audit","--graph","g.md","--against","draft.md"],1,{...review,basis:[[0,[p]]]});
    assert.equal(r.code,"CHECK_PUBLIC_BASIS");
  }
  writeFileSync(join(cwd,"policy.md"),"replaced decision");
  assert.deepEqual(cli(map,2,null,approved).changed,[id]);
  assert.equal(cli(["work","--focus"],2,spec,approved).reason,"REVIEW_CHANGED_FACT");
  const invalid=cli([...draft,"unverified.md"],2,{graphSha256,changes,probes,review:{ranges:fixtureRanges}});
  assert.equal(invalid.review.status,"NEEDS_DISCOVERY");
  assert.equal(invalid.review.pins,undefined);
});
