import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {graph,fixtureRanges,node} from "./adoption-fixture.mjs";
import {deriveMemoryRoute,parseSnapshot} from "../scripts/memory-route.mjs";
import {draftChanges} from "../scripts/memory-change.mjs";
import {knowledge,memoryHealth,compareInventory} from "../scripts/memory-review.mjs";
import {sha256} from "../scripts/memory-brief.mjs";
import {validateMemoryGraph} from "../scripts/vydykhai.mjs";

const manifest=JSON.parse(readFileSync(new URL("../vydykhai.json",import.meta.url)));
const validate=g=>validateMemoryGraph(g,manifest,{inspectionOnly:true});
const fact={about:"quotation",when:"partner export",apply:"Write an explicit zero",because:"The partner distinguishes absence",
  verify:"Compare zero and omitted input",source:["rejected experiment","r3"]};
const probes=[
  ["CURRENT","quotation","MEM-RATE"],["NEXT","inventory","MEM-GOAL"],
  ["CROSS_DOMAIN","supplier offer","MEM-DOWNSTREAM"],["PRIOR_MISS","invoice projection","MEM-DOWNSTREAM"]
].map(([slot,request,id])=>({slot,request,required:[id],source:"control",
  ...(slot==="CROSS_DOMAIN"?{transfers:[["ENT-QUOTE","ENT-DATA","ENT-DOWNSTREAM"]]}:{})}));
const draft=(g,changes,more)=>draftChanges(g,{graphSha256:sha256(g),changes,...more},validate);

test("Continuity builds and replays one draft with links and executable baselines, preserving the original",()=>{
  const g=graph(), change={...fact,links:[["quotation","depends-on","inventory","partner catalogue"]]};
  const a=draft(g,[change],{probes});
  assert.equal(a.status,"DRAFT_ONLY",a.code);
  assert.equal(a.links,1);
  assert.equal(a.bound,4);
  assert.equal(a.health,"PROBES_MATCH");
  assert.deepEqual(validate(a.candidate),[]);
  assert.equal(parseSnapshot(a.candidate).nodes.length,5);
  assert.equal(draft(a.candidate,[change],{probes}).status,"NO_CHANGE");
  assert.equal(draft(a.candidate,[],{probes:probes.map(p=>({...p,request:"other"}))}).code,"RETAIN_PROBE");
  const b=draft(a.candidate,[{...change,previous:fact.apply,apply:"Omit the field",source:["decision","r4"]}]);
  assert.equal(b.status,"DRAFT_ONLY",b.code);
  assert.deepEqual(b.ids,a.ids);
  assert.equal(b.added,0);
  assert.equal(b.links,0);
  assert.match(b.candidate,/rejected experiment/);
  const ranges=[...fixtureRanges,fact.source,["decision","r4"]];
  const expectations=[[fact.when,"ENT-QUOTE","Omit the field",fact.verify]];
  const ok=compareInventory(g,b.candidate,{ranges,expectations});
  assert.equal(ok.status,"READY_FOR_REVIEW");
  assert.equal(ok.semanticTruth,"NOT_VERIFIED");
  const falsehood=b.candidate.replace("Omit the field","Always send one");
  assert.deepEqual(validate(falsehood),[]);
  assert.equal(memoryHealth(falsehood).status,"PROBES_MATCH");
  assert.equal(compareInventory(g,falsehood,{ranges,expectations}).issues[0].reason,"CHECK_MEANING");
  assert.equal(draftChanges(b.candidate,{graphSha256:sha256(g),changes:[change]},validate).code,"STALE_GRAPH");
});

test("Continuity leaves ambiguous, conflicting, malformed and protected facts with the owner",()=>{
  const g=graph(), a=draft(g,[fact]);
  for (const change of [{apply:"other"},{about:"other"},{source:["token=unsafe","r1"]},
    {because:"bad\n- About: ENT-OTHER"},{when:"other phrase"},{extra:"silent"},
    {links:[["quotation","produces","accepted quotation record","different"]]},
    {links:[["inventory","consumes","accepted quotation record","outside"]]}]) {
    const report=draft(a.candidate,[{...fact,...change}]);
    assert.equal(report.status,"BLOCKED",JSON.stringify(change));
    assert.equal(report.candidate,undefined);
    assert.doesNotMatch(JSON.stringify(report),/token=unsafe/);
  }
  assert.equal(draft(g,[fact,fact]).code,"RECONCILE_INPUTS");
  assert.equal(draft(g,[fact,{...fact,about:"supplier offer",when:"another phrase"}]).code,"RECONCILE_INPUTS");
  assert.equal(draft(g,[fact,{...fact,when:"different phrase",apply:"omit",scope:fact.when}]).code,"RECONCILE_INPUTS");
  const pair=draft(g,[fact,{...fact,when:"other recipient",apply:"report quantity"}]);
  assert.equal(pair.added,2);
  assert.equal(draft(a.candidate,[{...fact,apply:"new",previous:fact.apply}]).code,"CONFIRM_REVISION");
  assert.equal(draft(g,[{...fact,when:"next consumer"}]).code,"AMBIGUOUS_RULE");
  assert.equal(draft(g,[],{probes:[{...probes[0],required:["MEM-MISSING"]}]}).code,"REPLAY_FAILED");
  const corrupt=g.replace("Declared nodes: 4","Declared nodes: 99");
  assert.equal(draft(corrupt,[fact]).code,"CHECK_GRAPH_AND_CHANGES");
  assert.ok(draft(g.replaceAll("\n","\r\n"),[fact]).candidate.includes("\r\n"));
});

test("Continuity isolates irrelevant growth, holds a crowded branch instead of dropping facts",()=>{
  const read=(n,anchor)=>{
    const g=graph(Array.from({length:n},(_,i)=>node("MEM-SIDE-"+i,"DECISION",anchor,"unrelated "+i)));
    return knowledge(deriveMemoryRoute(g,"quotation",{impact:true}));
  };
  const views=[1,10,100].map(n=>read(n,"ENT-OTHER"));
  assert.ok(views.every(v=>v.decisions?.some(d=>d.id==="MEM-RATE")));
  assert.equal(new Set(views.map(v=>Buffer.byteLength(JSON.stringify(v)))).size,1);
  const full=read(100,"ENT-QUOTE");
  assert.equal(full.status,"NEEDS_DISCOVERY");
  assert.equal(full.decisions,undefined);
});

test("Continuity installed CLI writes only a new private copy, then reads either decision from a mapped file",t=>{
  const cwd=mkdtempSync(join(tmpdir(),"continuity-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const run=(args,code=0,input)=>{
    const p=spawnSync(process.execPath,args,{cwd,encoding:"utf8",input:input?JSON.stringify(input):undefined});
    assert.equal(p.status,code,p.stderr+p.stdout.slice(0,350));
    return p.stdout;
  };
  run([new URL("../scripts/vydykhai.mjs",import.meta.url).pathname,"install",cwd]);
  const cli=(args,...rest)=>JSON.parse(run(["scripts/vydykhai.mjs",...args],...rest));
  const map=(name,target="private/quote/not-opened.ts",request="a strange symptom")=>
    ["memory-recall","--map","--graph",name,"--request",request,"--target",target];
  writeFileSync(join(cwd,"g.md"),graph());
  const view=cli(map("g.md"));
  assert.equal(view.status,"RECALL_CANDIDATE");
  assert.equal(cli(map("g.md","other.ts"),2).reason,"CONFIRM_ENTRY");
  assert.equal(cli(map("g.md","private/inventory/x.ts","quotation"),2).reason,"CONFIRM_ENTRY");
  const base=["memory-recall","--audit","--graph","g.md","--candidate"];
  for (const [i,apply] of [fact.apply,"Omit zero"].entries()) {
    const name="draft"+i+".md",input={graphSha256:view.graphSha256,changes:[{...fact,apply}]};
    const out=cli([...base,name],0,input);
    assert.equal(out.status,"DRAFT_ONLY");
    assert.equal(out.candidate,undefined);
    const fresh=cli(map(name));
    assert.ok(fresh.decisions.some(d=>d.apply===apply && d.verify===fact.verify && d.when===fact.when && d.about.includes("ENT-QUOTE")));
    assert.ok(Buffer.byteLength(JSON.stringify(fresh))<=4096);
    cli([...base,name],1,input);
    const no=cli(["memory-recall","--audit","--graph",name,"--candidate","extra.md"],0,
      {...input,graphSha256:fresh.graphSha256});
    assert.equal(no.status,"NO_CHANGE");
    assert.ok(!existsSync(join(cwd,"extra.md")));
  }
  assert.equal(readFileSync(join(cwd,"g.md"),"utf8"),graph());
});
