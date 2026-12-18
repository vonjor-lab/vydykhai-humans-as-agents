import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm, cp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { evaluateWorkRouting, evaluateProductionContinuation, readProductionContinuation,
  evaluateLeaseActivity, readLeaseActivityScope } from "../scripts/vydykhai.mjs";

const route = (changes = {}) => ({boundary:"work-routing",work:"task",revision:"brief",
  orchestrator:"manager",actor:"manager",purpose:"Choose the next useful outcome",
  source:"accepted-return@revision",expectedOutput:"Decision and next owner",
  operation:"decide",evidenceNeed:"ready",...changes});
const bound = () => ({receipt:"return-1",deadline:new Date(Date.now()+60000).toISOString(),outerBudgetMs:61000});
const hostEnv={...process.env,VYDYKHAI_SESSION_ID:"manager"};
async function installed(root){
  await cp(fileURLToPath(new URL("../scripts",import.meta.url)),path.join(root,"scripts"),{recursive:true});
  await mkdir(path.join(root,".vydykhai"));
  await writeFile(path.join(root,".vydykhai-lock.json"),"{}");
  await writeFile(path.join(root,"PROJECT_STATE.md"),"Guard foreground owner: manager\n");
  return path.join(root,"scripts","vydykhai.mjs");
}

for (const operation of ["decide","coordinate","publish-state"]) test(`ready ${operation} stays in control context`, () => {
  const r = evaluateWorkRouting(route({operation}));
  assert.equal(r.status,"PASS"); assert.equal(r.route,"CONTROL_CONTEXT");
  assert.equal(r.executionProven,false); assert.equal(r.replayAuthorized,false);
  assert.equal(r.assurance,"DECLARED_EVIDENCE_ONLY");
});

test("named fact allows direct lookup, but an expanding search needs focused work", () => {
  const r = route({operation:"lookup",evidenceNeed:"named-fact",question:"Which accepted revision?",
    stopWhen:"Source cannot answer or a survey is needed; retain findings and route remainder"});
  assert.equal(evaluateWorkRouting(r).status,"PASS");
  delete r.stopWhen;
  assert.equal(evaluateWorkRouting(r).status,"UNVERIFIED");
  r.evidenceNeed="investigation";r.operation="investigate";
  assert.equal(evaluateWorkRouting(r).route,"FOCUSED_CONTEXT");
  assert.equal(evaluateWorkRouting(r).status,"MISMATCH");
});

for (const operation of ["investigate","implement","verify"]) test(`${operation} needs an executor even with ready inputs`, () => {
  const r = route({operation});
  assert.equal(evaluateWorkRouting(r).status,"MISMATCH");
  r.actor="existing-owner";
  assert.equal(evaluateWorkRouting(r).status,"PASS");
  assert.equal(evaluateWorkRouting(r).executionProven,false);
});

test("select the owner before the first evidence command, or compile directly from accepted custody",()=>{
  const r=route({operation:"verify",spawnProfile:{model:"worker-model",effort:"low",source:"routine"}});
  delete r.actor;
  const receipt={work:r.work,revision:r.revision,actor:"worker",spawnProfile:r.spawnProfile,observation:bound()};
  const run=a=>evaluateWorkRouting(r,{compileSpawn:true,acceptedAssignment:a});
  const pending=evaluateWorkRouting(r);
  assert.equal(pending.status,"OWNER_REQUIRED"); assert.equal(pending.route,"FOCUSED_CONTEXT");
  assert.equal(evaluateWorkRouting({...r,operation:"decide"}).route,"CONTROL_CONTEXT");
  assert.equal(evaluateWorkRouting(r,{actor:"worker"}).status,"UNVERIFIED");
  assert.deepEqual(run(receipt).spawnArgs,{model:"worker-model",reasoning_effort:"low",fork_context:false});
  for (const change of [{actor:r.orchestrator},{revision:"stale"},{spawnProfile:{...r.spawnProfile,effort:"high"}}])
    assert.equal(run({...receipt,...change}).spawnArgs,undefined);
});

test("resume verifies selected profile before follow-up; a previous High is not authority",()=>{
  const p={model:"worker-model",effort:"low",source:"approved-matrix:routine"};
  const r=route({actor:"worker",operation:"investigate",spawnProfile:p});
  const now=Date.now(), activity={work:r.work,revision:r.revision,actor:r.actor,status:"IDLE",
    turnId:"previous",model:p.model,effort:p.effort,evidence:"native observation",observedAt:new Date(now).toISOString()};
  const binding={compileResume:true,now,acceptedAssignment:{work:r.work,revision:r.revision,actor:r.actor,
    previousTurnId:"previous",spawnProfile:p,observation:bound()}};
  const run=n=>evaluateWorkRouting(r,{...binding,workerActivity:n});
  assert.deepEqual(run(activity).resumeArgs,{target:"worker"});
  assert.equal(run({...activity,manualProfile:{...p,effort:"high"}}).status,"MISMATCH");
  assert.equal(run({...activity,manualProfile:{...p,model:"changed"}}).resumeArgs,undefined);
  assert.deepEqual(run({...activity,manualProfile:p}).resumeArgs,{target:"worker"});
  const message="Verify the selected sheet.\nReturn the original locator.";
  const exact=(m,a)=>evaluateWorkRouting({...r,followupMessage:m},{...binding,acceptedAssignment:a,workerActivity:activity});
  const accepted={...binding.acceptedAssignment,messageSha256:createHash("sha256").update(message).digest("hex")};
  assert.deepEqual(exact(message,accepted).resumeArgs,{target:"worker",message});
  for(const [m,a] of [[message+"\n",accepted],[message,binding.acceptedAssignment]]){
    const denied=exact(m,a);assert.equal(denied.status,"MISMATCH");assert.equal(denied.resumeArgs,undefined);
  }
  assert.equal(run(activity).afterDispatch.dispatch.previousTurnId,"previous");
  delete binding.acceptedAssignment.observation;
  assert.equal(run(activity).status,"LIMITED");
  assert.equal(run(activity).resumeArgs,undefined);
  binding.acceptedAssignment.observation={receipt:"return-1",delivery:"host-event"};
  const eventDelivery={work:r.work,revision:r.revision,actor:r.actor,owner:r.orchestrator,receipt:"return-1",
    previousTurnId:"previous",resultEvidence:"host result locator",earlyStopEvidence:"host stop locator",ownerWakeEvidence:"host resumed owner after turn exit"};
  const {ownerWakeEvidence, ...workerOnly}=eventDelivery;
  const held=run({...activity,eventDelivery:workerOnly});
  assert.equal(held.status,"LIMITED");assert.equal(held.ownerNext,"BIND_RETURN_ROUTE");
  assert.equal(held.resumeArgs,undefined);assert.equal(held.afterDispatch,undefined);
  const event=run({...activity,eventDelivery});
  assert.deepEqual(event.resumeArgs,{target:"worker"});
  assert.equal(event.afterDispatch.status,"ON_HOST_EVENT");
  for(const key of Object.keys(eventDelivery))
    assert.equal(run({...activity,eventDelivery:{...eventDelivery,[key]:""}}).resumeArgs,undefined,key);
  for(const delta of [{effort:"high"},{actor:"other"},{status:"ACTIVE"},{turnId:"older"},{observedAt:new Date(now-300001).toISOString()},{revision:"old"},{evidence:""}]){
    const out=run({...activity,...delta});assert.notEqual(out.status,"PASS");assert.equal(out.resumeArgs,undefined);
  }
  assert.equal(run(null).status,"UNVERIFIED");
  assert.equal(evaluateWorkRouting(r,{compileResume:true,workerActivity:activity}).status,"UNVERIFIED");
});

test("a management label cannot hide a declared need for investigation", () => {
  for (const purpose of ["Read-only inventory", "Review many documents", "Visual acceptance", "Find missing module facts"]) {
    assert.equal(evaluateWorkRouting(route({purpose,evidenceNeed:"investigation"})).status,"MISMATCH");
  }
});

test("missing, malformed and stale route fields fail without granting authority", () => {
  for (const v of [null,{},route({source:""}),route({operation:"shell"}),route({evidenceNeed:"probably-ready"}),
    route({operation:"lookup"}),route({evidenceNeed:"named-fact"}),
    route({actor:"worker",operation:"lookup",evidenceNeed:"investigation"})]) {
    assert.equal(evaluateWorkRouting(v).status,"UNVERIFIED");
  }
  for (const field of ["work","revision","actor","orchestrator"]) {
    assert.equal(evaluateWorkRouting(route(),{[field]:"other"}).status,"MISMATCH");
    assert.equal(evaluateWorkRouting(route(),{[field]:undefined}).status,"MISMATCH");
  }
});

test("existing Action Receipt CLI refuses wrong actor and accepts a declared focused route", async t => {
  const root=await mkdtemp(path.join(tmpdir(),"work-routing-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=path.join(root,"receipt.json");
  const cli=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
  for (const [actor,code] of [["manager",2],["worker",0]]) {
    await writeFile(input,JSON.stringify(route({operation:"investigate",actor})));
    const result=spawnSync(process.execPath,[cli,"action-receipt","--input",input],{encoding:"utf8",timeout:10000});
    assert.equal(result.status,code,result.stderr);
    assert.equal(JSON.parse(result.stdout).executionProven,false);
  }
});

test("existing continuation and lease observations bind routing to actual owner and manager", () => {
  const next={schemaVersion:1,id:"next",work:"task",owner:"worker",state:"WORKING",action:"inspect",evidence:"brief"};
  const state='Orchestrator health: HEALTHY | Context: manager | Profile: accepted\n## Execution Leases\n| Work | State | Owner / context |\n| --- | --- | --- |\n| task | WORKING | worker |\n## Pending Return Inbox\n## Next-Best-Action\n```json\n'+JSON.stringify(next)+'\n```\n<!-- vydykhai:project-state:end -->';
  const common={work:"task",revision:"brief",checkpoint:"saved",humanEvent:"human",contextEpoch:"epoch"};
  const now=Date.now();
  const activity={schemaVersion:1,observedAt:new Date(now).toISOString(),
    continuationKey:readProductionContinuation(state).key,leaseKey:readLeaseActivityScope(state).key,
    orchestrator:{context:"manager",status:"IDLE",evidence:"native-manager"},
    owner:{context:"worker",status:"ACTIVE",turnId:"turn",evidence:"native-worker",routingRequired:true,
      taskIdentity:{schemaVersion:1,current:{...common,owner:"worker",evidence:"current"},
        seen:{...common,turnId:"turn",evidence:"readback"},failedRestorations:[]}}};
  const assess=()=>evaluateProductionContinuation(state,activity,{now});
  assert.equal(assess().nextAction,"RECONCILE_ROUTING");
  activity.owner.routing=route({actor:"worker",operation:"investigate"});
  assert.equal(assess().coverage,"COVERED");
  activity.owner.spawnProfileRequired=true;
  assert.equal(assess().nextAction,"RECONCILE_ROUTING");
  activity.owner.routing.spawnProfile={source:"accepted-matrix:r3/routine",model:"test-model",effort:"low"};
  assert.equal(assess().nextAction,"RECONCILE_ROUTING");
  const observed={work:"task",revision:"brief",actor:"worker",turnId:"turn",model:"test-model",effort:"low",evidence:"native-turn"};
  activity.owner.nativeProfile=observed;
  assert.equal(assess().coverage,"COVERED");
  for(const key of Object.keys(observed)){
    activity.owner.nativeProfile={...observed,[key]:key==="evidence"?"":"other"};
    assert.equal(assess().nextAction,"RECONCILE_ROUTING",key);
  }
  activity.owner.nativeProfile=observed;
  activity.owner.routingRequired="true";
  assert.equal(assess().nextAction,"RECONCILE_ROUTING");
  activity.owner.routingRequired=true;
  for (const field of ["work","revision","actor","orchestrator"]) {
    const saved=activity.owner.routing[field];activity.owner.routing[field]="other";
    assert.equal(assess().nextAction,"RECONCILE_ROUTING",field);
    activity.owner.routing[field]=saved;
  }
  activity.leases=[{work:"task",...structuredClone(activity.owner)}];
  activity.leases[0].routing=Object.fromEntries(Object.entries(activity.leases[0].routing).reverse());
  assert.equal(evaluateLeaseActivity(state,activity,{now}).coverage,"COVERED");
  activity.leases[0].routing.expectedOutput="different assignment";
  assert.equal(evaluateLeaseActivity(state,activity,{now}).coverage,"LIMITED");
  delete activity.leases[0].routing;delete activity.owner;
  assert.equal(evaluateLeaseActivity(state,activity,{now}).coverage,"LIMITED");
  activity.owner=activity.leases[0];
  activity.owner.status="IDLE";activity.owner.terminal={turnId:"turn",status:"RESULT",evidence:"durable-return"};
  assert.equal(assess().nextAction,"RECONCILE_RESULT","routing cannot lose an already produced result");
});

test("fresh launch from one accepted projection is self-describing and never picks a default profile",async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"accepted-launch-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,"accepted.json"), cli=await installed(dir);
  const run=(...args)=>spawnSync(process.execPath,[cli,"action-receipt","--worker-spawn",...args],{encoding:"utf8",env:hostEnv});
  const help=run("--help");
  assert.equal(help.status,0);assert.match(help.stdout,/--receipt FILE/);
  const sample=JSON.parse(help.stdout.split("\n").find(line=>line.startsWith("{")));
  sample.observation=bound();
  sample.routing.orchestrator="manager";
  sample.spawnProfile.effort="high";
  for(const effort of ["low","high"]){
    await writeFile(file,JSON.stringify({...sample,spawnProfile:{...sample.spawnProfile,effort}}));
    const out=run("--receipt",file);assert.equal(out.status,0,out.stderr);
    assert.deepEqual(JSON.parse(out.stdout).spawnArgs,{model:sample.spawnProfile.model,reasoning_effort:effort,fork_context:false});
    assert.equal(JSON.parse(out.stdout).afterDispatch.status,"BIND_NATIVE_WAIT");
  }
  for(const changed of [{...sample,actor:sample.routing.orchestrator},{...sample,spawnProfile:null},
    {...sample,routing:{...sample.routing,actor:"second-owner"}},{...sample,previousTurnId:"unfinished"},
    {...sample,spawnProfile:{...sample.spawnProfile,effort:"low"},routing:{...sample.routing,operation:"publish-state",evidenceNeed:"ready"}}]){
    await writeFile(file,JSON.stringify(changed));const out=run("--receipt",file);
    assert.notEqual(out.status,0);assert.doesNotMatch(out.stdout,/"spawnArgs"/);
  }
});

test("both worker spawn forms carry only accepted observation bounds into the same handoff",async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"spawn-observation-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const cli=await installed(dir);
  const input=path.join(dir,"route.json"), receipt=path.join(dir,"accepted.json");
  const {boundary,work,revision,actor,spawnProfile,...routing}=route({actor:"worker",operation:"verify",
    spawnProfile:{source:"accepted-matrix",model:"example-worker",effort:"low"}});
  const observation={receipt:"return-1",deadline:new Date(Date.now()+60000).toISOString(),outerBudgetMs:60500};
  const a={work,revision,actor,spawnProfile,observation};
  const run=(...args)=>spawnSync(process.execPath,[cli,"action-receipt","--worker-spawn","--receipt",receipt,...args],
    {encoding:"utf8",timeout:10000,env:hostEnv});
  await writeFile(receipt,JSON.stringify({...a,routing}));
  const compact=run();
  assert.equal(compact.status,0,compact.stderr);
  await writeFile(input,JSON.stringify({boundary,work,revision,actor,spawnProfile,...routing,
    observation:{...observation,receipt:"substituted"}}));
  await writeFile(receipt,JSON.stringify(a));
  const legacy=run("--input",input);
  assert.equal(legacy.status,0,legacy.stderr);
  const handoff=JSON.parse(compact.stdout).afterDispatch;
  assert.deepEqual(JSON.parse(legacy.stdout).afterDispatch,handoff);
  assert.equal(handoff.status,"BIND_NATIVE_WAIT");
  assert.deepEqual(handoff.dispatch.observation,observation);
  assert.deepEqual(handoff.args,["context-run","--native-wait","--dispatch"]);
  assert.deepEqual(handoff.onSettled,["context-run","--wait-for",observation.receipt]);
  await writeFile(receipt,JSON.stringify({...a,observation:undefined}));
  const missing=run("--input",input);
  assert.equal(missing.status,2);
  assert.equal(JSON.parse(missing.stdout).spawnArgs,undefined);
  const activity=path.join(dir,"activity.json");
  const eventDelivery={work,revision,actor,owner:routing.orchestrator,receipt:observation.receipt,
    resultEvidence:"host result locator",earlyStopEvidence:"host early stop locator",ownerWakeEvidence:"host resumed owner after turn exit"};
  await writeFile(activity,JSON.stringify({eventDelivery}));
  for (const compact of [true,false]) {
    await writeFile(receipt,JSON.stringify({...a,...(compact?{routing}:{}),observation:{receipt:observation.receipt,delivery:"host-event"}}));
    const args=compact?[]:["--input",input];
    assert.equal(run(...args).status,2);
    const delivered=run(...args,"--activity",activity);
    assert.equal(delivered.status,0,delivered.stderr);
    assert.equal(JSON.parse(delivered.stdout).afterDispatch.status,"ON_HOST_EVENT");
    assert.equal(JSON.parse(delivered.stdout).afterDispatch.waitArgs,undefined);
  }
  for(const delta of [{receipt:"../foreign"},{deadline:"not-a-date"},{outerBudgetMs:0},{targets:["foreign"]}]){
    await writeFile(receipt,JSON.stringify({...a,observation:{...observation,...delta}}));
    const result=run("--input",input);
    assert.equal(result.status,2,result.stderr);
    assert.equal(JSON.parse(result.stdout).afterDispatch,undefined);
  }
});

test("Codex spawn compiles accepted worker profile only; omitted selection cannot inherit the manager",async t=>{
  const root=await mkdtemp(path.join(tmpdir(),"spawn-profile-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const input=path.join(root,"route.json");
  const cli=await installed(root);
  const profile={source:"approved-matrix:execution",model:"example-worker",effort:"low"};
  const receipt=path.join(root,"accepted.json"), high={...profile,effort:"high",source:"accepted-visual-exception"};
  const assignment={work:"task",revision:"brief",actor:"worker",spawnProfile:profile,observation:bound()};
  const launch=(p)=>spawnSync(process.execPath,[cli,"action-receipt","--worker-spawn","--input",input,...(p?["--receipt",p]:[])],{encoding:"utf8",env:hostEnv});
  for(const [actor,p,ok] of [["worker",profile,true],["worker",high,true],
    ["worker",undefined,false],["worker",{...profile,effort:""},false],["worker",{...profile,source:""},false],["manager",profile,false]]){
    await writeFile(input,JSON.stringify(route({actor,spawnProfile:p})));
    await writeFile(receipt,JSON.stringify({...assignment,spawnProfile:p===high?high:profile}));
    const r=launch(receipt);
    assert.equal(r.status,ok?0:2,r.stderr);
    const out=JSON.parse(r.stdout);
    assert.deepEqual(out.spawnArgs,ok?{model:p.model,reasoning_effort:p.effort,fork_context:false}:undefined);
    assert.equal(out.executionProven,false);
  }
  await writeFile(input,JSON.stringify(route({actor:"worker",spawnProfile:profile})));
  for(const invalid of [null,input]) assert.equal(launch(invalid).status,2);
  for(const delta of [{revision:"old"},{work:"other"},{actor:"manager"},{spawnProfile:high},
    {spawnProfile:{...profile,source:"unapproved"}}]){
    await writeFile(receipt,JSON.stringify({...assignment,...delta}));
    assert.equal(launch(receipt).status,2);
  }
});
