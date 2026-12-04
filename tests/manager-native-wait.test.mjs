import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,realpath,rm,cp} from 'node:fs/promises';
import {spawn,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import {prepareNativeWait,waitForReturn,preflightDispatch} from '../scripts/manager-event-wait.mjs';
import {portableGuard,waitClaimName,ownerStopMarkerName} from '../scripts/project-guard-open.mjs';
import {evaluateWorkRouting} from '../scripts/task-continuity.mjs';
import {createReturnSync,parseDurableOutboxComment} from '../scripts/vydykhai.mjs';

const now=Date.UTC(2026,0,1);
const owner='manager',receipt='RETURN-1',targets=['worker-a','worker-b'];
async function fixture(t,overrides={}){
  const project=await mkdtemp(path.join(await realpath(os.tmpdir()),'native-wait-'));
  t.after(()=>rm(project,{recursive:true,force:true}));
  const dir=path.join(project,'.vydykhai');
  await mkdir(dir);
  const state=flag=>writeFile(path.join(project,'PROJECT_STATE.md'),
    'Guard foreground owner: '+owner+'\n'+(flag?'Project Guard: '+flag+'\n':''));
  await state();
  const plan={owner,receipt,targets,deadline:new Date(now+120000).toISOString(),outerBudgetMs:120500,
    view:{dod:'fixture',obligations:'',pause:'',effects:'',spend:'',sources:''},...overrides};
  const publish=()=>writeFile(path.join(dir,'manager-wait-plan.json'),JSON.stringify(plan));
  await publish();
  return {project,state,plan,publish,claim:path.join(dir,waitClaimName(owner,receipt)),
    prepare:(ids=targets)=>prepareNativeWait(project,receipt,owner,ids)};
}

async function localFixture(t){
  const work='read',revision='r1',actor='worker-a',delivery='local-outbox';
  const x=await fixture(t,{work,revision,actor,delivery,deadline:new Date(Date.now()+120000).toISOString()});
  const {deadline,outerBudgetMs}=x.plan;
  const spawnProfile={model:'selected-model',effort:'low',source:'accepted'},observation={receipt,delivery,deadline,outerBudgetMs};
  const a={work,revision,actor,spawnProfile,observation};
  const routing={orchestrator:owner,operation:'investigate',evidenceNeed:'investigation',purpose:'Check',source:'contract',expectedOutput:'evidence'};
  const b={compileSpawn:true,acceptedAssignment:a,parse:parseDurableOutboxComment};
  const r=evaluateWorkRouting({...a,...routing,boundary:'work-routing'},b);
  const preflight=()=>preflightDispatch(x.project,owner,r,b);
  const dir=path.join(x.project,'.vydykhai'), ownerTurnId='live-turn',workerThreadId='actual-worker-thread';
  const fire=(name,turn=ownerTurnId)=>portableGuard(x.project,{session:owner,readContinuation:()=>({}),
    event:{hook_event_name:name,turn_id:turn,stop_hook_active:false}});
  await fire('UserPromptSubmit');
  await cp(fileURLToPath(new URL('../scripts',import.meta.url)),path.join(x.project,'scripts'),{recursive:true});
  await writeFile(path.join(x.project,'.vydykhai-lock.json'),'{}');
  const file=path.join(x.project,'assignment.json'), script=path.join(x.project,'scripts','vydykhai.mjs');
  await writeFile(file,JSON.stringify({...a,routing}));
  const options={encoding:'utf8',env:{...process.env,VYDYKHAI_SESSION_ID:owner},timeout:5000};
  const cli=(args,input)=>{
    const result=spawnSync(process.execPath,[script,...args],{...options,input:input===undefined?undefined:JSON.stringify(input)});
    assert.ifError(result.error);
    assert.ok(result.stdout,result.stderr);
    return JSON.parse(result.stdout);
  };
  const launch=()=>cli(['action-receipt','--worker-spawn','--receipt',file]);
  const packet=()=>{
    const result=launch();assert.equal(result.status,'PASS',result.reason);
    const handoff=result.afterDispatch;
    return {handoff,binding:{dispatchKey:handoff.dispatchKey,actor,handle:'/root/worker-a',workerThreadId,ownerTurnId}};
  };
  const outbox=path.join(dir,'guard-outbox.md');
  const returned=(taskContextArtifact=JSON.stringify([work,revision,actor,workerThreadId]),id=receipt)=>writeFile(outbox,
    createReturnSync({returnReceiptId:id,status:'CHECKPOINT_READY',taskContextArtifact,
      memoryCandidates:'none',artifactDisposition:'retained',recommendedNextAction:'accept evidence'}));
  return {...x,preflight,cli,launch,packet,returned,fire,script,options,dir};
}

const localKey=({dispatch,ownerFence})=>createHash('sha256').update(JSON.stringify([dispatch,ownerFence])).digest('hex');

test('local CLI binds the original assignment and actual worker before its immutable claim',async t=>{
  const x=await localFixture(t);
  const ok=await x.preflight();assert.equal(ok.status,'PASS');assert.equal(ok.afterDispatch.status,'AWAIT_LOCAL_RETURN');
  assert.deepEqual(ok.afterDispatch.args,['context-run','--wait-for',receipt,'--dispatch']);assert.equal(ok.waitArgs,undefined);
  assert.ok(ok.afterDispatch.ownerFence);
  assert.equal(ok.afterDispatch.dispatchKey,localKey(ok.afterDispatch));
  await assert.rejects(readFile(x.claim),{code:'ENOENT'});
  for(const field of ['owner','work','revision','actor','receipt','delivery','deadline','outerBudgetMs']){
    const saved=x.plan[field];x.plan[field]='wrong';await x.publish();const refused=await x.preflight();
    assert.equal(refused.status,'LIMITED',field);assert.equal(refused.spawnArgs,undefined,field);x.plan[field]=saved;
  }
  await x.publish();
  const input=x.packet(), {handoff,binding}=input, args=handoff.args;
  assert.deepEqual(handoff,ok.afterDispatch);
  assert.match(x.cli(args.slice(0,-1)).reason,/authenticated dispatch/);
  assert.match(x.cli(['context-run','--native-wait',receipt,...targets]).reason,/authenticated dispatch/);
  assert.match(x.cli(['context-run','--wait-for','OLD-RETURN','--dispatch'],input).reason,/receipt mismatch/);
  assert.match(x.cli(args,{handoff,binding:{...binding,actor:'other-worker'}}).reason,/actor mismatch/);
  assert.match(x.cli(args,{handoff,binding:{...binding,ownerTurnId:'foreign-turn'}}).reason,/turn/i);
  const different=structuredClone(input);
  different.handoff.dispatch.observation.outerBudgetMs++;
  assert.match(x.cli(args,different).reason,/handoff mismatch/);
  different.binding.dispatchKey=different.handoff.dispatchKey=localKey(different.handoff);
  assert.match(x.cli(args,different).reason,/plan differs/);
  x.plan.deadline=new Date(Date.parse(x.plan.deadline)+1000).toISOString();
  await x.publish();
  assert.match(x.cli(args,input).reason,/plan differs/);
  x.plan.deadline=handoff.dispatch.observation.deadline;
  await x.publish();
  await assert.rejects(readFile(x.claim),{code:'ENOENT'});

  await x.returned();
  const observed=x.cli(args,input);
  assert.equal(observed.status,'RETURN',observed.reason);
  assert.deepEqual(observed.changed,[[receipt,'CHECKPOINT_READY']]);
  const application={args:['action-receipt','--input'],boundary:'return-application',receiptId:receipt};
  assert.deepEqual(observed.returnApplication,application);
  assert.equal(observed.replayAuthorized,false);
  const stored=await readFile(x.claim,'utf8');
  assert.deepEqual(JSON.parse(stored),{owner,receipt,deadline:x.plan.deadline,outerBudgetMs:x.plan.outerBudgetMs,
    view:x.plan.view,delivery:'local-outbox',handoff,binding});
  assert.match(x.cli(args.slice(0,-1)).reason,/authenticated dispatch/);
  assert.match(x.cli(args,{handoff,binding:{...binding,workerThreadId:'other-thread'}}).reason,/another dispatch or binding/);
  x.plan.outerBudgetMs++;
  await x.publish();
  const pending=x.cli(args,input);
  assert.equal(pending.status,'APPLICATION_PENDING');
  assert.deepEqual(pending.returnApplication,application);
  assert.equal(pending.replayAuthorized,false);
  assert.equal(await readFile(x.claim,'utf8'),stored);
  assert.match(x.launch().reason,/already claimed/);
});

test('local preflight rejects an old receipt and paused, expired or stopped dispatches leave no claim',async t=>{
  const x=await localFixture(t);
  const input=x.packet(), args=input.handoff.args;
  const foreground=path.join(x.dir,'guard-foreground.json'), initial=await readFile(foreground,'utf8');
  await x.returned();
  const stale=x.launch();
  assert.equal(stale.status,'LIMITED');assert.match(stale.reason,/receipt already exists/);
  assert.equal(stale.spawnArgs,undefined);assert.equal(stale.afterDispatch,undefined);
  assert.equal(await readFile(foreground,'utf8'),initial,'preflight must not acknowledge existing evidence');
  await rm(path.join(x.dir,'guard-outbox.md'));

  await x.state('PAUSED');
  assert.equal(x.launch().status,'PAUSED');
  assert.equal(x.cli(args,input).status,'PAUSED');
  await assert.rejects(readFile(x.claim),{code:'ENOENT'});
  await x.state('RESUME');
  const clock=t.mock.method(Date,'now',()=>Date.parse(x.plan.deadline));
  assert.match((await waitForReturn(x.project,receipt,owner,parseDurableOutboxComment,input)).reason,/original bounds/);
  clock.mock.restore();
  await assert.rejects(readFile(x.claim),{code:'ENOENT'});
  await x.fire('Stop');
  const retired=x.cli(args,input);
  assert.equal(retired.status,'LIMITED');assert.match(retired.reason,/stopped|fence/i);
  await assert.rejects(readFile(x.claim),{code:'ENOENT'});
});

test('local CLI does not observe a Return from a different actual worker',async t=>{
  const x=await localFixture(t), input=x.packet();
  await x.returned(JSON.stringify([x.plan.work,x.plan.revision,x.plan.actor,'foreign-thread']));
  const refused=x.cli(input.handoff.args,input);
  assert.equal(refused.status,'LIMITED');assert.match(refused.reason,/source does not match/);
  assert.equal(refused.returnApplication,undefined);
  const state=JSON.parse(await readFile(path.join(x.dir,'guard-foreground.json'),'utf8'));
  assert.deepEqual(state.seen,[]);
});

async function liveLocalWait(t,x,input){
  const args=input.handoff.args;
  const child=spawn(process.execPath,[x.script,...args],{...x.options,stdio:['pipe','pipe','pipe']});
  t.after(()=>child.kill());
  child.stdin.end(JSON.stringify(input));
  let stdout='',stderr='';
  child.stdout.on('data',data=>{stdout+=data;});child.stderr.on('data',data=>{stderr+=data;});
  const closed=new Promise(resolve=>child.once('close',resolve));
  let stored;
  for(let i=0;i<100 && !stored;i++){
    stored=await readFile(x.claim,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;});
    if(!stored)await sleep(20);
  }
  assert.ok(stored,stderr||stdout||'observer did not claim');
  await sleep(30);
  assert.equal(child.exitCode,null);
  return {stored,limited:async()=>{
    assert.equal(await closed,2,stderr||stdout);
    const result=JSON.parse(stdout);
    assert.equal(result.status,'LIMITED');
    return result;
  }};
}

test('Stop wakes a live local observer without re-arming or transferring its claim',async t=>{
  const x=await localFixture(t), input=x.packet(), args=input.handoff.args;
  const {stored,limited}=await liveLocalWait(t,x,input);
  assert.notEqual((await x.fire('Stop')).status,'LIMITED');
  await limited();
  await x.fire('UserPromptSubmit','new-owner-turn');
  await x.returned();
  assert.equal(x.cli(args,input).status,'LIMITED');
  assert.equal(x.cli(args.slice(0,-1)).status,'LIMITED');
  assert.equal(await readFile(x.claim,'utf8'),stored);
  const state=JSON.parse(await readFile(path.join(x.dir,'guard-foreground.json'),'utf8'));
  assert.deepEqual(state.seen,[]);
});

test('the Stop marker wakes a live local observer while the foreground Guard is busy',async t=>{
  const x=await localFixture(t), input=x.packet();
  const {stored,limited}=await liveLocalWait(t,x,input);
  const foreground=path.join(x.dir,'guard-foreground.json'), before=await readFile(foreground,'utf8');
  const lock=path.join(x.dir,'guard-foreground.lock');
  await mkdir(lock);
  await x.fire('Stop');
  assert.ok(await readFile(path.join(x.dir,ownerStopMarkerName),'utf8'));
  assert.equal(await readFile(foreground,'utf8'),before,'Stop must wake the observer without a foreground checkpoint write');
  assert.match((await limited()).reason,/busy|interrupt|stopped|fence/i);
  await rm(lock,{recursive:true});
  await x.returned();
  assert.equal(x.cli(input.handoff.args,input).status,'LIMITED');
  assert.equal(await readFile(x.claim,'utf8'),stored);
  assert.deepEqual(JSON.parse(await readFile(foreground,'utf8')).seen,[]);
});

test('uses the live deadline and honors the outer reserve and maximum',async t=>{
  const clock=t.mock.method(Date,'now',()=>now);
  const x=await fixture(t);
  clock.mock.mockImplementation(()=>now+250);
  assert.deepEqual(await x.prepare([...targets].reverse()),
    {status:'PASS',waitArgs:{targets,timeout_ms:119750}});
  clock.mock.mockImplementation(()=>now);
  for(const [remaining,outerBudgetMs] of [[0,1500],[1000,1499],[900001,901000]]){
    const y=await fixture(t,{deadline:new Date(now+remaining).toISOString(),outerBudgetMs});
    const result=await y.prepare();
    assert.equal(result.status,'LIMITED');
    assert.match(result.reason,/bound/);
    y.plan.deadline=new Date(now+1).toISOString();
    await y.publish();
    assert.match((await y.prepare()).reason,/existing wait claim/);
  }
  const max=await fixture(t,{deadline:new Date(now+900000).toISOString(),outerBudgetMs:900500});
  assert.equal((await max.prepare()).waitArgs.timeout_ms,900000);
});

test('concurrent native admissions share the immutable claim with file wait',async t=>{
  const x=await fixture(t);
  t.mock.method(Date,'now',()=>now);
  const results=await Promise.all([x.prepare(),x.prepare()]);
  assert.deepEqual(results.map(r=>r.status).sort(),['LIMITED','PASS']);
  const original=await readFile(x.claim,'utf8');
  assert.deepEqual(JSON.parse(original).targets,targets);
  const parse=()=>({issues:[],returns:[],pendingReturnIds:[],routedReturnIds:[],routes:[]});
  const file=await waitForReturn(x.project,receipt,owner,parse);
  assert.match(file.reason,/live observer/);
  assert.equal(await readFile(x.claim,'utf8'),original);
  const y=await fixture(t,{deadline:new Date(now).toISOString()});
  assert.equal((await waitForReturn(y.project,receipt,owner,parse)).status,'LIMITED');
  y.plan.deadline=x.plan.deadline;
  await y.publish();
  assert.match((await y.prepare()).reason,/existing wait claim/);
});

test('pause and unbound owner do not grant a native wait',async t=>{
  t.mock.method(Date,'now',()=>now);
  const x=await fixture(t);
  await x.state('PAUSED');
  assert.deepEqual(await x.prepare(),{status:'PAUSED'});
  await x.state('RESUME');
  assert.match((await x.prepare()).reason,/existing wait claim/);
  const y=await fixture(t);
  await writeFile(path.join(y.project,'PROJECT_STATE.md'),'Guard foreground owner: other\n');
  assert.deepEqual(await y.prepare(),{status:'LIMITED',reason:'wait owner is not bound'});
});

test('missing, substituted, extra, or duplicate targets grant nothing',async t=>{
  t.mock.method(Date,'now',()=>now);
  const x=await fixture(t);
  for(const ids of [null,[],['worker-a'],['worker-a','foreign'],[...targets,'foreign'],['worker-a','worker-a']]){
    assert.match((await x.prepare(ids)).reason,/targets/);
  }
  for(const intended of [undefined,[],['worker-a','worker-a']]){
    x.plan.targets=intended;
    await x.publish();
    assert.match((await x.prepare()).reason,/targets/);
  }
  await assert.rejects(readFile(x.claim),{code:'ENOENT'});
  x.plan.targets=targets;
  await x.publish();
  assert.equal((await x.prepare()).status,'PASS');
});

function hostBinding(deadline,selector='named',outerBudgetMs=120500,actor='/root/reviewer'){
  const a={work:'task',revision:'accepted',actor,
    spawnProfile:{source:'accepted-profile',model:'fixture-model',effort:'low'}};
  const handoff=evaluateWorkRouting({...a,orchestrator:owner,boundary:'work-routing',
    operation:'verify',evidenceNeed:'investigation',purpose:'Independent review',
    source:'accepted artifact',expectedOutput:'Review verdict'},{
    compileSpawn:true,acceptedAssignment:{...a,observation:{receipt,deadline,outerBudgetMs}}
  }).afterDispatch;
  return {handoff,binding:{dispatchKey:handoff?.dispatchKey,actor,handle:'/root/reviewer',selector}};
}
const admit=(project,input,session=owner)=>prepareNativeWait(project,undefined,session,undefined,input);
const noReturns=()=>({issues:[],returns:[],pendingReturnIds:[],routedReturnIds:[],routes:[]});

test('dispatch rejects substitutions and grants at most one admission across selector shapes',async t=>{
  t.mock.method(Date,'now',()=>now);
  const x=await fixture(t);
  await rm(path.join(x.project,'.vydykhai','manager-wait-plan.json'));
  const input=hostBinding(x.plan.deadline);
  for(const delta of [{dispatchKey:'stale'},{handle:'/root/../foreign'},{handle:'/root'},{handle:owner},
    {handle:'3bd8867d-51ba-4daf-a885-c50e5f9c650a'},{actor:'/root/other-valid'},
    {handle:null},{selector:undefined},{selector:'unsupported'}]){
    const r=await admit(x.project,{...input,binding:{...input.binding,...delta}});
    assert.equal(r.status,'LIMITED');assert.equal(r.waitArgs,undefined);
  }
  const swapped={...input.binding,handle:'/root/substitute',selector:'any'};
  assert.match((await admit(x.project,{...input,binding:swapped})).reason,/actor mismatch/);
  for(const key of ['receipt','deadline','outerBudgetMs']){
    const changed=structuredClone(input);
    changed.handoff.dispatch.observation[key]=key==='receipt'?'another':
      key==='deadline'?new Date(now+110000).toISOString():120501;
    assert.match((await admit(x.project,changed)).reason,/handoff mismatch/);
  }
  const stale=hostBinding(x.plan.deadline);
  stale.handoff=hostBinding(new Date(now+110000).toISOString()).handoff;
  assert.match((await admit(x.project,stale)).reason,/handoff mismatch/);
  assert.match((await admit(x.project,input,'other')).reason,/owner mismatch/);
  await assert.rejects(readFile(x.claim),{code:'ENOENT'});
  const any={...input,binding:{...input.binding,selector:'any'}};
  const waits=await Promise.all([admit(x.project,input),admit(x.project,any)]);
  assert.deepEqual(waits.map(r=>r.status).sort(),['LIMITED','PASS']);
  const grant=waits.find(r=>r.status==='PASS');
  assert.deepEqual(grant.waitArgs,{...(waits[0]===grant?{targets:['/root/reviewer']}:{}),timeout_ms:120000});
  assert.deepEqual(grant.reviewDispatch,{receipt,actor:'/root/reviewer'});
  const retry=await admit(x.project,{...input,binding:swapped});
  assert.match(retry.reason,/existing wait claim/);
  assert.equal(retry.waitArgs,undefined);
  assert.deepEqual(retry.reviewDispatch,grant.reviewDispatch);
  assert.deepEqual(retry.onSettled,grant.onSettled);
  assert.deepEqual(retry.returnTrigger,grant.returnTrigger);
  assert.match((await admit(x.project,any)).reason,/existing wait claim/);

  const y=await fixture(t);
  const mapped=hostBinding(y.plan.deadline,'named',120500,'accepted-reviewer');
  mapped.binding.handle='3bd8867d-51ba-4daf-a885-c50e5f9c650a';
  const mappedGrant=await admit(y.project,mapped);
  assert.deepEqual(mappedGrant.waitArgs.targets,[mapped.binding.handle]);
  assert.deepEqual(mappedGrant.reviewDispatch,{receipt,actor:mapped.binding.handle});
});

test('dispatch timeout or silence retains the same receipt, deadline and review actor without re-arm',async t=>{
  const clock=t.mock.method(Date,'now',()=>now);
  const x=await fixture(t);
  const input=hostBinding(x.plan.deadline,'any');
  const grant=await admit(x.project,input);
  assert.deepEqual(grant.waitArgs,{timeout_ms:120000});
  assert.deepEqual(grant.onUnmatchedEvent,{
    ifSupported:'CONTINUE_ORIGINAL_HANDLE',rearmAuthorized:false,
    otherwise:{status:'LIMITED',returnTrigger:{
      event:'DURABLE_RETURN',owner,receipt,actor:'/root/reviewer',args:grant.onSettled
    }}
  });
  clock.mock.mockImplementation(()=>now+120001);
  const settled=await waitForReturn(x.project,receipt,owner,noReturns);
  assert.equal(settled.status,'LIMITED');
  assert.deepEqual(settled.reviewDispatch,grant.reviewDispatch);
  assert.deepEqual(settled.returnTrigger,grant.onUnmatchedEvent.otherwise.returnTrigger);
  assert.equal(settled.deadline,x.plan.deadline);
  assert.match((await admit(x.project,input)).reason,/existing wait claim/);
  for(const [when,budget] of [[now,120500],[now+1020002,1000000],[now+240001,120499]]){
    assert.equal(hostBinding(new Date(when).toISOString(),'any',budget).handoff,undefined);
  }
  const z=await fixture(t);
  await writeFile(path.join(z.project,'PROJECT_STATE.md'),'Guard foreground owner: other\n');
  assert.match((await admit(z.project,hostBinding(new Date(now+240000).toISOString(),'any',241000))).reason,/not bound/);
});

test('a paused claimed dispatcher retains the original reviewer and Return trigger',async t=>{
  t.mock.method(Date,'now',()=>now);
  const x=await fixture(t);
  await x.state('PAUSED');
  const input=hostBinding(x.plan.deadline);
  const paused=await admit(x.project,input);
  assert.equal(paused.status,'PAUSED');
  assert.equal(paused.waitArgs,undefined);
  assert.deepEqual(paused.reviewDispatch,{receipt,actor:'/root/reviewer'});
  const settled=await waitForReturn(x.project,receipt,owner,noReturns);
  assert.equal(settled.status,'PAUSED');
  assert.deepEqual(settled.reviewDispatch,paused.reviewDispatch);
  assert.deepEqual(settled.returnTrigger,paused.returnTrigger);
  assert.deepEqual(settled.onSettled,paused.onSettled);
  await x.state('RESUME');
  const retry=await admit(x.project,input);
  assert.equal(retry.status,'LIMITED');
  assert.equal(retry.waitArgs,undefined);
  assert.deepEqual(retry.reviewDispatch,paused.reviewDispatch);
});

test('installed CLI binds a logical handle from stdin and reconciles only the matching durable Return',async t=>{
  const x=await fixture(t);
  await rm(path.join(x.project,'.vydykhai','manager-wait-plan.json'));
  await cp(fileURLToPath(new URL('../scripts',import.meta.url)),path.join(x.project,'scripts'),{recursive:true});
  await writeFile(path.join(x.project,'.vydykhai-lock.json'),'{}');
  const run=(args,input)=>spawnSync(process.execPath,[path.join(x.project,'scripts','vydykhai.mjs'),...args],{
    encoding:'utf8',timeout:10000,input,env:{...process.env,VYDYKHAI_SESSION_ID:owner}});
  const deadline=new Date(Date.now()+120000).toISOString(), input=hostBinding(deadline);
  const native=run(input.handoff.args,JSON.stringify(input));
  assert.equal(native.status,0,native.stderr||native.stdout);
  const grant=JSON.parse(native.stdout);
  assert.deepEqual(grant.waitArgs.targets,['/root/reviewer']);
  const a=input.handoff.dispatch, {work,revision,actor,spawnProfile,observation}=a;
  const routing={orchestrator:owner,operation:'verify',evidenceNeed:'investigation',purpose:'Review',source:'candidate',expectedOutput:'verdict'};
  for(const resume of [false,true]){
    const save=async(name,v)=>{const p=path.join(x.project,name);await writeFile(p,JSON.stringify(v));return p;};
    const assignment=await save('assignment.json',{work,revision,actor,spawnProfile,observation,...(resume?{previousTurnId:'prior'}:{routing})});
    const args=resume?['--worker-resume','--input',await save('route.json',{...routing,work,revision,actor,spawnProfile,boundary:'work-routing'}),
      '--activity',await save('activity.json',{work,revision,actor,status:'IDLE',turnId:'prior',model:spawnProfile.model,effort:spawnProfile.effort,
        evidence:'native turn',observedAt:new Date().toISOString()})]:['--worker-spawn'];
    const refused=run(['action-receipt',...args,'--receipt',assignment]);
    assert.equal(refused.status,2,refused.stderr);
    assert.match(JSON.parse(refused.stdout).reason,resume?/cannot verify/:/already claimed/);
    assert.doesNotMatch(refused.stdout,/spawnArgs|resumeArgs/);
  }
  const outbox=path.join(x.project,'.vydykhai','guard-outbox.md');
  const returned=id=>[
    '<!-- vydykhai:return-sync v1 -->','Status: CHECKPOINT_READY','Return receipt id: '+id,
    'Return lifecycle: WRITTEN','Task / context / PR / commit / artifact: task / /root/reviewer',
    'Memory candidates: none','Artifact disposition: retained','Recommended orchestrator next action: review',
    '<!-- vydykhai:return-sync:end -->',''
  ].join('\n');
  await writeFile(outbox,returned('different'));
  const silence=run(grant.onSettled);
  assert.equal(silence.status,2,silence.stderr||silence.stdout);
  assert.equal(JSON.parse(silence.stdout).status,'LIMITED');
  await writeFile(outbox,returned('different')+returned(receipt));
  const reconciled=run(grant.onSettled);
  assert.equal(reconciled.status,0,reconciled.stderr||reconciled.stdout);
  const result=JSON.parse(reconciled.stdout);
  assert.equal(result.status,'RETURN');
  assert.deepEqual(result.changed,[[receipt,'CHECKPOINT_READY']]);
  assert.deepEqual(result.reviewDispatch,grant.reviewDispatch);
  assert.equal(result.owner,owner);
  assert.equal(result.application,'PENDING');
  assert.deepEqual(result.returnApplication,{args:['action-receipt','--input'],boundary:'return-application',receiptId:receipt});
  assert.equal(result.replayAuthorized,false);
  assert.equal(JSON.parse(run(grant.onSettled).stdout).status,'APPLICATION_PENDING');
});
