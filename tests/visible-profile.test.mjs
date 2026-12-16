import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {visibleChatArgs,visibleChatProfile} from "../scripts/task-continuity.mjs";

const now = Date.now(), time = ms => new Date(now+ms).toISOString();
const scope = {actor:"worker",work:"W",revision:"r1",role:"EXECUTION"};
const base = {model:"ordinary",effort:"low",source:"accepted assignment"};
const temp = {model:"alternate",effort:"high",source:"bounded correction"};
const prompt = "Repair the observed handoff.";
function packet(state,profile=base) {
  const turnId = state && state !== "once" ? "correction" : "prior";
  const recovery = state ? {...scope,state,blocker:"gap-1",turnId,base:profile,profile:temp,
    ...(state === "once" ? {until:time(60000),messageSha256:createHash("sha256").update(prompt).digest("hex")}
      : {evidence:"observed outcome"})} : null;
  const observed = turnId === "correction" ? temp : profile;
  return {threadId:scope.actor,prompt,assignment:{...scope,previousTurnId:turnId,spawnProfile:profile,recovery},
    activity:{...scope,turnId,model:observed.model,effort:observed.effort,status:"IDLE",
      observedAt:time(0),evidence:"native settings",explicitSelectors:true,manualProfile:null}};
}
const args = p => visibleChatArgs(p,now);
const check = p => visibleChatProfile(p,now);
const expected = (p,profile) => ({threadId:p.threadId,prompt:p.prompt,model:profile.model,thinking:profile.effort});

test("visible reuse binds one correction, restores both selectors inside the same work and verifies separately",()=>{
  const ordinary=packet(), once=packet("once"), resolved=packet("resolved");
  assert.deepEqual(args(ordinary),expected(ordinary,base));
  assert.deepEqual(args(once),expected(once,temp));
  assert.throws(()=>args({...once,prompt:prompt+" Again"}));
  assert.throws(()=>args({...once,activity:resolved.activity}));
  resolved.prompt="Continue the original work.";
  assert.deepEqual(args(resolved),expected(resolved,base));
  assert.equal(check(resolved).status,"RESTORE_PENDING");
  Object.assign(resolved.activity,{model:base.model,effort:base.effort});
  assert.equal(check(resolved).status,"MATCH");
  resolved.assignment.recovery=null;
  assert.deepEqual(args(resolved),expected(resolved,base));
});

test("manual choice takes precedence, including High and a new choice during recovery",()=>{
  const high = {...base,effort:"high",source:"current human decision"};
  const p=packet(null,high);
  p.activity.manualProfile=high;
  assert.deepEqual(args(p),expected(p,high));
  for (const state of ["once","resolved"]) {
    const changed=packet(state);
    changed.activity.manualProfile=high;
    assert.throws(()=>args(changed));
  }
  const pinned=packet("once");
  pinned.activity.manualProfile=base;
  assert.throws(()=>args(pinned));
  const discovery=packet("resolved",high);
  for(const s of [discovery.activity,discovery.assignment,discovery.assignment.recovery]) s.role="DISCOVERY";
  assert.deepEqual(args(discovery),expected(discovery,high));
});

test("unknown manual intent, implicit inheritance, stale and crossed bindings fail closed",()=>{
  for (const delta of [{manualProfile:undefined},{explicitSelectors:false},{explicitSelectors:undefined},
      {model:"wrong"},{effort:"high"},{observedAt:time(-300001)},{observedAt:time(1)},{status:"BUSY"},
      {evidence:""},{turnId:"other"},...Object.keys(scope).map(k=>({[k]:"other"}))]) {
    const p=packet();
    Object.assign(p.activity,delta);
    assert.throws(()=>args(p));
  }
  for(const delta of [{threadId:"other"},{model:"stale"},{thinking:"high"},{prompt:""}])
    assert.throws(()=>args({...packet(),...delta}));
  for(const delta of [{recovery:undefined},{spawnProfile:{...base,model:""}},{spawnProfile:{...base,effort:undefined}}]){
    const p=packet();
    Object.assign(p.assignment,delta);
    assert.throws(()=>args(p));
  }
});

test("a previous exception cannot follow a new job, changed base, turn or expired brief",()=>{
  for(const delta of [{until:time(0)},{blocker:""},{base:temp},{turnId:"other"},{state:"unknown"},
    {profile:base},{messageSha256:""},...Object.keys(scope).map(k=>({[k]:"other"}))]){
    const p=packet("once");
    Object.assign(p.assignment.recovery,delta);
    assert.throws(()=>args(p));
  }
  const p=packet("resolved");
  delete p.assignment.recovery.evidence;
  assert.throws(()=>args(p));
});

test("closed work and an unsupported host can report restoration without sending a probe",()=>{
  for (const state of ["failed","cancelled","paused","completed"]) {
    const p=packet(state);
    assert.throws(()=>args(p));
    delete p.prompt;
    p.activity.explicitSelectors=false;
    assert.deepEqual(check(p),{status:"RESTORE_PENDING",profile:base});
  }
});

test("CLI separates read-only comparison from projected follow-up and refuses caller overrides",()=>{
  const cli=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
  const run=(p,...flags)=>spawnSync(process.execPath,[cli,"action-receipt","--visible-chat-args",...flags],
    {input:JSON.stringify(p),encoding:"utf8"});
  const p=packet("resolved");
  assert.deepEqual(JSON.parse(run(p).stdout),expected(p,base));
  const invalid=run({...p,thinking:"high"});
  assert.notEqual(invalid.status,0);
  assert.equal(invalid.stdout,"");
  delete p.prompt;
  assert.deepEqual(JSON.parse(run(p,"--check-profile").stdout),{status:"RESTORE_PENDING",profile:base});
});

test("same-model High cannot carry over to another turn or be counted as verified Low",async()=>{
  const {evaluateWorkRouting}=await import("../scripts/task-continuity.mjs");
  const p=packet("resolved");
  p.assignment.recovery.profile.model=base.model;
  p.activity.model=base.model;
  assert.equal(check(p).status,"RESTORE_PENDING");
  assert.deepEqual(args(p),expected(p,base));
  const route={...scope,boundary:"work-routing",orchestrator:"owner",purpose:"Continue",source:"lease",
    operation:"implement",evidenceNeed:"ready",expectedOutput:"accepted change",spawnProfile:base};
  const turnId="new-turn";
  const verify=effort=>evaluateWorkRouting(route,{turnId,nativeProfile:{...scope,turnId,
    model:base.model,effort,evidence:"new turn receipt"}}).status;
  assert.equal(verify("high"),"MISMATCH");
  assert.equal(verify("low"),"PASS");
  for(const item of [p.activity,p.assignment,p.assignment.recovery]) item.role="ORCHESTRATOR";
  p.assignment.recovery.state="completed";
  delete p.prompt;
  assert.equal(check(p).status,"RESTORE_PENDING");
  p.activity.effort="low";
  assert.equal(check(p).status,"MATCH");
});

test("visible sender consumes a prior turn once across restart and never retries a lost reply",async t=>{
  const {mkdtemp,rm,realpath}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {openControlHost}=await import("../scripts/control-host.mjs");
  const dir=await realpath(await mkdtemp(join(tmpdir(),"visible-")));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const open=()=>openControlHost(dir,{workspace:"lab",owner:"manager",executor:"owner",
    reviewer:"reviewer",policy:"1".repeat(64)},{});
  const first=await open();
  await first.initialize();
  for(const mode of ["success","lost","changed","mismatch"]) {
    const {assignment,activity,threadId}=packet("once");
    assignment.previousTurnId=activity.turnId=assignment.recovery.turnId=mode;
    const request={threadId,prompt,previousTurnId:mode};
    let calls=0,reads=0;
    const adapter={
      async readCurrent(){
        if (++reads===2 && mode==="changed") activity.manualProfile=base;
        return {assignment,activity,version:"v1",authorizedMessageSha256:assignment.recovery.messageSha256};
      },
      async sendIfCurrent(args,guard){
        calls++;
        assert.equal(guard.previousTurnId,mode);
        assert.equal(args.thinking,"high");
        if(mode==="lost") throw Error("unknown outcome");
        return {threadId,turnId:"next-"+mode};
      },
      async readTurn(id,turnId){
        return {...scope,turnId,previousTurnId:mode,...(mode==="mismatch"?base:temp),evidence:"observed"};
      }
    };
    const r=await first.dispatchVisibleFollowup(request,adapter);
    assert.equal(r.status,({success:"MATCH",lost:"OUTCOME_UNKNOWN",changed:"HELD",mismatch:"MISMATCH"})[mode]);
    activity.manualProfile=null;
    const reopened=await open();
    assert.equal((await reopened.dispatchVisibleFollowup(request,adapter)).status,"HELD");
    assert.equal(calls,mode==="changed"?0:1);
  }
});
