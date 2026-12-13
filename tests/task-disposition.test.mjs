import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { evaluateTaskDisposition, evaluateWorkRouting, guideTask } from "../scripts/task-continuity.mjs";
import { runContextTransition } from "../scripts/context-run.mjs";
import { fixture } from "./context-fixture.mjs";
import { assignment, dispositionFixture } from "./assignment-fixture.mjs";
import { evaluateProductionContinuation, readProductionContinuation, evaluateLeaseActivity, readLeaseActivityScope } from "../scripts/vydykhai.mjs";
const receipt = dispositionFixture;
const repairReceipt = () => {
  const r=dispositionFixture();
  r.budget.bounds=Object.fromEntries(["tokens","readBytes","commands","ms"].map(k=>[k,{limit:30,spent:15,next:10}]));
  return r;
};
const unsuccessful = id => ({id,checks:[{check:"check",expected:"shown",actual:"hidden-"+id}],hypothesis:"different-"+id,evidence:"original-"+id,outcome:"failed",escalated:false});
const received = r => ({...r.review.dispatch,work:r.work,revision:r.revision,candidate:r.candidate,
  status:"RECEIVED",evidence:"reviewer's observed intake"});

test("review custody from a clean participant clone: publication, receipt and verdict remain separate",async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"review-custody-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const cli=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
  const author=path.join(dir,"author"), receiver=path.join(dir,"receiver");
  await mkdir(author);await mkdir(author+"-home");await mkdir(receiver+"-home");
  const run=(cmd,args,cwd,code=0)=>{
    const home=(cwd===author?author:receiver)+"-home";
    const env={PATH:process.env.PATH,HOME:home,USERPROFILE:home,CODEX_HOME:path.join(home,".codex"),GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:path.join(home,".gitconfig")};
    const p=spawnSync(cmd,args,{cwd,env,encoding:"utf8"});assert.equal(p.status,code,p.stderr||p.stdout);return p.stdout;
  };
  const commit=(cwd,msg)=>run("git",["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-qm",msg],cwd);
  const read=(cwd,ref)=>run("git",["rev-parse","--verify",ref],cwd).trim();
  run("git",["init","-q"],author);
  run(process.execPath,[cli,"install",author],author);
  await writeFile(path.join(author,"result.txt"),"accepted scope\n");
  run("git",["add","."],author);commit(author,"candidate content");
  const input=path.join(receiver,"task.json"), observation=path.join(receiver,"observed.json");
  const r=receipt();r.review.dispatch={actor:"reviewer",receipt:r.review.verdict.id};
  r.action="accept";r.acceptanceEvidence="accepted proof";r.review.verdict.decision="ACCEPT";
  r.revision=read(author,"HEAD");r.candidate=read(author,"HEAD:result.txt");r.assignment=assignment(r);
  delete r.review.verdict;delete r.review.application;
  r.review.reviewReadback=received(r); // A sender's entry is not the independent observation.
  await writeFile(path.join(author,"task.json"),JSON.stringify(r));
  run("git",["add","task.json"],author);commit(author,"publish review target");
  run("git",["clone","-q","--no-local",author,receiver],dir);
  const assess=(cwd,code,...extra)=>JSON.parse(run(process.execPath,[path.join(cwd,"scripts","vydykhai.mjs"),"action-receipt","--input","task.json",...extra],cwd,code));
  assert.equal(assess(receiver,2).ownerNext,"RECONCILE_REVIEW_DELIVERY");
  const target=JSON.parse(await readFile(input,"utf8"));
  assert.equal(read(receiver,target.revision+":result.txt"),target.candidate);
  await writeFile(observation,JSON.stringify(received(target)));
  const waiting=assess(receiver,2,"--receipt",observation);
  assert.equal(waiting.ownerNext,"AWAIT_REVIEW_RETURN");assert.equal(waiting.productAccepted,false);
  const {work,revision,candidate,plan,ledger}=target;
  await writeFile(path.join(receiver,"verdict.json"),JSON.stringify({work,revision,candidate,plan,ledger,
    reviewer:target.review.dispatch.actor,id:target.review.dispatch.receipt,decision:"ACCEPT",evidence:"reviewed result.txt"}));
  run("git",["add","verdict.json"],receiver);commit(receiver,"record exact verdict");
  run("git",["fetch","-q",receiver,"HEAD"],author);run("git",["merge","--ff-only","FETCH_HEAD"],author);
  const current=JSON.parse(await readFile(path.join(author,"task.json"),"utf8"));
  current.review.verdict=JSON.parse(await readFile(path.join(author,"verdict.json"),"utf8"));
  current.review.application={verdict:current.review.verdict.id,owner:current.owner,evidence:"applied shared verdict"};
  await writeFile(path.join(author,"task.json"),JSON.stringify(current));
  assert.equal(assess(author,0).productAccepted,true);
});

test("bound review remains with the expected reviewer; only its current Return can be applied",()=>{
  const r=receipt();r.action="accept";r.acceptanceEvidence="accepted proof";r.review.verdict.decision="ACCEPT";
  r.review.dispatch={actor:"reviewer",receipt:r.review.verdict.id};
  assert.equal(evaluateTaskDisposition(r).productAccepted,true);
  const fresh=structuredClone(r);
  for(const delta of [{reviewer:"other"},{id:"foreign"},{candidate:"old"},{revision:"old"},{evidence:""}]){
    r.review.verdict={...fresh.review.verdict,...delta};
    const out=evaluateTaskDisposition(r);assert.equal(out.productAccepted,false);assert.equal(out.ownerNext,"RECONCILE_REVIEW_DELIVERY");
    assert.equal(evaluateTaskDisposition(r,received(r)).ownerNext,"RETURN_REVIEW_GAP");
  }
  delete r.review.application;r.review.verdict=fresh.review.verdict;
  assert.equal(evaluateTaskDisposition(r).ownerNext,"APPLY_REVIEW_RETURN");
  delete r.review.verdict;
  const ack=received(r);
  for (const proof of [undefined, {...ack,status:"SENT"}, {...ack,evidence:""}, {...ack,work:"foreign"},
    {...ack,revision:"old"}, {...ack,candidate:"other"}, {...ack,receipt:"prior"}, {...ack,actor:r.owner}]) {
    const pending=evaluateTaskDisposition({...r,review:{...r.review,reviewReadback:ack}},proof);
    assert.equal(pending.ownerNext,"RECONCILE_REVIEW_DELIVERY");
    assert.equal(pending.replayAuthorized,false);assert.equal(pending.productAccepted,false);
  }
  const wait=evaluateTaskDisposition(r,ack);assert.equal(wait.ownerNext,"AWAIT_REVIEW_RETURN");
  assert.deepEqual(wait.dispatch,r.review.dispatch);assert.equal(wait.productAccepted,false);
  assert.equal(wait.waitArgs,undefined);
  r.review.dispatch.actor=r.authors[0];assert.equal(evaluateTaskDisposition(r).ownerNext,undefined);
});

const preparationRoute = r => ({boundary:"work-routing",work:r.work,revision:r.revision,
  orchestrator:"manager",actor:r.owner,operation:"lookup",evidenceNeed:"named-fact",
  purpose:"Recover the accepted dependency version",source:"release-index",
  expectedOutput:"Version and original locator",question:"Which version was accepted?",
  stopWhen:"The accepted entry is found or the index cannot answer",
  preparation:{gap:"fact",readOnly:true,affectedOperation:"verify dependency",
    retained:"existing candidate",parent:{work:r.work,revision:r.revision,owner:r.owner,
      authority:r.authority,evidence:"accepted lease",sources:["release-index"]}}});
const factualDelta = {fact:"Version 2 is accepted",source:"release-index",locator:"release-index.md:12"};
const enrollPreparation = r => {
  const lookup=preparationRoute(r);
  r.routingRequired=true;
  r.routing={...lookup,operation:"implement",evidenceNeed:"ready",purpose:"Complete the assignment"};
  delete r.routing.preparation;
  r.assignment.preparationSources=["release-index"];
  r.assignment.preparationEvidence=lookup;
  return lookup;
};

test("scoped preparation stays with the parent worker and a sourced delta unblocks the existing route", () => {
  const r=receipt(), evidence=enrollPreparation(r);
  r.review={required:false,triggers:[],basis:"ordinary execution"};
  const lookup=evaluateWorkRouting(evidence);
  assert.equal(lookup.route,"WORKER_PREPARATION");
  assert.equal(lookup.status,"PASS");
  assert.equal(lookup.executionProven,false);
  assert.equal(lookup.replayAuthorized,false);
  assert.match(evaluateTaskDisposition(r).reason,/complete the scoped lookup/);
  evidence.preparation.delta=factualDelta;
  const result=evaluateTaskDisposition(r);
  assert.equal(result.status,"PASS");
  assert.equal(result.productAccepted,false);
});

test("material gaps and mismatched custody or source cannot use worker preparation", () => {
  const r=receipt(); enrollPreparation(r);
  for (const gap of ["boundary","contract","conflict","safety","authority"]) {
    const route=preparationRoute(r); route.preparation.gap=gap;
    const out=evaluateWorkRouting(route);
    assert.equal(out.status,"HELD",gap);
    assert.equal(out.route,"OWNER_DECISION",gap);
  }
  for (const mutate of [p=>p.parent.work="other",p=>p.parent.owner="helper",
    p=>p.parent.revision="old",p=>p.parent.authority="old",p=>p.parent.sources=["private"],
    p=>p.readOnly=false,p=>p.delta={...factualDelta,source:"private"},p=>delete p.delta.locator]) {
    const evidence=r.assignment.preparationEvidence=preparationRoute(r);
    evidence.preparation.delta={...factualDelta};
    mutate(evidence.preparation);
    assert.notEqual(evaluateTaskDisposition(r).status,"PASS",mutate.toString());
  }
  const evidence=r.assignment.preparationEvidence=preparationRoute(r);
  evidence.source="private";
  evidence.preparation.parent.sources=["private"];
  evidence.preparation.delta={...factualDelta,source:"private"};
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
  delete r.assignment.preparationSources;
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
});

test("preparation cannot reset no-progress history or act as final independent acceptance", () => {
  const r=repairReceipt(), evidence=enrollPreparation(r);
  evidence.preparation.delta=factualDelta;
  r.attempts=[unsuccessful("one"),unsuccessful("two")];
  assert.match(evaluateTaskDisposition(r).reason,/outcome stagnation/);
  r.next.reframe=reframeFor(r);
  delete r.review.dispatch;
  assert.match(evaluateTaskDisposition(r).reason,/independent verdict/);
});

const reframeFor = r => ({evidence:"existing-brief/reframe",outcome:"remaining DOD",preserved:"accepted candidate",
  change:"repair the consumer boundary, not another producer rewrite",attemptIds:r.attempts.filter(a=>a.outcome==="failed").map(a=>a.id),check:r.next.check});

test("operational repair: different failures without outcome progress need one existing-brief reframe", () => {
  const r=repairReceipt();r.attempts=[unsuccessful("one"),unsuccessful("two")];
  const out=evaluateTaskDisposition(r);
  assert.equal(out.status,"UNVERIFIED");assert.match(out.reason,/outcome stagnation/);
  r.next.reframe=reframeFor(r);
  assert.equal(evaluateTaskDisposition(r).status,"PASS");
  assert.equal(evaluateTaskDisposition(r).productAccepted,false);
});

test("operational repair: reframe cannot omit a failure or change its discriminating check", () => {
  const r=repairReceipt();r.attempts=[unsuccessful("one"),unsuccessful("two")];r.next.reframe=reframeFor(r);
  r.next.reframe.attemptIds=["two"];
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
  r.next.reframe=reframeFor(r);r.next.reframe.check="another-check";
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
});

test("operational repair: a verified DOD criterion is progress, not whole-product acceptance", () => {
  const r=repairReceipt();r.attempts=[unsuccessful("one"),{...unsuccessful("two"),progressEvidence:"accepted-DOD-criterion-saved-and-reopened"}];
  assert.equal(evaluateTaskDisposition(r).status,"PASS");
  assert.equal(evaluateTaskDisposition(r).productAccepted,false);
  r.attempts[1].progressEvidence="";
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
});

test("operational repair: a success label alone cannot erase unresolved outcome stagnation", () => {
  const r=repairReceipt();r.maxAttempts=4;
  r.attempts=[unsuccessful("one"),{...unsuccessful("local"),outcome:"succeeded"},unsuccessful("two")];
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
});

test("operational repair: reframe neither clears unknown effects nor renews the task allowance", () => {
  const r=repairReceipt();r.attempts=[unsuccessful("one"),unsuccessful("two")];r.next.reframe=reframeFor(r);
  r.effects="UNKNOWN";
  assert.equal(evaluateTaskDisposition(r).status,"OUTCOME_UNKNOWN");
  r.effects="RECONCILED";r.budget.spent=950;
  assert.equal(evaluateTaskDisposition(r).status,"HELD");
});
test("disposition needs current independent verdict and its application, not dispatch", () => {
  assert.equal(evaluateTaskDisposition(receipt()).status,"PASS");
  for (const mutate of [r=>delete r.review.verdict, r=>delete r.review.application,
    r=>r.review.verdict.plan="old",r=>r.review.verdict.reviewer="worker",
    r=>r.review.required=false,r=>r.review.verdict.check="other"]) {
    const r=repairReceipt(); mutate(r); assert.notEqual(evaluateTaskDisposition(r).status,"PASS");
  }
});
test("review cannot refill budget, repeat a failed approach or upgrade an environment failure", () => {
  const r=repairReceipt(); r.budget.spent=900;
  assert.equal(evaluateTaskDisposition(r).status,"HELD");
  r.budget.spent=10; r.attempts=[{...unsuccessful("one"),hypothesis:"changed"}];
  assert.equal(evaluateTaskDisposition(r).status,"HELD");
  r.next.hypothesis="different"; r.next.escalated=true; r.cause="environment";
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
  r.cause="capability"; assert.equal(evaluateTaskDisposition(r).status,"PASS");
  r.maxAttempts=1; assert.equal(evaluateTaskDisposition(r).status,"HELD");
  r.owner="fresh-chat"; assert.notEqual(evaluateTaskDisposition(r).status,"PASS");
});
test("pause and unknown effects hold; hard halt needs no reviewer", () => {
  const r=receipt(); r.pause="ACTIVE";
  r.assignment.directions[0].kind="PAUSE";
  assert.equal(evaluateTaskDisposition(r).status,"HELD");
  r.effects="UNKNOWN"; assert.equal(evaluateTaskDisposition(r).status,"OUTCOME_UNKNOWN");
  r.action="halt"; delete r.review;
  assert.equal(evaluateTaskDisposition(r).status,"HELD");
  assert.equal(evaluateTaskDisposition(r).productAccepted,false);
});
test("unknown attempt retains reconciliation precedence over missing route", () => {
  const r=receipt();r.routingRequired=true;
  r.attempts=[{id:"unknown",hypothesis:"hypothesis",evidence:"partial",outcome:"unknown",escalated:false}];
  assert.equal(evaluateTaskDisposition(r).status,"OUTCOME_UNKNOWN");
});
test("delivered consultation is not product acceptance; success needs product proof", () => {
  const r=receipt(); r.action="handoff"; r.review.verdict.decision="CONSULT"; r.review.verdict.reason="scope decision";
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
  r.handoff={retained:"artifact",alternatives:"options",decisionNeeded:"scope",resumeWhen:"decision",delivered:"receipt"};
  assert.equal(evaluateTaskDisposition(r).status,"PASS");
  assert.equal(evaluateTaskDisposition(r).productAccepted,false);
  r.action="accept"; r.review.verdict.decision="ACCEPT";
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
  r.acceptanceEvidence="actual DOD"; assert.equal(evaluateTaskDisposition(r).productAccepted,true);
});
test("enrolled preparation survives actual execution and required independent acceptance", async t => {
  const f=await fixture(t); await f.prepare();
  const r=receipt(); r.work=f.task.id; r.owner=f.task.owner; r.revision=f.request.task.sha256;
  r.assignment=assignment(r);
  Object.assign(r.review.verdict,{work:r.work,revision:r.revision}); r.review.application.owner=r.owner;
  const request={...f.request,operation:"resume"};
  const evidence=enrollPreparation(r);
  evidence.preparation.delta=factualDelta;
  const services={dispositionRequired:true,routingRequired:true,readTaskDisposition:async()=>r,
    orchestrator:r.routing.orchestrator,readWorkRouting:async()=>r.routing};
  const saved=r.review.verdict; delete r.review.verdict;
  const held=await runContextTransition(request,services);
  assert.equal(held.code,"TASK_DISPOSITION_HELD"); assert.equal(held.stats.commands,0);
  await assert.rejects(readFile(path.join(f.root,"actions.log")),{code:"ENOENT"});
  r.review.verdict=saved;
  delete evidence.preparation.delta;
  const pending=await runContextTransition(request,services);
  assert.equal(pending.code,"TASK_DISPOSITION_HELD");
  assert.equal(pending.stats.commands,0);
  evidence.preparation.delta=factualDelta;
  const done=await runContextTransition(request,services);
  assert.equal(done.status,"ACTION_COMPLETED",JSON.stringify(done));
  assert.equal(done.stats.dependentCommands,1);
  r.budget.spent=r.budget.limit;
  const stopped=await runContextTransition(request,services);
  assert.equal(stopped.code,"TASK_DISPOSITION_HELD"); assert.equal(stopped.stats.commands,0);
  r.action="accept";
  r.routing={...r.routing,operation:"verify",purpose:"Verify the whole candidate"};
  assert.equal(await readFile(path.join(f.root,"actions.log"),"utf8"),"called\n");
  r.acceptanceEvidence="actions.log:1";
  r.review.triggers=["acceptance"];
  delete r.review.verdict;
  assert.match(evaluateTaskDisposition(r).reason,/independent verdict/);
  assert.equal(evaluateTaskDisposition(r).productAccepted,false);
  r.review.verdict={...saved,id:"final-verdict",decision:"ACCEPT"};
  r.review.application={...r.review.application,verdict:"final-verdict"};
  assert.equal(evaluateTaskDisposition({...r,routing:evidence}).productAccepted,false);
  assert.equal(evaluateTaskDisposition({...r,routing:undefined}).productAccepted,false);
  assert.equal(evaluateTaskDisposition(r).productAccepted,true);
});
test("activity cannot treat stale revision or delivered consultation as execution clearance", () => {
  const r=receipt();
  const next={schemaVersion:1,id:"next",work:"task",owner:"owner",state:"WORKING",action:"correct",evidence:"source"};
  const state='Orchestrator health: HEALTHY | Context: manager | Profile: low\n## Execution Leases\n| Work | State | Owner / context |\n| --- | --- | --- |\n| task | WORKING | owner |\n## Pending Return Inbox\n## Next-Best-Action\n```json\n'+JSON.stringify(next)+'\n```\n<!-- vydykhai:project-state:end -->';
  const common={work:"task",revision:"revision",checkpoint:"saved",humanEvent:"authority",contextEpoch:"epoch"};
  const now=Date.now();
  const activity={schemaVersion:1,continuationKey:readProductionContinuation(state).key,observedAt:new Date(now).toISOString(),
    orchestrator:{context:"manager",status:"IDLE",evidence:"native"},
    owner:{context:"owner",status:"ACTIVE",turnId:"turn",evidence:"native",dispositionRequired:true,disposition:r,
      taskIdentity:{schemaVersion:1,current:{...common,owner:"owner",evidence:"current"},
        seen:{...common,turnId:"turn",evidence:"readback"},failedRestorations:[]}}};
  assert.equal(evaluateProductionContinuation(state,activity,{now}).coverage,"COVERED");
  const legacy=r.review;
  r.review={...legacy,dispatch:{receipt:legacy.verdict.id,actor:legacy.verdict.reviewer},verdict:null,application:null};
  const single=evaluateProductionContinuation(state,activity,{now});
  assert.equal(single.nextAction,"RECONCILE_REVIEW_DELIVERY");assert.deepEqual(single.reviewDispatch,r.review.dispatch);
  const all={...activity,leaseKey:readLeaseActivityScope(state).key,leases:[{...activity.owner,work:r.work}]};
  assert.deepEqual(evaluateLeaseActivity(state,all,{now}).nextActions,
    [{work:r.work,context:r.owner,action:single.nextAction,reviewDispatch:r.review.dispatch}]);
  activity.owner.reviewReadback=received(r);
  assert.equal(evaluateProductionContinuation(state,activity,{now}).nextAction,"AWAIT_REVIEW_RETURN");
  assert.deepEqual(evaluateLeaseActivity(state,all,{now}).nextActions,[]);
  all.leases[0].reviewReadback=activity.owner.reviewReadback;
  assert.equal(evaluateLeaseActivity(state,all,{now}).nextActions[0].action,"AWAIT_REVIEW_RETURN");
  all.leases[0].disposition=structuredClone(r);all.leases[0].disposition.review.dispatch.actor="other";
  assert.deepEqual(evaluateLeaseActivity(state,all,{now}).nextActions,[]);
  r.review=legacy;
  activity.owner.taskIdentity.current.contextEpoch="restored-epoch";
  assert.equal(evaluateProductionContinuation(state,activity,{now}).nextAction,"RECONCILE_DISPOSITION");
  activity.owner.taskIdentity.current.contextEpoch="epoch";
  activity.owner.taskIdentity.current.revision=activity.owner.taskIdentity.seen.revision="new";
  assert.equal(evaluateProductionContinuation(state,activity,{now}).nextAction,"RECONCILE_DISPOSITION");
  activity.owner.taskIdentity.current.revision=activity.owner.taskIdentity.seen.revision="revision";
  r.action="handoff"; r.review.verdict.decision="CONSULT"; r.review.verdict.reason="scope";
  r.handoff={retained:"artifact",alternatives:"options",decisionNeeded:"scope",resumeWhen:"decision",delivered:"receipt"};
  assert.equal(evaluateTaskDisposition(r).status,"PASS");
  assert.equal(evaluateProductionContinuation(state,activity,{now}).nextAction,"RECONCILE_DISPOSITION");
});
test("terminal result and blocker survive missing route without bypassing old disposition checks", () => {
  const r=receipt();r.routingRequired=true;
  const next={schemaVersion:1,id:"next",work:r.work,owner:r.owner,state:"WORKING",action:"inspect",evidence:"brief"};
  const state='Orchestrator health: HEALTHY | Context: manager | Profile: low\n## Execution Leases\n| Work | State | Owner / context |\n| --- | --- | --- |\n| task | WORKING | owner |\n## Pending Return Inbox\n## Next-Best-Action\n```json\n'+JSON.stringify(next)+'\n```\n<!-- vydykhai:project-state:end -->';
  const common={work:r.work,revision:r.revision,checkpoint:"saved",humanEvent:r.authority,contextEpoch:r.assignment.contextEpoch};
  const now=Date.now();
  const activity={schemaVersion:1,continuationKey:readProductionContinuation(state).key,observedAt:new Date(now).toISOString(),
    orchestrator:{context:"manager",status:"IDLE",evidence:"native"},
    owner:{context:r.owner,status:"IDLE",turnId:"turn",evidence:"native",dispositionRequired:true,disposition:r,
      terminal:{turnId:"turn",status:"RESULT",evidence:"outbox-result"},
      taskIdentity:{schemaVersion:1,current:{...common,owner:r.owner,evidence:"current"},
        seen:{...common,turnId:"turn",evidence:"readback"},failedRestorations:[]}}};
  const assess=()=>evaluateProductionContinuation(state,activity,{now});
  assert.equal(assess().nextAction,"RECONCILE_RESULT");
  activity.owner.terminal={turnId:"turn",status:"BLOCKED",evidence:"outbox-blocker",resumeWhen:"access restored"};
  assert.equal(assess().nextAction,"RESOLVE_BLOCKER");
  r.effects="UNKNOWN";
  assert.equal(assess().nextAction,"RECONCILE_DISPOSITION");
  assert.equal(evaluateTaskDisposition(r).replayAuthorized,false);
});
test("existing runner applies enrolled routing before commands, without another controller", async t => {
  const f=await fixture(t);await f.prepare();
  const r=receipt();Object.assign(r,{work:f.task.id,owner:f.task.owner,revision:f.request.task.sha256,routingRequired:true});
  r.assignment=assignment(r);Object.assign(r.review.verdict,{work:r.work,revision:r.revision});r.review.application.owner=r.owner;
  const services={dispositionRequired:true,readTaskDisposition:async()=>r};
  const request={...f.request,operation:"resume"};
  let result=await runContextTransition(request,services);
  assert.equal(result.code,"TASK_DISPOSITION_HELD");assert.equal(result.stats.commands,0);
  r.routing={boundary:"work-routing",work:r.work,revision:r.revision,orchestrator:r.owner,actor:r.owner,
    purpose:"Obtain missing facts",source:"saved sources",expectedOutput:"Evidence and limits",
    operation:"investigate",evidenceNeed:"investigation"};
  result=await runContextTransition(request,services);
  assert.equal(result.code,"TASK_DISPOSITION_HELD");assert.equal(result.stats.commands,0);
  await assert.rejects(readFile(path.join(f.root,"actions.log")),{code:"ENOENT"});
  r.routing.orchestrator="separate-manager";
  result=await runContextTransition(request,services);
  assert.equal(result.code,"WORK_ROUTING_UNAVAILABLE");assert.equal(result.stats.commands,0);
  services.routingRequired=true;services.orchestrator="separate-manager";
  const accepted=structuredClone(r.routing);services.readWorkRouting=async()=>accepted;
  r.routing.expectedOutput="different work";
  result=await runContextTransition(request,services);
  assert.equal(result.code,"WORK_ROUTING_BINDING_MISMATCH");assert.equal(result.stats.commands,0);
  r.routing.expectedOutput=accepted.expectedOutput;
  result=await runContextTransition(request,services);
  assert.equal(result.status,"ACTION_COMPLETED",JSON.stringify(result));
  assert.equal(result.stats.dependentCommands,1);
});
test("runner verification cannot execute in manager under a control label or spoofed root", async t => {
  const f=await fixture(t);await f.prepare();
  const r=receipt();Object.assign(r,{work:f.task.id,owner:f.task.owner,revision:f.request.task.sha256});
  r.assignment=assignment(r);Object.assign(r.review.verdict,{work:r.work,revision:r.revision});r.review.application.owner=r.owner;
  const accepted={boundary:"work-routing",work:r.work,revision:r.revision,actor:r.owner,orchestrator:r.owner,
    purpose:"Accept",source:"saved",expectedOutput:"acceptance",operation:"decide",evidenceNeed:"ready"};
  r.routing=structuredClone(accepted);
  const services={routingRequired:true,orchestrator:r.owner,readTaskDisposition:async()=>r,readWorkRouting:async()=>accepted};
  const request={...f.request,operation:"accept"};
  let result=await runContextTransition(request,services);
  assert.equal(result.code,"WORK_ROUTING_HELD");assert.equal(result.stats.commands,0);
  accepted.orchestrator=r.routing.orchestrator="fake-manager";
  result=await runContextTransition(request,services);
  assert.equal(result.code,"WORK_ROUTING_HELD");assert.equal(result.stats.commands,0);
  await assert.rejects(readFile(path.join(f.root,"verifications.log")),{code:"ENOENT"});
});

test("worker CLI resolves one owner step, never guesses, launches or promotes a check to authority", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "worker-step-"));
  t.after(() => rm(root,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs", import.meta.url));
  const run = async (value, code) => {
    await writeFile(path.join(root,"input.json"), typeof value === "string" ? value : JSON.stringify(value));
    const r = spawnSync(process.execPath,[cli,"action-receipt","--input","input.json"],{cwd:root,encoding:"utf8"});
    assert.equal(r.status,code,r.stderr||r.stdout);
    if (code === 1) return assert.equal(r.stdout, "");
    const d = JSON.parse(r.stdout);
    assert.equal(d.workerStep.executionAuthorized,false);
    assert.equal(d.replayAuthorized,false);
    return d.workerStep;
  };
  const r=receipt();
  r.routing={boundary:"work-routing",work:r.work,revision:r.revision,actor:r.owner,orchestrator:"manager",
    purpose:"correct public output",source:"brief",expectedOutput:"observed example",operation:"implement",evidenceNeed:"ready"};
  const row = {id:"fix", owner:r.owner, evidence:"contract",state:"READY"};
  r.assignment.obligations=[row,{...row,owner:"other",id:"parallel"}];
  const step = await run(r,0);
  assert.equal(step.route,"CHECK_ASSIGNED_STEP");
  assert.equal(step.obligation,row.id);
  assert.equal(step.check,r.next.check);
  assert.equal(step.correction,r.review.verdict.gap);
  assert.deepEqual(step.allowance,{unit:"tokens",next:100,freeAfterStep:790,attemptsAfterStep:2});
  for (const [route, mutate] of [
    ["SELECT_OBLIGATION", v=>v.assignment.obligations.push({...row,id:"also"})],
    ["SELECT_OBLIGATION", v=>v.next.obligation="parallel"],
    ["RESTORE_ASSIGNMENT",v=>v.assignment.obligations.shift()],
    ["WAIT",v=>v.assignment.obligations[0]={...row,state:"WAITING",resumeWhen:"observed"}],
    ["RESTORE_WORKER_ROUTE",v=>delete v.routing],
    ["KEEP_PAUSED",v=>{v.pause="ACTIVE";v.assignment.directions[0].kind="PAUSE";}],
    ["RESOLVE_NAMED_GAP",v=>v.assignment.readback.revision="old"],
    ["RECONCILE_EFFECTS",v=>v.effects="UNKNOWN"],
    ["RESOLVE_NAMED_GAP",v=>v.budget.spent=999],
    ["STOP",v=>v.action="halt"]
  ]) {
    const other=structuredClone(r); mutate(other);
    const held=await run(other,2);
    assert.equal(held.route,route);
    assert.equal(held.operation,undefined);
  }
  await run('{"pause":"ACTIVE",'+JSON.stringify(r).slice(1),1);
});

test("A5 correction carries the earliest public difference, never a full retry log",()=>{
  const r=repairReceipt();
  r.assignment.obligations.push({id:"show",state:"READY",owner:r.owner,evidence:"scope"});
  r.routing={boundary:"work-routing",work:r.work,revision:r.revision,actor:r.owner,orchestrator:"manager",
    purpose:"correct public output",source:"brief",expectedOutput:"example",operation:"implement",evidenceNeed:"ready"};
  const a=unsuccessful("one");
  a.checks.unshift({check:"load",expected:"ok",actual:"ok"});
  a.checks.push({check:"later",expected:"ok",actual:"later failure"});
  r.attempts=[a];
  const result=guideTask(r);
  assert.equal(result.status,"PASS",result.reason);
  const step=result.workerStep;
  assert.equal(step.difference.lastPassing,"load");
  assert.equal(step.difference.actual,"hidden-one");
  assert.equal(step.allowance.caps.commands,10);
  assert.doesNotMatch(JSON.stringify(step),/later failure/);
  r.next.check="later";
  assert.equal(guideTask(r).workerStep.route,"LOCATE_FIRST_DIFFERENCE");
  r.next.check="check";
  for(const checks of [undefined,[],[a.checks[0]],[a.checks[1],a.checks[1]]]) {
    r.attempts=[{...a,checks}];
    assert.equal(guideTask(r).status,"UNVERIFIED");
  }
});

test("A5 changed wording cannot bypass the same failed observation or cumulative caps",()=>{
  const r=repairReceipt(), a=unsuccessful("one"), b=unsuccessful("two");
  b.checks=a.checks;
  r.attempts=[a,b];r.next.reframe=reframeFor(r);
  assert.equal(evaluateTaskDisposition(r).ownerNext,"LOCATE_FIRST_DIFFERENCE");
  r.next.discovery={attempt:"one",fact:"the input is optional",source:"contract §3"};
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
  r.next.discovery.attempt="two";
  assert.equal(evaluateTaskDisposition(r).status,"PASS");
  b.discovery={fact:r.next.discovery.fact};
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
  delete b.discovery;
  for (const [k,row] of Object.entries(r.budget.bounds)) {
    row.spent=21;
    assert.equal(evaluateTaskDisposition(r).status,"HELD",k);
    row.spent=20;
    assert.equal(evaluateTaskDisposition(r).status,"PASS");
    row.next=-1;
    assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
    row.next=10;
  }
  delete r.budget.bounds;
  assert.equal(evaluateTaskDisposition(r).status,"UNVERIFIED");
});

test("A5 verified correction releases the next step without refunding spend",()=>{
  const r=repairReceipt();
  r.attempts=[unsuccessful("one"),{...unsuccessful("two"),outcome:"succeeded"}];
  assert.ok(evaluateTaskDisposition(r).difference);
  r.attempts[1].progressEvidence="accepted repair";
  const result=evaluateTaskDisposition(r);
  assert.equal(result.status,"PASS");
  assert.equal(result.difference,undefined);
  r.budget.bounds.commands.spent=30;
  assert.equal(evaluateTaskDisposition(r).status,"HELD");
});
