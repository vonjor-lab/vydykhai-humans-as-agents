import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {fixtureRanges} from "./adoption-fixture.mjs";
import {graph,node,healthyState} from "./adoption-fixture.mjs";
import {deriveMemoryRoute} from "../scripts/memory-route.mjs";
import {memoryHealth,reviewPage,around,refineMemory,reviewIncident} from "../scripts/memory-review.mjs";
import {sha256} from "../scripts/memory-brief.mjs";
import {validateMemoryGraph} from "../scripts/vydykhai.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const manifest=JSON.parse(readFileSync(join(root,"vydykhai.json")));
const validate=g=>validateMemoryGraph(g,manifest,{inspectionOnly:true});
const symptom="после открытия пропала цена";
const live=(extra=[])=>graph(extra)
  .replace("CURRENT | fixture | declared route","CURRENT | quotation | check MEM-RATE !ENT-OTHER")
  .replace("NEXT | fixture | declared route","NEXT | inventory | check MEM-GOAL !MEM-RATE")
  .replace("CROSS_DOMAIN | fixture | declared route","CROSS_DOMAIN | supplier offer | check ENT-QUOTE>ENT-DATA>ENT-DOWNSTREAM MEM-DOWNSTREAM")
  .replace("PRIOR_MISS | fixture | declared route","PRIOR_MISS | "+symptom+" | check MEM-RATE");
const fixed=()=>live().replace("next consumer\n- Because: Preserve accepted behavior\n- Apply: Use accepted",symptom+"\n- Because: Preserve accepted behavior\n- Apply: Use accepted");
const repair=g=>({graphSha256:sha256(g),checks:[
  {request:symptom,required:["MEM-RATE"]},{request:"quotation",required:["MEM-RATE"]},
  {request:"invoice projection",required:["MEM-DOWNSTREAM"]}],
  refine:{id:"MEM-RATE",apply:"Use saved cents including zero before computing a quote",
    because:"A saved price is authoritative",verify:"Reopen absent, zero and four cents",
    recallWhen:symptom,source:"decision-1 revision-3"}});
const read=(g,q)=>deriveMemoryRoute(g,q,{impact:true});

test("Memory M1 cold symptoms recover one active rule, preserving ambiguity and private scope",()=>{
  const g=fixed();
  assert.deepEqual(validate(g),[]);
  assert.equal(read(live(),symptom).reason,"NO_ANCHOR_MATCH");
  assert.equal(read(g,"Почему "+symptom+"?").roots[0],"ENT-QUOTE");
  assert.equal(deriveMemoryRoute(g,symptom).roots[0],"ENT-QUOTE");
  assert.equal(read(g,"цена").reason,"NO_ANCHOR_MATCH");
  const other=node("MEM-OTHER","DECISION","ENT-OTHER","Not a quote",{"Recall when":symptom});
  assert.equal(read(fixed().replace("## Source Coverage Ledger",other+"\n## Source Coverage Ledger")
    .replace("Declared nodes: 4","Declared nodes: 5"),symptom).reason,"AMBIGUOUS_RULE_TRIGGER");
  const v=around(read(g,symptom));
  assert.deepEqual(v.why,[["ENT-QUOTE","serves","ENT-GOAL"]]);
  assert.deepEqual(v.to,[["ENT-DOWNSTREAM","consumes","ENT-DATA"]]);
  assert.deepEqual(v.from,[["ENT-QUOTE","produces","ENT-DATA"]]);
  assert.doesNotMatch(JSON.stringify(v),/private|ENT-OTHER|rounded cents/);
  assert.equal(v.admission,"NOT_GRANTED");
});

test("Memory M2 replay distrusts old PASS and checks both handoff edges and negative neighbours",()=>{
  assert.equal(memoryHealth(graph()).status,"BASELINE_REQUIRED");
  assert.deepEqual(memoryHealth(live()).findings,[{slot:"PRIOR_MISS",reason:"NO_ANCHOR_MATCH"}]);
  assert.equal(memoryHealth(fixed()).status,"PROBES_MATCH");
  const broken=fixed().replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL");
  assert.deepEqual(validate(broken),[]);
  assert.equal(memoryHealth(broken).findings[0].reason,"BROKEN_TRANSFER");
  const missing=reviewIncident(broken,"quotation",{groups:[{producer:"ENT-QUOTE",input:"ENT-DATA",consumers:["ENT-DOWNSTREAM"]}]});
  assert.equal(missing.action,"RECONCILE_RECEIVERS");
  assert.equal(missing.broken,1);
  assert.equal(memoryHealth(fixed().replace("!MEM-RATE","!MEM-GOAL")).findings[0].reason,"UNEXPECTED_NEIGHBOUR");
});

test("Memory M2 coverage includes remote rows, catches duplicates, and cannot join two graph revisions",()=>{
  const g=live(Array.from({length:40},(_,i)=>node("MEM-N"+i,"DECISION","ENT-OTHER","Look again")));
  assert.deepEqual(validate(g),[]);
  let page=reviewPage(g), rows=[];
  assert.throws(()=>reviewPage(g+"\n",page.next),/STALE/);
  for (;;) {
    assert.equal(page.offset,rows.length);
    rows.push(...page.rows);
    if (!page.next) break;
    page=reviewPage(g,page.next);
  }
  assert.equal(rows.length,103);
  assert.equal(rows.filter(r=>r.kind==="node").length,44);
  assert.equal(rows.filter(r=>r.kind==="route").length,4);
  const rel=node("MEM-LINK","DECISION","ENT-QUOTE","Check the amount",{Relations:"about -> ENT-QUOTE; requires -> MEM-RATE"});
  const linked=live([rel]);
  assert.deepEqual(validate(linked),[]);
  assert.deepEqual(reviewPage(linked).rows.find(r=>r.kind==="relation"),
    {kind:"relation",at:"MEM-LINK",relation:"requires",to:"MEM-RATE"});
  assert.equal(rows.filter(r=>r.flag==="CHECK_REUSE").length,39);
  assert.doesNotMatch(JSON.stringify(rows),/Look again|private|revision-2/);
});

test("Memory M3 a rule update must remain reachable and protect earlier wording",()=>{
  const g=live(), result=refineMemory(g,repair(g),validate);
  assert.equal(result.status,"DRAFT_ONLY",result.code);
  const unrelated=repair(g);
  unrelated.checks[0]={request:"adjust quotation",required:["MEM-RETURN"]};
  assert.equal(refineMemory(g,unrelated,validate).code,"RETAIN_EXISTING_ROUTE");
  assert.equal(result.health,"PROBES_MATCH");
  assert.equal(result.candidate.match(/^### MEM-RATE /gm).length,1);
  assert.equal(refineMemory(g+" ",repair(g),validate).code,"STALE_GRAPH");
  const previous=g.replace("next consumer\n- Because: Preserve accepted behavior\n- Apply: Use accepted","другая валюта\n- Because: Preserve accepted behavior\n- Apply: Use accepted");
  assert.equal(refineMemory(previous,repair(previous),validate).code,"REPLAY_FAILED");
  const retain=repair(previous);
  retain.refine.recallWhen+="; другая валюта";
  assert.equal(refineMemory(previous,retain,validate).status,"DRAFT_ONLY");
  for (const bad of [{id:"MEM-RETURN"},{apply:"change\n- About: ENT-OTHER"},{source:"unknown"}])
    assert.equal(refineMemory(g,{...repair(g),refine:{...repair(g).refine,...bad}},validate).status,"BLOCKED");
});

test("Memory M1 unchanged navigation stays small at 1/10/100 and never truncates a large branch",()=>{
  const make=(n,id)=>live(Array.from({length:n},(_,i)=>node("MEM-EXAMPLE-RULE-"+i,"DECISION",id,"Other")));
  const sizes=[1,10,100].map(n=>Buffer.byteLength(JSON.stringify(around(read(make(n,"ENT-OTHER"),"quotation")))));
  assert.equal(new Set(sizes).size,1);
  const large=around(read(make(96,"ENT-QUOTE"),"quotation"));
  assert.equal(large.status,"NEEDS_DISCOVERY");
  assert.equal(large.rules,undefined);
  assert.equal(large.overflow,true);
});

test("Memory M4 installed owner can recover an existing rule without publishing it or trusting stale evidence",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"owner-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  function run(args,code=0,input) {
    const p=spawnSync(process.execPath,args,{cwd,encoding:"utf8",input:input?JSON.stringify(input):undefined});
    assert.equal(p.status,code,p.stderr+p.stdout.slice(0,350));
    return p.stdout;
  }
  run([join(root,"scripts/vydykhai.mjs"),"install",cwd]);
  const cli=(args,...rest)=>JSON.parse(run(["scripts/vydykhai.mjs",...args],...rest));
  const g=live(), file=join(cwd,"graph.md"), draft=join(cwd,"draft.md");
  writeFileSync(file,g);
  const doctor=name=>["doctor","--offline","--graph",name,"--json"];
  const check=cli([...doctor(file),"--mode","review"],2);
  assert.equal(check.ok,true);
  assert.equal(check.memoryHealth.status,"REVIEW_BRANCH");
  assert.equal(check.memoryReview.total,23);
  const plan=cli(["adoption-plan","--graph",file,"--json"],2);
  assert.equal(plan.memoryReview.status,"REVIEW_BRANCH");
  assert.equal(plan.memoryReview.total,23);
  const args=["memory-recall","--audit","--graph",file,"--candidate",draft];
  assert.equal(cli(args,1,{...repair(g),graphSha256:"a".repeat(64)}).code,"STALE_GRAPH");
  assert.ok(!existsSync(draft));
  const output=cli(args,0,repair(g));
  assert.equal(output.status,"DRAFT_ONLY");
  assert.equal(output.candidate,undefined);
  assert.equal(sha256(readFileSync(draft,"utf8")),output.candidateSha256);
  cli(args,1,repair(g));
  assert.equal(readFileSync(file,"utf8"),g);
  assert.equal(cli(doctor(draft)).memoryHealth.status,"PROBES_MATCH");
  const checkDraft=["memory-recall","--audit","--graph",file,"--against",draft];
  assert.equal(cli(checkDraft,0,{ranges:fixtureRanges}).status,"READY_FOR_REVIEW");
  assert.equal(cli(checkDraft,2,{ranges:fixtureRanges.slice(1)}).inventoryKey,undefined);
  const map=cli(["memory-recall","--map","--graph",draft,"--request",symptom]);
  assert.ok(map.rules.includes("MEM-RATE"));
  writeFileSync(join(cwd,"rule.ts"),"original");
  const focus=cli(["work","--focus"],0,{graph:"draft.md",request:symptom,targets:["rule.ts"]});
  assert.match(JSON.stringify(focus.focus),/saved cents including zero/);
  writeFileSync(join(cwd,"state.md"),healthyState);
  writeFileSync(join(cwd,"outbox.md"),"");
  const guard=cli(["guard-check","--mode","checkpoints","--state","state.md","--graph",draft,"--outbox","outbox.md","--json"]);
  assert.equal(guard.memoryHealth.status,"PROBES_MATCH");
});

test("Next compares rejected trials, earlier routes and events even outside all probes",async()=>{
  const {compareInventory}=await import("../scripts/memory-review.mjs");
  const add=(g,row)=>g.replace("## Pending Memory Events",row+"\n## Pending Memory Events");
  const trial="| rejected trial | r1 | ENT-OTHER | none | EVIDENCE_ONLY | counterexample | receipt |";
  const original=add(fixed(),trial), ranges=[...fixtureRanges,["rejected trial","r1"]];
  const compare=(a,b)=>compareInventory(a,b,{ranges});
  assert.deepEqual(validate(original),[]);
  assert.equal(compare(original,original).status,"READY_FOR_REVIEW");
  assert.equal(compareInventory(original,original,{ranges:[]}).status,"BLOCKED");
  assert.equal(compareInventory(original,original,{ranges:fixtureRanges}).issues[0].reason,"UNCHECKED_SOURCE");
  const loss=compare(original,fixed());
  assert.deepEqual(loss.issues.map(x=>x.reason),["MISSING_SOURCE","LOST_HISTORY"]);
  assert.doesNotMatch(JSON.stringify(loss),/rejected trial|counterexample/);
  const revised=original.replace("ENT-OTHER | serves | ENT-GOAL","ENT-OTHER | part-of | ENT-GOAL");
  assert.equal(compare(original,revised).issues[0].reason,"LOST_ROUTE");
  assert.equal(compare(original,original.replace("EVIDENCE_ONLY | counterexample","PARTIAL | counterexample")).status,"NEEDS_DISCOVERY");
  const event=original.replace("## Live Retrieval Probes","| E1 | trigger | note | ENT-QUOTE | NONE | REFINE | source | INTEGRATED |\n## Live Retrieval Probes");
  assert.equal(compare(event,original).issues[0].reason,"LOST_EVENT");
});

test("Next a mapped owner resolves a cold task across aliases without reading private paths",async()=>{
  const {focusWork}=await import("../scripts/work-focus.mjs");
  const file="private/quote/rule.ts", files={[file]:"public example"};
  const request="почему снова забыли прежний выбор", input={request,targets:[file]};
  const result=focusWork(input,files,fixed());
  assert.equal(result.impact.mappedEntry,"ENT-QUOTE");
  assert.match(JSON.stringify(result.focus),/rounded cents/);
  assert.equal(result.focus.request,request);
  assert.equal(focusWork(input,files,fixed().replace("private/inventory/","private/quote/")).reason,"CHECK_ENTRY");
  assert.equal(focusWork({...input,targets:["private/quote2/x.ts"]},{"private/quote2/x.ts":"x"},fixed()).impact.gap,"NO_ANCHOR_MATCH");
  assert.equal(focusWork(input,files).focus.decisions,undefined);
});
