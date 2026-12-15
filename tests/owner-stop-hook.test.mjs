import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,realpath,rm,writeFile,copyFile,symlink,cp} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import os from 'node:os';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {installOpenHook,foregroundState,ownerStopMarkerName,portableGuard} from '../scripts/project-guard-open.mjs';
import {createReturnRoute,createReturnSync,parseDurableOutboxComment as parse,readProductionContinuation as readContinuation} from '../scripts/vydykhai.mjs';
import {guardedNativeTool,waitClaimName} from '../scripts/project-guard-open.mjs';
import {prepareNativeWait,waitForReturn} from '../scripts/manager-event-wait.mjs';

const session='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',owner='codex://threads/'+session;
async function project(t){
  const root=await mkdtemp(path.join(await realpath(os.tmpdir()),'owner-stop-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  return root;
}
test('empty source locator cannot bind a local owner',async t=>{
  const root=await project(t), dir=path.join(root,'.vydykhai');
  await mkdir(dir);await writeFile(path.join(dir,'guard-state-source.json'),'');
  await writeFile(path.join(root,'PROJECT_STATE.md'),'Orchestrator health: HEALTHY | Context: '+owner+' | Profile: selected');
  await assert.rejects(portableGuard(root,{session,receipt:'r',bindingOnly:true}),/Invalid State binding/);
});
test('state-selected launch consumes the pinned receipt, never the separate waiting lease',async t=>{
  const root=await project(t), dir=path.join(root,'.vydykhai');
  await mkdir(dir);await installOpenHook(root);
  await cp(fileURLToPath(new URL('../scripts',import.meta.url)),path.join(root,'scripts'),{recursive:true});
  await writeFile(path.join(root,'.vydykhai-lock.json'),'{}');
  const receipt={work:'B',actor:'executor',revision:'brief',spawnProfile:{model:'worker-model',effort:'low',source:'selected'},
    observation:{receipt:'result-B',deadline:new Date(Date.now()+120000).toISOString(),outerBudgetMs:121000},
    routing:{orchestrator:owner,operation:'implement',evidenceNeed:'investigation',purpose:'new outcome',source:'brief',expectedOutput:'result'}};
  const raw=JSON.stringify(receipt), ref={actionId:'next-B',file:'launch-B.json',sha256:createHash('sha256').update(raw).digest('hex')};
  const next={schemaVersion:1,id:'next-B',work:'B',owner,state:'READY',action:'dispatch B',evidence:'accepted assignment',launchReceipt:ref};
  const render=(nba,lease='PREPARED')=>['Orchestrator health: HEALTHY | Context: '+owner+' | Profile: selected','Human attention: NONE',
    '## Execution Leases','| Work | State | Owner / context |','| A | WAITING | other |','| B | '+lease+' | executor |',
    '## Pending Return Inbox','## Next-Best-Action','```json',JSON.stringify(nba),'```','<!-- vydykhai:project-state:end -->'].join('\n');
  const file=path.join(root,'PROJECT_STATE.md'), body=render(next);
  await writeFile(path.join(dir,ref.file),raw);await writeFile(file,body);
  const run=(...args)=>spawnSync(process.execPath,[path.join(root,'scripts/vydykhai.mjs'),'action-receipt','--worker-spawn',...args],{
    encoding:'utf8',env:{...process.env,CODEX_THREAD_ID:session,VYDYKHAI_SESSION_ID:session}});
  const fire=name=>portableGuard(root,{session,readContinuation,event:{hook_event_name:name,turn_id:'live-turn',stop_hook_active:false}});
  const denied=run();assert.equal(denied.status,2,denied.stderr||denied.stdout);
  const unavailable=JSON.parse(denied.stdout);assert.match(unavailable.reason,/No open owner turn/);
  assert.equal(unavailable.spawnArgs,undefined);assert.equal(unavailable.afterDispatch,undefined);
  await fire('UserPromptSubmit');
  const evt={...receipt,observation:{receipt:'result-B',delivery:'host-event'}};
  const eventRaw=JSON.stringify(evt), eventFile=path.join(root,'activity.json');
  const eventBody=render({...next,launchReceipt:{...ref,sha256:createHash('sha256').update(eventRaw).digest('hex')}});
  await writeFile(path.join(dir,ref.file),eventRaw);await writeFile(file,eventBody);
  const delivery={work:'B',revision:'brief',actor:'executor',owner:session,receipt:'result-B',
    resultEvidence:'host result locator',earlyStopEvidence:'host stop locator',ownerWakeEvidence:'owner resumed on terminal event'};
  const {ownerWakeEvidence,...workerOnly}=delivery;
  await writeFile(eventFile,JSON.stringify({eventDelivery:workerOnly}));
  const noWake=run('--activity',eventFile), held=JSON.parse(noWake.stdout);
  assert.equal(noWake.status,2);assert.equal(held.status,'LIMITED');
  assert.equal(held.ownerNext,'BIND_RETURN_ROUTE');assert.equal(held.spawnArgs,undefined);
  assert.equal(held.afterDispatch,undefined);
  for(const work of ['A','B']){
    await writeFile(eventFile,JSON.stringify({eventDelivery:{...delivery,work}}));
    const cmd=run('--activity',eventFile), out=JSON.parse(cmd.stdout);
    if(work==='A'){
      assert.equal(cmd.status,2);assert.equal(out.ownerNext,'BIND_RETURN_ROUTE');assert.equal(out.spawnArgs,undefined);
    }else{
      assert.equal(cmd.status,0,cmd.stderr||cmd.stdout);assert.equal(out.afterDispatch.status,'ON_HOST_EVENT');
      assert.equal(out.afterDispatch.actor,'executor');
    }
    assert.equal(await readFile(file,'utf8'),eventBody);
  }
  await writeFile(path.join(dir,ref.file),raw);await writeFile(file,body);
  const r=run();assert.equal(r.status,0,r.stderr||r.stdout);const plan=JSON.parse(r.stdout);
  assert.deepEqual(plan.spawnArgs,{model:'worker-model',reasoning_effort:'low',fork_context:false,
    message:JSON.stringify({work:'B',revision:'brief',actor:receipt.actor,...receipt.routing,receipt:'result-B'})});
  const brief='one accepted group\nwith memory references and all checks\n';
  const put=async value=>{
    const pinned=JSON.stringify({...receipt,brief:value});
    await writeFile(path.join(dir,ref.file),pinned);
    await writeFile(file,render({...next,launchReceipt:{...ref,sha256:createHash('sha256').update(pinned).digest('hex')}}));
  };
  await put(brief);
  assert.equal(JSON.parse(run().stdout).spawnArgs.message,brief);
  const copy=path.join(root,'external.json');
  await copyFile(path.join(dir,ref.file),copy);
  assert.equal(JSON.parse(run('--receipt',copy).stdout).spawnArgs.message,brief);
  await writeFile(copy,JSON.stringify({...receipt,brief:brief+'changed'}));
  assert.equal(JSON.parse(run('--receipt',copy).stdout).spawnArgs,undefined);
  await writeFile(path.join(dir,ref.file),raw);
  assert.equal(JSON.parse(run().stdout).spawnArgs,undefined);
  for(const invalid of [null,' ', 'x'.repeat(32769)]){
    await put(invalid);assert.equal(JSON.parse(run().stdout).spawnArgs,undefined);
  }
  const observed={...receipt,brief,observation:{...receipt.observation,delivery:'local-outbox',receipt:'file-return'}};
  const localRaw=JSON.stringify(observed);
  const localBody=render({...next,launchReceipt:{...ref,sha256:createHash('sha256').update(localRaw).digest('hex')}});
  await writeFile(path.join(dir,ref.file),localRaw);await writeFile(file,localBody);
  const lh=JSON.parse(run().stdout).afterDispatch;
  assert.equal(lh.status,'AWAIT_LOCAL_RETURN');
  const packetLocal={handoff:lh,binding:{dispatchKey:lh.dispatchKey,actor:'executor',handle:'executor',workerThreadId:'worker-thread',ownerTurnId:'live-turn'}};
  const receive=(read=readContinuation)=>waitForReturn(root,'file-return',session,parse,packetLocal,read);
  await writeFile(file,body);
  assert.equal((await receive()).status,'LIMITED','do not arm after State changed');
  await writeFile(file,localBody);
  const legacyPlan=path.join(dir,'manager-wait-plan.json'), oldPlan=JSON.stringify({owner:session,receipt:'another-job'});
  await writeFile(legacyPlan,oldPlan);
  await writeFile(path.join(dir,'guard-outbox.md'),localReport('file-return',JSON.stringify(['B','brief','executor','worker-thread'])));
  let scans=0;
  assert.equal((await receive(route=>{
    if(++scans===2)writeFileSync(file,body);
    return readContinuation(route);
  })).status,'LIMITED','a superseding State at publication cannot deliver or consume a Return');
  const guardState=()=>readFile(path.join(dir,'guard-foreground.json'),'utf8').then(JSON.parse);
  assert.ok(!(await guardState()).seen.some(([id])=>id==='file-return'));
  // Use a distinct receipt after the interrupted handoff; never re-arm its claim.
  observed.observation.receipt='new-return';
  const renewed=JSON.stringify(observed);
  await writeFile(path.join(dir,ref.file),renewed);
  await writeFile(file,render({...next,launchReceipt:{...ref,sha256:createHash('sha256').update(renewed).digest('hex')}}));
  const newer=JSON.parse(run().stdout).afterDispatch;
  const packetNew={handoff:newer,binding:{...packetLocal.binding,dispatchKey:newer.dispatchKey}};
  const armed=async()=>{
    const claim=path.join(dir,waitClaimName(session,'new-return'));
    for(let i=0;i<200;i++){
      if(await readFile(claim).catch(e=>{if(e.code!=='ENOENT')throw e;}))return;
      await new Promise(r=>setTimeout(r,15));
    }
    assert.fail('observer never published its claim');
  };
  const observe=()=>waitForReturn(root,'new-return',session,parse,packetNew,readContinuation);
  const wake=observe();
  await Promise.race([armed(),wake.then(result=>assert.fail('observer ended before arming: '+JSON.stringify(result)))]);
  await writeFile(path.join(dir,'guard-outbox.md'),localReport('new-return',JSON.stringify(['B','brief','executor','worker-thread'])));
  assert.equal((await wake).status,'RETURN');
  assert.equal((await observe()).status,'APPLICATION_PENDING');
  assert.equal(await readFile(legacyPlan,'utf8'),oldPlan);
  await writeFile(path.join(dir,ref.file),raw);await writeFile(file,body);
  assert.equal(plan.afterDispatch.dispatch.observation.receipt,'result-B');
  assert.equal(await readFile(file,'utf8'),body);assert.equal(plan.executionProven,false);
  const handoff=plan.afterDispatch, packet={handoff,binding:{dispatchKey:handoff.dispatchKey,actor:'executor',handle:'/root/executor',selector:'named'}};
  const opened=JSON.parse(await readFile(path.join(dir,'guard-foreground.json'))).ownerTurn;
  assert.equal(opened.wait,undefined,'preflight must not spend the wait admission');
  assert.equal((await prepareNativeWait(root,undefined,session,undefined,packet)).status,'PASS');
  const other=await portableGuard(root,{session,receipt:'other',checkNativeWait:true,bindingOnly:true});
  assert.equal(other.status,'LIMITED');assert.match(other.reason,/Outstanding native wait/);
  await fire('Stop');
  assert.equal((await portableGuard(root,{session,receipt:'other',checkNativeWait:true,bindingOnly:true})).status,'LIMITED');
  for(const bad of [render({...next,launchReceipt:undefined}),render({...next,launchReceipt:{...ref,actionId:'old'}}),
    render({...next,launchReceipt:{...ref,file:'../old.json'}}),render({...next,launchReceipt:{...ref,sha256:'0'.repeat(64)}}),
    render(next,'WORKING'),body.replace('Human attention: NONE','Human attention: WAIT'),body.replace('| executor |','| someone |')]){
    await writeFile(file,bad);const refused=run();assert.equal(refused.status,2,refused.stderr||refused.stdout);
    assert.equal(JSON.parse(refused.stdout).spawnArgs,undefined);assert.equal(await readFile(file,'utf8'),bad);
  }
  const drift=await portableGuard(root,{session,receipt:'result-B',bindingOnly:true,expectedStateSha256:createHash('sha256').update(body).digest('hex')});
  assert.equal(drift.status,'LIMITED');assert.match(drift.reason,/changed/);
  const opts={session,readContinuation,launchInput:true};
  await foregroundState(root,{...opts,launchInput:false,url:'https://github.com/example/project/issues/9',fetchState:async()=>body});
  const selected=await foregroundState(root,{...opts,fetchState:async()=>body});
  assert.deepEqual(selected.receipt,receipt);
  const withGuard=flag=>async()=>body+'\n'+flag;
  const pause=withGuard('Project Guard: PAUSED');
  assert.equal((await portableGuard(root,{session,receipt:'result-B',bindingOnly:true,fetchState:pause})).status,'PAUSED');
  for(const fetchState of [pause,async()=>body,withGuard('Project Guard: RESUME\nProject Guard: PAUSED')])
    await assert.rejects(foregroundState(root,{...opts,fetchState}),/pause\/attention/);
  const resume=withGuard('Project Guard: RESUME');
  assert.deepEqual((await foregroundState(root,{...opts,fetchState:resume})).receipt,receipt);
  assert.equal((await portableGuard(root,{session,receipt:'result-B',bindingOnly:true,localReturn:{},fetchState:resume})).status,'OWNER_BOUND');
  await writeFile(file,body);
  await assert.rejects(foregroundState(root,{...opts,fetchState:async()=>render({...next,launchReceipt:undefined})+'\nProject Guard: RESUME'}),/Bind the accepted/);
  await assert.rejects(foregroundState(root,{...opts,fetchState:async()=>{throw Error('offline');}}),/offline/);
});

function localReport(receipt,source='work / executor / candidate'){
  return createReturnSync({status:'NEEDS_FIXES',returnReceiptId:receipt,taskContextArtifact:source,
    memoryCandidates:'keep decision sources',artifactDisposition:'retain findings',recommendedNextAction:'review findings'});
}

test('LIMITED owner can identify a delayed Return without configuring hooks or claiming a different action',async t=>{
  const root=await project(t),dir=path.join(root,'.vydykhai');
  await mkdir(dir);
  const next={schemaVersion:1,id:'wait',work:'A',owner,state:'WAITING',action:'receive verdict',evidence:'accepted review',resumeWhen:'verdict'};
  const state=['Orchestrator health: HEALTHY | Context: '+owner+' | Profile: selected','Human attention: NONE',
    '## Execution Leases','| Work | State | Owner / context |','| A | WAITING | executor |',
    '## Pending Return Inbox','## Next-Best-Action','```json',JSON.stringify(next),'```','<!-- vydykhai:project-state:end -->'].join('\n');
  const source='https://github.com/example/project/issues/9';
  const options={session,url:source,readContinuation,fetchState:async()=>state,parse};
  await writeFile(path.join(dir,'guard-outbox.md'),localReport('late','A / executor / candidate'));
  const mismatch=await foregroundState(root,{...options,expectWork:'B',parse:()=>assert.fail('wrong inbox')});
  assert.equal(mismatch.reason,'WORK_MISMATCH');assert.equal(mismatch.handoff,undefined);
  const matched=await foregroundState(root,{...options,expectWork:'A'});
  assert.equal(matched.status,'OWNER_READBACK_ONLY');assert.equal(matched.executionAuthorized,false);
  assert.deepEqual(matched.handoff.candidates,['late']);
  const paused=await foregroundState(root,{...options,expectWork:'A',fetchState:async()=>state+'\nProject Guard: PAUSED'});
  assert.deepEqual(paused.handoff,{next:'HOLD'});
  await assert.rejects(foregroundState(root,{...options,session:'bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee',expectWork:'A'}),/unresolved/);
  await assert.rejects(foregroundState(root,{...options,launchInput:true,expectWork:'A'}),/read-only/);
  await assert.rejects(foregroundState(root,options),/not installed/);
  for(const name of ['guard-state-source.json','guard-foreground.json'])await assert.rejects(readFile(path.join(dir,name)),{code:'ENOENT'});
  const lock=path.join(root,'.vydykhai-lock.json'),unknown=JSON.stringify({ownerHandoff:{id:'pending',before:null}});
  await writeFile(lock,unknown);await installOpenHook(root);
  const enrolled=await foregroundState(root,options);
  assert.equal(enrolled.status,'CONFIGURED_STATE_BOUND');assert.equal(enrolled.handoff.next,'OWNER_HANDOFF_PENDING');
  assert.equal(JSON.parse(await readFile(path.join(dir,'guard-state-source.json'))).url,source);
  assert.equal((await foregroundState(root,{...options,url:undefined})).reason,'PRE_UPDATE_WORK_UNCONFIRMED');
  assert.equal(await readFile(lock,'utf8'),unknown);
});

test('local Return preflight rejects current and historical receipts without consuming other reports',async t=>{
  const root=await project(t),dir=path.join(root,'.vydykhai'),receipt='target';
  await mkdir(dir);
  await writeFile(path.join(root,'PROJECT_STATE.md'),'Guard foreground owner: '+session+'\n');
  const outbox=path.join(dir,'guard-outbox.md'),stateFile=path.join(dir,'guard-foreground.json');
  const target=localReport(receipt),other=localReport('other');
  const route=createReturnRoute({returnReceiptId:receipt,consumer:session,routedNextAction:'review fixes',evidence:'owner decision'});
  const preflight=(extra={})=>portableGuard(root,{session,receipt,bindingOnly:true,parse,localReturn:{fresh:true},...extra});
  await writeFile(outbox,other);
  const bound=await preflight();
  assert.equal(bound.status,'OWNER_BOUND');assert.match(bound.ownerFence,/^[a-f0-9]{64}$/);
  assert.equal((await preflight({session:'stranger'})).status,'LIMITED');
  assert.equal((await preflight({parse:undefined})).status,'LIMITED');
  await assert.rejects(readFile(stateFile),{code:'ENOENT'});

  for(const body of [target,other+'\n'+target+'\n'+route]){
    await writeFile(outbox,body);
    assert.match((await preflight()).reason,/already exists/);
    await assert.rejects(readFile(stateFile),{code:'ENOENT'});
  }
  // A routed report in the old cursor is not in seen, but still bars receipt reuse.
  assert.equal((await portableGuard(root,{session,parse,receipt})).status,'APPLICATION_PENDING');
  const saved=await readFile(stateFile,'utf8');
  assert.deepEqual(JSON.parse(saved).seen,[]);
  await writeFile(outbox,other);
  assert.match((await preflight()).reason,/already exists/);
  assert.equal(await readFile(stateFile,'utf8'),saved);
  assert.deepEqual((await portableGuard(root,{session,parse})).changed,[['other','NEEDS_FIXES']]);
  await writeFile(outbox,'');
  await portableGuard(root,{session,parse});
  assert.match((await preflight({receipt:'other'})).reason,/already exists/);
  await writeFile(outbox,target+'\n'+route);
  assert.equal((await portableGuard(root,{session,parse,receipt,localReturn:{}})).status,'APPLICATION_PENDING');
  await writeFile(outbox,'');
  assert.match((await preflight()).reason,/already exists/,'a scoped observation must retain routed target history');
});

test('local Return observation validates fence and exact target source before acknowledging',async t=>{
  const root=await project(t),dir=path.join(root,'.vydykhai'),receipt='target';
  await mkdir(dir);
  const stateFile=path.join(dir,'guard-foreground.json'),outbox=path.join(dir,'guard-outbox.md');
  await writeFile(path.join(root,'PROJECT_STATE.md'),'Guard foreground owner: '+session+'\n');
  const source='work / executor / candidate',other=localReport('other',source);
  const call=(localReturn,extra={})=>portableGuard(root,{session,receipt,parse,localReturn,...extra});
  // Dispatch preflight may have no host turn; the actual enclosing wait can supply it.
  const preflight=await call({fresh:true},{bindingOnly:true});
  assert.equal(preflight.status,'OWNER_BOUND');
  const fence=preflight.ownerFence,turn='actual-foreground-wait';
  await writeFile(outbox,other+'\n'+localReport(receipt,'work / another / candidate'));
  const unexpectedParse=()=>assert.fail('invalid fence must fail before parsing the outbox');
  assert.match((await call({fence:'0'.repeat(64),turn,source},{parse:unexpectedParse})).reason,/fence/);
  assert.match((await call({fence,turn,source})).reason,/source/);
  await assert.rejects(readFile(stateFile),{code:'ENOENT'});

  await writeFile(outbox,other);
  assert.equal((await call({fence,turn,source})).status,'QUIET');
  const waiting=JSON.parse(await readFile(stateFile,'utf8'));
  assert.deepEqual(waiting.seen,[]);assert.equal(waiting.ownerTurn,undefined);
  await writeFile(outbox,other+'\n'+localReport(receipt,source));
  const file=path.join(root,'PROJECT_STATE.md'),route=await readFile(file,'utf8');
  const expectedStateSha256=createHash('sha256').update(route).digest('hex');
  const raced=await call({fence,turn,source},{expectedStateSha256,parse:body=>{
    writeFileSync(file,route+'Changed assignment\n');return parse(body);
  }});
  assert.equal(raced.status,'LIMITED');assert.match(raced.reason,/State changed/);
  assert.deepEqual(JSON.parse(await readFile(stateFile,'utf8')).seen,[]);
  await writeFile(file,route);
  const observed=await call({fence,turn,source});
  assert.deepEqual(observed,{status:'RETURN',changed:[[receipt,'NEEDS_FIXES']],application:'PENDING'});
  assert.equal((await call({fence,turn,source})).status,'APPLICATION_PENDING');
  await writeFile(outbox,other+'\n'+localReport(receipt,'work / executor / different'));
  assert.match((await call({fence,turn,source})).reason,/source/);
  assert.deepEqual((await call({fence,turn,source},{receipt:'other'})).changed,[['other','NEEDS_FIXES']]);
});

test('local Return fences follow host turns, Stop and authoritative source generation',async t=>{
  const root=await project(t),dir=path.join(root,'.vydykhai'),receipt='target';
  await mkdir(dir);
  const locator=path.join(dir,'guard-state-source.json'),url='https://github.com/example/project/issues/9';
  const generation='11111111-2222-3333-4444-555555555555';
  await writeFile(locator,JSON.stringify({session,url,generation}));
  const route='Orchestrator health: HEALTHY | Context: '+owner+' | Profile: selected\n';
  let offline=false;
  const fetchState=async()=>{if(offline)throw Error('offline');return route;};
  const options={session,fetchState,readContinuation};
  const fire=(hook_event_name,turn_id)=>portableGuard(root,{...options,event:{hook_event_name,turn_id}});
  const bind=localReturn=>portableGuard(root,{...options,receipt,bindingOnly:true,localReturn});
  const noHook=await bind({turn:'host-one'});
  assert.equal(noHook.status,'OWNER_BOUND');
  assert.deepEqual(await bind({fence:noHook.ownerFence}),noHook);
  await fire('UserPromptSubmit','host-one');
  const open=await bind({turn:'host-one'});
  assert.equal(open.status,'OWNER_BOUND');assert.notEqual(open.ownerFence,noHook.ownerFence);
  assert.match((await bind({turn:'host-two'})).reason,/open owner turn/);
  offline=true;await assert.rejects(fire('Stop','host-one'),/offline/);offline=false;
  assert.match((await bind({turn:'host-one'})).reason,/already stopped/);
  assert.match((await bind({fence:open.ownerFence})).reason,/fence/);
  const enclosing=await bind({turn:'host-two'});
  assert.equal(enclosing.status,'OWNER_BOUND');
  await fire('Stop','host-two');
  assert.match((await bind({turn:'host-two',fence:enclosing.ownerFence})).reason,/already stopped/);
  assert.match((await bind({turn:'host-three',fence:enclosing.ownerFence})).reason,/fence/);
  assert.match((await bind({turn:'host-one'})).reason,/already stopped/);
  const prior=await bind({});
  assert.equal(prior.status,'OWNER_BOUND');
  await writeFile(locator,JSON.stringify({session,url,generation:'22222222-2222-3333-4444-555555555555'}));
  assert.match((await bind({fence:prior.ownerFence})).reason,/fence/);
  const renewed=await bind({});
  assert.equal(renewed.status,'OWNER_BOUND');
  await writeFile(locator,JSON.stringify({session,url:url+'0',generation:'22222222-2222-3333-4444-555555555555'}));
  assert.match((await bind({fence:renewed.ownerFence})).reason,/fence/);
  const beforeEviction=await bind({});
  for(let i=0;i<32;i++)await fire('Stop','later-'+i);
  const history=JSON.parse(await readFile(path.join(dir,'guard-foreground.json'),'utf8')).ownerStopHistory;
  assert.equal(history.recent.length,16);
  assert.equal(history.epoch,34);
  assert.equal(history.recent.some(([,turn])=>turn==='host-two'),false);
  await fire('Stop','host-two');
  assert.match((await bind({fence:beforeEviction.ownerFence})).reason,/fence/,'a repeated last Stop ID cannot revive an old fence');
});

test('owner Stop under lock contention interrupts an in-flight local Return without a prompt callback',async t=>{
  const root=await project(t),dir=path.join(root,'.vydykhai'),receipt='target',turn='enclosing-turn';
  await mkdir(dir);
  await writeFile(path.join(root,'PROJECT_STATE.md'),'Guard foreground owner: '+session+'\n');
  const call=(localReturn,extra={})=>portableGuard(root,{session,receipt,parse,localReturn,...extra});
  const preflight=await call({fresh:true},{bindingOnly:true});
  assert.equal(preflight.status,'OWNER_BOUND');
  await writeFile(path.join(dir,'guard-outbox.md'),localReport(receipt));
  const moduleUrl=new URL('../scripts/project-guard-open.mjs',import.meta.url).href;
  const fireStopDuringParse=text=>{
    const stopped=spawnSync(process.execPath,['--input-type=module','-e',
      `import {portableGuard} from ${JSON.stringify(moduleUrl)};
       const [project,session,turn]=process.argv.slice(1);
       const result=await portableGuard(project,{session,event:{hook_event_name:'Stop',turn_id:turn}});
       console.log(JSON.stringify(result));`,root,session,turn],{encoding:'utf8',timeout:5000});
    assert.equal(stopped.status,0,stopped.stderr);
    assert.match(JSON.parse(stopped.stdout).reason,/busy or interrupted/);
    return parse(text);
  };
  const observed=await call({turn,fence:preflight.ownerFence},{parse:fireStopDuringParse});
  assert.equal(observed.status,'LIMITED');assert.match(observed.reason,/interrupted by owner Stop/);
  await assert.rejects(readFile(path.join(dir,'guard-foreground.json')),{code:'ENOENT'});
  const marker=JSON.parse(await readFile(path.join(dir,ownerStopMarkerName),'utf8'));
  assert.equal(marker.session,session);assert.equal(marker.turn,turn);
  assert.match((await call({turn},{bindingOnly:true})).reason,/already stopped/);
  assert.match((await call({turn:'next',fence:preflight.ownerFence},{bindingOnly:true})).reason,/fence/);
});
test('installed callback uses fresh owner progress once, without granting authority or consuming Returns',async t=>{
  const root=await project(t),dir=path.join(root,'scripts'),hook=path.join(dir,'project-guard-hook.mjs');
  await mkdir(dir);
  await copyFile(new URL('../scripts/project-guard-hook.mjs',import.meta.url),hook);
  for(const name of ['project-guard-open.mjs','vydykhai.mjs']){
    await symlink(fileURLToPath(new URL('../scripts/'+name,import.meta.url)),path.join(dir,name));
  }
  function invoke(kind,overrides={}){
    const run=spawnSync(process.execPath,[hook],{encoding:'utf8',input:JSON.stringify({
      cwd:root,session_id:session,turn_id:'turn',hook_event_name:kind,stop_hook_active:false,...overrides})});
    assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout.trim()||'{}');
  }
  async function state(id,{status='READY',guard='ACTIVE',attention='NONE',lease='PREPARED',work='A',worker='executor',
    action=id==='before'?'Verify saved copy':'Route next eligible group',evidence=id==='before'?'accepted task':'saved comparison'}={}){
    const next={schemaVersion:1,id,work,action,owner:status==='WORKING'?worker:owner,state:status,evidence,resumeWhen:'review returns'};
    await writeFile(path.join(root,'PROJECT_STATE.md'),[
      'Orchestrator health: HEALTHY | Context: '+owner+' | Profile: selected','Project Guard: '+guard,'Human attention: '+attention,
      '## Execution Leases','| Work | State | Owner / context |','| --- | --- | --- |',
      '| '+work+' | '+lease+' | '+worker+' |','## Pending Return Inbox','## Next-Best-Action','```json',
      JSON.stringify(next),'```','<!-- vydykhai:project-state:end -->'].join('\n'));
  }
  for(const opts of [{attention:'PENDING'},{status:'WAITING'},{lease:'RETURNED'},
    {worker:owner},{worker:session},{worker:'one / two'},{guard:'PAUSED'}]){
    await state('before',opts);
    assert.equal(invoke('UserPromptSubmit').hookSpecificOutput,undefined);
  }
  await state('before',{guard:'RESUME',status:'WORKING',lease:'WORKING'});
  assert.match(invoke('UserPromptSubmit').hookSpecificOutput.additionalContext,/"next":"retain-worker"/);
  await state('before');
  assert.deepEqual(invoke('UserPromptSubmit',{session_id:'other'}),{});
  const prompt=invoke('UserPromptSubmit');
  assert.match(prompt.hookSpecificOutput.additionalContext,/"work":"A","worker":"executor","next":"action-receipt"/);
  assert.equal(prompt.decision,undefined,'routing an existing lease is not execution authority');
  await state('after');
  assert.deepEqual(invoke('Stop',{session_id:'foreign'}),{});
  assert.deepEqual(invoke('Stop',{turn_id:'old'}),{});
  assert.equal(invoke('Stop').decision,'block');
  assert.deepEqual(invoke('Stop'),{});
  for(const [opts,event] of [[{}, {stop_hook_active:true}],[{status:'WAITING'},{}],
    [{attention:'PENDING'},{}],[{attention:'NONE; awaiting approval'},{}],
    [{action:' VERIFY  SAVED COPY '},{}],[{evidence:'accepted task'},{}],
    [{work:'B'},{}],[{lease:'OUTCOME_UNKNOWN'},{}],
    [{lease:'WORKING'},{}],[{guard:'PAUSED'},{}]]){
    await state('before');invoke('UserPromptSubmit');await state('after',opts);
    assert.deepEqual(invoke('Stop',event),{});
  }
  await state('unchanged',{guard:'RESUME'});invoke('UserPromptSubmit');
  assert.deepEqual(invoke('Stop'),{});
  const outbox=path.join(root,'.vydykhai/guard-outbox.md');
  await state('unchanged',{guard:'RESUME',status:'WAITING',lease:'WAITING'});
  const lock={installedVersion:'2.2.2',adoptionPlan:{schema:'vydykhai.adoption-plan.v1',
    target:{version:'2.2.2'},id:'a'.repeat(64),supersedesPlanId:'b'.repeat(64)}};
  invoke('UserPromptSubmit');await writeFile(path.join(root,'.vydykhai-lock.json'),JSON.stringify(lock));
  assert.match(invoke('Stop').reason,/CHECK_RESUME_CONDITION/,'kit changed while the task did not');
  invoke('UserPromptSubmit');assert.deepEqual(invoke('Stop'),{});
  const scratch=path.join(root,'.vydykhai','adoption-'+lock.adoptionPlan.id);
  await mkdir(scratch);await writeFile(path.join(scratch,'sources.json'),'private-draft');
  const hint=invoke('SessionStart');
  assert.match(hint.hookSpecificOutput.additionalContext,/adoption-step/);
  assert.doesNotMatch(JSON.stringify(hint),/private-draft/);
  assert.equal(hint.decision,undefined);
  assert.doesNotMatch(JSON.stringify(invoke('SessionStart',{session_id:'other'})),/adoption-step/);
  const foreign=localReport('foreign','B / executor / candidate');
  await writeFile(outbox,foreign);invoke('UserPromptSubmit');
  const source=JSON.stringify(['A','rev','executor','worker-chat']);
  await writeFile(outbox,foreign+'\n'+localReport('late',source));
  const late=invoke('Stop');assert.equal(late.decision,'block');
  assert.match(late.reason,/"next":"CHECK_RETURN_BINDINGS","count":1,"candidates":\["late"\]/);
  assert.deepEqual(invoke('Stop'),{});
  assert.match(invoke('UserPromptSubmit').hookSpecificOutput.additionalContext,/CHECK_RETURN_BINDINGS/);
  assert.deepEqual(invoke('Stop'),{},'no repeated Stop block for the same Return');
  invoke('UserPromptSubmit');
  await writeFile(outbox,[foreign,localReport('late',source),
    localReport('rebrief',JSON.stringify(['A','rev2','executor','replacement']))].join('\n'));
  const second=invoke('Stop');
  assert.match(second.reason,/"count":2,"candidates":\["late","rebrief"\]/);
  assert.doesNotMatch(second.reason,/RECONCILE_RETURN|EXECUTE/,'neither assignment was authenticated by the callback');
  await state('unchanged',{guard:'PAUSED',status:'WAITING',lease:'WAITING'});
  assert.deepEqual(invoke('UserPromptSubmit'),{});assert.deepEqual(invoke('Stop'),{});
});

test('fresh hook and exact previous kit config include Stop; custom hooks are preserved',async t=>{
  const root=await project(t),file=path.join(root,'.codex/hooks.json');
  await installOpenHook(root);
  const current=JSON.parse(await readFile(file));
  assert.deepEqual(current.hooks.Stop,current.hooks.UserPromptSubmit);
  const previous=structuredClone(current);
  previous.hooks.PreToolUse[0].matcher=previous.hooks.PreToolUse[0].matcher.split('|^mcp__codex_app__read_thread$')[0];
  assert.notDeepEqual(current,previous);
  await writeFile(file,JSON.stringify(previous));await installOpenHook(root);
  assert.deepEqual(JSON.parse(await readFile(file)),current);
  const old=structuredClone(current);delete old.hooks.PreToolUse;
  await writeFile(file,JSON.stringify(old));await installOpenHook(root);
  assert.deepEqual(JSON.parse(await readFile(file)),current);
  delete old.hooks.Stop;
  await writeFile(file,JSON.stringify(old));await installOpenHook(root);
  assert.deepEqual(JSON.parse(await readFile(file)),current);
  old.hooks.Stop=[];const custom=JSON.stringify(old);
  await writeFile(file,custom);assert.match(await installOpenHook(root),/LIMITED/);
  assert.equal(await readFile(file,'utf8'),custom);
});

test('enrolled owner rejects retired sends (including prior-release grants) but admits one bounded wait',async t=>{
  const root=await project(t),file=path.join(root,'PROJECT_STATE.md');
  await installOpenHook(root);
  const state='Guard foreground owner: '+session+'\nProject Guard: RESUME\n';
  await writeFile(file,state);
  const fire=(kind,extra={})=>portableGuard(root,{session,readContinuation,event:{hook_event_name:kind,turn_id:'t',...extra}});
  await fire('UserPromptSubmit');
  const issue=nativeGrant=>portableGuard(root,{session,nativeGrant,receipt:'r',bindingOnly:true});
  const check=(name,input,extra={})=>fire('PreToolUse',{tool_name:name,tool_input:input,...extra});
  const follow='collaborationfollowup_task',wait='collaborationwait_agent';
  const args={target:'worker',message:'finish the accepted group'};
  const h=createHash('sha256').update(args.message).digest('hex');
  const grant={op:'resume',actor:'/root/worker',identity:'prior',messageSha256:h,deadline:Date.now()+30000};
  assert.ok(guardedNativeTool(follow) && guardedNativeTool(wait));
  assert.ok(!guardedNativeTool('collaborationsend_message'));
  assert.equal((await check(follow,args)).status,'LIMITED');
  assert.equal((await issue(grant)).status,'LIMITED');
  const guardFile=path.join(root,'.vydykhai/guard-foreground.json');
  const legacy=JSON.parse(await readFile(guardFile,'utf8'));
  legacy.ownerTurn.resume={...grant,basis:createHash('sha256').update(state).digest('hex')};
  await writeFile(guardFile,JSON.stringify(legacy));
  for(const input of [args,{...args,message:'opaque'},{...args,target:'other'}])
    assert.equal((await check(follow,input)).status,'LIMITED');
  const waitArgs={timeout_ms:60000},w={op:'wait',identity:'r',args:waitArgs,deadline:Date.now()+59900};
  assert.equal((await check(wait,waitArgs)).status,'LIMITED');
  assert.equal((await issue(w)).status,'OWNER_BOUND');
  assert.equal((await check(wait,{timeout_ms:10000})).status,'LIMITED');
  assert.equal((await check(wait,{...waitArgs,targets:['other']})).status,'LIMITED');
  const allowed=await check(wait,waitArgs);
  assert.equal(allowed.status,'ADMITTED');assert.ok(allowed.updatedInput.timeout_ms<60000);
  assert.equal((await check(wait,waitArgs)).status,'LIMITED');
  const fresh={...w,identity:'other'};
  assert.equal((await issue(fresh)).status,'OWNER_BOUND');
  await writeFile(file,state.replace('RESUME','PAUSED'));
  assert.equal((await check(wait,waitArgs)).status,'PAUSED');
  await writeFile(file,state);
  assert.equal((await check(wait,waitArgs)).status,'LIMITED','a cleared pause cannot revive a wait');
  await fire('UserPromptSubmit',{turn_id:'t2'});
  assert.equal((await issue(grant)).status,'LIMITED');
  await writeFile(file,'Guard foreground owner: replacement\n');
  assert.equal((await check(follow,args,{turn_id:'t2'})).status,'LIMITED','retired owner does not become a bypass');
  assert.equal((await portableGuard(root,{session:'unrelated',event:{hook_event_name:'PreToolUse',tool_name:follow}})).status,'OTHER_OWNER');
});

test('Stop and activation use the same live issue, not stale local State; unavailable or conflicting sources cannot wake',async t=>{
  const root=await project(t),url='https://github.com/example/project/issues/9';
  await mkdir(path.join(root,'.vydykhai'));
  let id='before',phase='READY',available=true,reads=0,extraOwner='';
  const fetchState=async()=>{
    reads++;
    if(!available)throw Error('unavailable');
    return ['Orchestrator health: HEALTHY | Context: '+owner+' | Profile: selected',extraOwner,'Human attention: NONE',
      '## Execution Leases','| Work | State | Owner / context |','| --- | --- | --- |','| W | PREPARED | executor |',
      '## Pending Return Inbox','## Next-Best-Action','```json',JSON.stringify({schemaVersion:1,work:'W',owner,id,state:phase,
        resumeWhen:'real gate',action:'authorized step '+id,evidence:'source '+id}),'```','<!-- vydykhai:project-state:end -->'].join('\n');
  };
  const options={session,readContinuation,fetchState};
  await assert.rejects(foregroundState(root,{...options,url}),/Stop is not installed/);
  await installOpenHook(root);
  await writeFile(path.join(root,'PROJECT_STATE.md'),'stale copy');
  assert.equal((await foregroundState(root,{...options,url})).lastObservedStop,null);
  await assert.rejects(foregroundState(root,{...options,url:url+'0'}),/conflict/);
  // A delegated owner turn has no UserPromptSubmit. Only a real, scoped metadata
  // callback may establish the baseline; it does not admit the native operation.
  const meta={hook_event_name:'PreToolUse',tool_name:'mcp__codex_app__read_thread',cwd:root,session_id:session,
    turn_id:'delegated',tool_input:{threadId:session,includeTurns:false}};
  const fireMeta=(delta={})=>portableGuard(root,{...options,event:{...meta,...delta}});
  const gate=()=>portableGuard(root,{...options,receipt:'r',bindingOnly:true,checkNativeWait:true});
  assert.equal((await gate()).status,'LIMITED');
  for(const input of [{threadId:'other',includeTurns:false},{threadId:session,includeTurns:true}]){
    assert.equal((await fireMeta({tool_input:input})).status,'LIMITED');
  }
  phase='WAITING';assert.equal((await fireMeta()).status,'LIMITED');phase='READY';
  assert.equal((await fireMeta()).status,'OWNER_BOUND');assert.equal((await gate()).status,'OWNER_BOUND');
  for(const name of ['collaborationfollowup_task','collaborationwait_agent']){
    assert.equal((await fireMeta({tool_name:name,tool_input:{}})).status,'LIMITED');
  }
  assert.equal((await fireMeta({turn_id:'other'})).status,'LIMITED');
  await portableGuard(root,{...options,event:{hook_event_name:'Stop',turn_id:'delegated',stop_hook_active:false}});
  assert.equal((await fireMeta()).status,'LIMITED');assert.equal((await gate()).status,'LIMITED');
  const fire=(kind,extra={})=>portableGuard(root,{...options,event:{hook_event_name:kind,turn_id:'turn',stop_hook_active:false},...extra});
  await fire('UserPromptSubmit');id='next';const n=reads;
  await fire('Stop',{session:'unrelated'});assert.equal(reads,n);
  assert.equal((await fire('Stop')).status,'OWNER_STEP_READY');
  const result=await foregroundState(root,options);
  assert.equal(result.lastObservedStop.sourceSha256,result.sourceSha256);
  await fire('UserPromptSubmit');id='gate';phase='WAITING';
  assert.equal((await fire('Stop')).status,'QUIET');
  assert.equal((await foregroundState(root,options)).lastObservedStop.state,'WAITING');
  phase='READY';id='fresh';await fire('UserPromptSubmit');
  available=false;await assert.rejects(fire('Stop'),/unavailable/);
  available=true;id='after-recovery';assert.equal((await fire('Stop')).status,'QUIET');
  await fire('UserPromptSubmit');id='ambiguous';extraOwner='Guard foreground owner: '+session+'\nGuard foreground owner: other';
  await assert.rejects(foregroundState(root,options),/unresolved/);
  assert.equal((await fire('Stop')).status,'LIMITED');
  assert.equal((await portableGuard(root,{...options,receipt:'r',bindingOnly:true})).status,'LIMITED');
  const explicitOnly=async()=> (await fetchState()).replace(/^Orchestrator health:.*$/m,'').replace('Guard foreground owner: other','');
  assert.equal((await portableGuard(root,{...options,fetchState:explicitOnly,receipt:'r',bindingOnly:true})).status,'LIMITED');
  extraOwner='';assert.equal((await fire('Stop')).status,'QUIET');
  id='newer';assert.equal((await foregroundState(root,options)).callbackEvidence,'LOCAL_RECORD_HISTORICAL');
  await fire('UserPromptSubmit');await rm(path.join(root,'.vydykhai/guard-state-source.json'));
  await foregroundState(root,{...options,url});id='changed after re-enrollment';
  assert.equal((await fire('Stop')).status,'QUIET');
});
