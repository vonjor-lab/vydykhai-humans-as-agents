import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync,realpathSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {fixtureRanges} from "./adoption-fixture.mjs";
import {graph,node,healthyState} from "./adoption-fixture.mjs";
import {verifyAdoptionUse, assessTransition} from "../scripts/adoption-step.mjs";
import {assessCapabilityReadiness, assessUpdateAcceptance, resourceCoverageBinding} from "../scripts/adoption-plan.mjs";
import {compareInventory} from "../scripts/memory-review.mjs";
import {auditMemory} from "../scripts/memory-route.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const manifest=JSON.parse(readFileSync(join(root,"vydykhai.json")));
const options={requireTeamSync:true,requireScenarioProof:true,requireSharedGraph:true};
const scope="quotes", area="billing", transfer=["ENT-QUOTE","ENT-DATA","ENT-DOWNSTREAM"];
const pointer=node("MEM-READ","POINTER","ENT-QUOTE","Ask owner",{
  "Protected pointer (POINTER only)":"owner | vault:fake-reader | staging read | check role | receipt:demo | recheck on return"});

const missingEdge=graph().replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL");
function sample(){
  const ids=["code-map","module-map","module-contracts","graph-routes","verification"];
  const bindings=Object.fromEntries(ids.map(k=>[k,k+"@7"]));
  const artifacts=[{id:"graph-routes",revision:bindings["graph-routes"]}];
  const d={scope,trigger:"update",bindings,
    checks:ids.map(id=>({id,status:"VERIFIED",source:"fixture:"+id,binding:bindings[id],checkedBinding:bindings[id]})),
    architecture:{project:scope,scope,inventory:{source:"service-map:7",areas:[area]},source:"module-map:7",
      reviewedBy:"reviewer",review:"coverage:7",coverage:[
        {area,access:"AVAILABLE",modularity:"ENCAPSULATED",documentation:"CURRENT",evidence:"map:7"}]},
    teamSync:{scope,registrySource:"registry:7",artifacts:artifacts.map(x=>({...x,source:"graph:7"})),
      participants:[{id:"worker",sourceRange:"events:7",artifacts:["graph-routes"]}],
      receipts:[{participant:"worker",contribution:{sourceRange:"events:7",disposition:"NO_CHANGE",artifacts,evidence:"check:7"},
        readback:{artifacts,evidence:"worker:7",retrieval:"query:7",application:"result:7"}}]},
    transition:{probes:[{area,source:"invoice.test@7",request:"quotation",required:["MEM-RATE"],
      transfers:[transfer],access:[],noAccess:"offline fixture:7"}]}};
  d.checks[3].scenarioProof={scope,binding:bindings["graph-routes"],outcomeInventory:"goals:7",
    technicalHandoffs:"invoice:7",forwardRecall:"query:1",reverseImpact:"query:2"};
  d.accepted={status:"ACCEPTED",acceptedBy:"reviewer",relevantKey:assessCapabilityReadiness(d,options).relevantKey,
    routeProof:Object.fromEntries(["moduleFound","contextDelivered","retainedAndNewAcceptance","documentationUpdated",
      "semanticIntegration","nextRetrieval"].map(k=>[k,"proof:"+k]))};
  return d;
}
const reviewedGraph=(extra=[])=>graph(extra)
  .replace("CURRENT | fixture | declared route","CURRENT | quotation | check MEM-RATE !ENT-OTHER")
  .replace("NEXT | fixture | declared route","NEXT | inventory | check MEM-GOAL !MEM-RATE")
  .replace("CROSS_DOMAIN | fixture | declared route","CROSS_DOMAIN | supplier offer | check ENT-QUOTE>ENT-DATA>ENT-DOWNSTREAM MEM-DOWNSTREAM")
  .replace("PRIOR_MISS | fixture | declared route","PRIOR_MISS | adjust quotation | check MEM-RATE");
const inventory=compareInventory(reviewedGraph(),reviewedGraph(),{ranges:fixtureRanges});
const protectedGraph=reviewedGraph([pointer]).replaceAll("check MEM-RATE","check MEM-READ MEM-RATE")
  .replace(">ENT-DOWNSTREAM MEM-DOWNSTREAM",">ENT-DOWNSTREAM MEM-DOWNSTREAM MEM-READ");
function assess(d,g=reviewedGraph()){
  return assessTransition({requirements:manifest.adoptionRequirements,capabilityReadiness:assessCapabilityReadiness(d,options)},
    d,undefined,{graph:g,audit:auditMemory,integrity:true});
}
test("a missing receiver, forgotten condition or missing access cannot hide in a complete map",()=>{
  const d=sample();
  const gap=assess(d,missingEdge);
  assert.deepEqual(gap.findings[0].broken,[transfer]);
  assert.equal(gap.action,"ASSIGN_MAINTENANCE");
  d.owner={id:"worker",scope,status:"WORKING"};
  assert.equal(assess(d,missingEdge).action,"REUSE_OWNER");
  d.repairAttemptedFor=gap.defectKey;
  assert.equal(assess(d,missingEdge).action,"WAIT_CHECKPOINT");
  delete d.repairAttemptedFor;
  d.owner.status="RETURNED";
  assert.equal(assess(d).action,"REVIEW_MAINTENANCE_RETURN");
  delete d.owner;
  const [p]=d.transition.probes;
  p.required.push("MEM-EXCEPTION");
  assert.deepEqual(assess(d).findings[0].missing,["MEM-EXCEPTION"]);
  p.required.pop(); p.access=["ENT-QUOTE"]; delete p.noAccess;
  const missing=assess(d);
  assert.equal(missing.findings[0].accessReview[0].state,"MISSING_POINTER");
  const check=assess(d,protectedGraph);
  assert.equal(check.action,"VERIFY_ACCESS");
  assert.ok(!JSON.stringify(check).includes("fake-reader"));
  d.transition.access=[{key:check.reviewKey,anchor:"ENT-QUOTE",status:"RECHECKED",owner:"administrator",evidence:"receipt:8"}];
  assert.equal(assess(d,protectedGraph).action,"INDEPENDENT_REVIEW");
  assert.equal(assess(d,protectedGraph.replace("MEM-READ MEM-RATE","MEM-RATE")).action,"VERIFY_ACCESS");
  assert.equal(assess(d,protectedGraph.replace("revision-2","revision-3")).action,"VERIFY_ACCESS");
  const mixed=assess(d,protectedGraph.replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL"));
  assert.equal(mixed.action,"ASSIGN_MAINTENANCE");
  assert.ok(!mixed.executionAuthorized);
});
test("cannot omit an inventory area or use stale review, a self-review or a synthetic observation",()=>{
  const d=sample(), t=d.transition;
  assert.equal(assess(d,graph()).reason,"REVIEW_MEMORY_BRANCH");
  const [p]=t.probes;
  p.area="unknown";assert.equal(assess(d).action,"INVENTORY_ROUTES");p.area=area;
  delete p.noAccess;assert.equal(assess(d).action,"INVENTORY_ROUTES");p.noAccess="local:1";
  t.probes=Array.from({length:33},(_,i)=>({...p,source:"test:"+i}));
  t.probes[32].required=["MEM-MISSING"];
  assert.equal(assess(d).findings[0].index,32);
  t.probes=[p];
  const key=assess(d).reviewKey;
  t.review={key,author:"reviewer",reader:"reviewer",forward:"case:1",reverse:"case:2",neighbour:"case:3"};
  assert.equal(assess(d).action,"INDEPENDENT_REVIEW");
  t.review.author="writer";
  assert.equal(assess(d).action,"REVIEW_MEMORY_INVENTORY");
  t.review.inventory={key:inventory.inventoryKey,rows:23,evidence:"independent:1"};
  t.use={key,work:"task:8",kind:"LAB",application:"result:8",verification:"check:8",continuation:"next:9",result:"PASS",tokens:56,elapsedMs:300};
  assert.equal(assess(d).action,"OBSERVE_NEXT_USE");
  t.use.kind="REAL";t.use.result="FAIL";
  assert.equal(assess(d).reason,"REVIEW_OBSERVED_FAILURE");
  t.use.result="PASS";
  assert.equal(assess(d).action,"READ_ACCEPTED_STATE");
  p.source="test:9";assert.equal(assess(d).action,"INDEPENDENT_REVIEW");
});
function receipt(plan,workspace,decision){
  const sources={delivery:["git@1"],workspace:["local@1"],storage:["database@1"],runtime:["worker@1"],runs:["job@1"],records:["ledger@1"]};
  const ids=assessUpdateAcceptance({}).checks.map(r=>r.id);
  const binding=id=>id==="work-hygiene"?resourceCoverageBinding(sources):"check:"+id;
  return {schema:"vydykhai.update-acceptance.v1",sourceRevision:plan.sourceRevision,version:plan.target.version,
    workspace,planId:plan.id,reviewKey:decision.reviewKey,stateSha256:decision.stateSha256,stateEvidence:"state:7",
    resourceSources:sources,currentBindings:Object.fromEntries(ids.map(id=>[id,binding(id)])),
    checks:ids.map(id=>({id,status:"CONFIRMED",owner:"manager",evidence:"receipt:"+id,binding:binding(id),
      ...(id==="work-hygiene"?{areas:Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,{status:"CHECKED",sources:v,evidence:"inventory:"+k}]))}:{})}))};
}

test("installed adoption-plan resumes after restart and binds closure to current State, graph, kit and use",async t=>{
  const dir=realpathSync(mkdtempSync(join(tmpdir(),"vdhi-transition-")));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const cli="scripts/vydykhai.mjs";
  const run=(source,args,code=0)=>{
    const p=spawnSync(process.execPath,[join(source,cli),...args],{cwd:dir,encoding:"utf8",timeout:20000});
    assert.equal(p.status,code,p.stderr||p.stdout.slice(-600));
    return p.stdout;
  };
  run(root,["install",dir]);
  const inspect=(args=[],code=2)=>JSON.parse(run(dir,["adoption-plan","--json",...args],code));
  const plan=inspect([],0);
  assert.equal(plan.transition.action,"READ_PROJECT_STATE");
  const d=sample();
  const put=(name,data)=>writeFileSync(join(dir,name),typeof data==="string"?data:JSON.stringify(data));
  const args=["--input","readiness.json","--graph","graph.md"];
  put("graph.md",missingEdge);
  put("readiness.json",d);
  assert.equal(inspect(args).transition.action,"ASSIGN_MAINTENANCE");
  d.owner={id:"owner",scope,status:"WAITING",checkpoint:"owner-return"};
  put("readiness.json",d);
  assert.equal(inspect(args).transition.action,"WAIT_OWNER");
  run(root,["update",dir,"--from",root]);
  assert.equal(inspect(args).transition.action,"WAIT_OWNER");
  delete d.owner;
  put("readiness.json",d);put("graph.md",reviewedGraph());
  const checked=inspect(args);
  assert.equal(checked.memoryReview.status,"PROBES_MATCH");
  const key=checked.transition.reviewKey;
  d.transition.review={key,author:"writer",reader:"reviewer",forward:"case:1",reverse:"case:2",neighbour:"case:3"};
  put("readiness.json",d);
  assert.equal(inspect(args).transition.action,"REVIEW_MEMORY_INVENTORY");
  d.transition.review.inventory={key:inventory.inventoryKey,rows:checked.memoryReview.total,evidence:"independent:1"};
  d.transition.use={key,kind:"REAL",work:"task:9",application:"result:9",verification:"check:9",continuation:"next:10",
    result:"PASS",elapsedMs:80,tokens:null,unmetered:"provider:limited"};
  const state=healthyState.replace("## Control Snapshot", "## Control Snapshot\nFramework: "+manifest.version+"\nCapability adoption: "+
    JSON.stringify({schemaVersion:1,scope,evidence:"state:7",status:"ACCEPTED",readiness:d}));
  put("state.md",state);
  const snapshot=["--state","state.md","--graph","graph.md"];
  const decision=inspect(snapshot).transition;
  assert.equal(decision.action,"RECONCILE_RECEIPT");
  const proof=receipt(plan,dir,decision);
  put("proof.json",proof);
  const final=[...snapshot,"--receipt","proof.json"];
  const declared=inspect(final).transition;
  assert.equal(declared.status,"DECLARED_COMPLETE");
  assert.equal(declared.action,"VERIFY_HOST_APPLICATION");
  assert.deepEqual(inspect(final).transition,declared);
  const event=(id,binding)=>({binding,id,inventoryKey:inventory.inventoryKey,rows:checked.memoryReview.total,kind:({"independent:1":"inventory","case:1":"forward","case:2":"reverse","case:3":"neighbour",
    "result:9":"application","check:9":"verification","next:10":"continuation"})[id],work:"task:9",
    attempt:"attempt:1",actor:id==="result:9"?"writer":id==="next:10"?"manager":"reviewer",owner:"manager",
    source:"LIVE",result:id==="next:10"?"WAIT":"PASS",readback:"verified:"+id});
  const verify=reader=>verifyAdoptionUse(declared,d.transition,reader);
  assert.equal((await verify()).status,"PENDING");
  for(const bad of [{actor:"writer"},{attempt:"other"},{source:"LAB"},{readback:""},{result:"FAIL"},{binding:"old"}]){
    assert.equal((await verify((id,key)=>({...event(id,key),...(id==="check:9"?bad:{})}))).status,"PENDING");
  }
  assert.equal((await verify(()=>{throw Error("offline")})).status,"PENDING");
  assert.equal((await verifyAdoptionUse(declared,{...d.transition,use:{...d.transition.use,work:"task:10"}},event)).status,"PENDING");
  assert.equal((await verify((id,key)=>({...event(id,key),readback:"same"}))).status,"PENDING");
  assert.equal((await verify((id,key)=>({...event(id,key),rows:0}))).status,"PENDING");
  assert.equal((await verify((id,key)=>({...event(id,key),inventoryKey:"old"}))).status,"PENDING");
  const closed={transition:await verify(event)};
  assert.equal(closed.transition.status,"ACCEPTED");
  assert.equal(closed.transition.executionAuthorized,false);
  assert.equal(closed.transition.assurance,"HOST_VERIFIED_APPLICATION");
  put("state.md",state.replace("event-7","event-8"));
  assert.equal(inspect(final).transition.action,"RECONCILE_RECEIPT");
  put("state.md",state);put("proof.json",{...proof,planId:"old-bundle"});
  assert.equal(inspect(final).transition.status,"PENDING");
  put("graph.md",missingEdge);
  assert.equal(inspect(final).transition.action,"ASSIGN_MAINTENANCE");
  put("docs/AGENTS_CORE.md","altered");
  assert.equal(inspect(final).transition.action,"RESTORE_INSTALLATION");
});
