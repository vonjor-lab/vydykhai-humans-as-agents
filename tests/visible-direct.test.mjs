import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {installOpenHook} from '../scripts/project-guard-open.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const owner='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const cli='scripts/vydykhai.mjs', hook='scripts/project-guard-hook.mjs';
const state='Guard foreground owner: '+owner+'\nHuman attention: NONE\nProject Guard: RESUME\n';
const base={model:'ordinary',effort:'low',source:'approved lease'};
const high={model:'alternate',effort:'high',source:'one correction'};
const native='mcp__codex_app__send_message_to_thread';
const iso=()=>new Date().toISOString();
function packet(threadId,turnId,mode,manual=null){
  const scope={actor:threadId,role:'EXECUTION',work:'W',revision:'r1'};
  const prompt='Private message '+turnId, profile=manual??base;
  const recovery=mode?{...scope,turnId,base,profile:high,blocker:'single issue',state:mode,
    ...(mode==='once'?{until:new Date(Date.now()+60000).toISOString(),messageSha256:hash(prompt)}:{evidence:'resolved'})}:null;
  const active=mode==='resolved'?high:profile;
  return {threadId,prompt,assignment:{...scope,previousTurnId:turnId,recovery,spawnProfile:profile},
    activity:{...scope,turnId,status:'IDLE',model:active.model,effort:active.effort,manualProfile:manual,
      evidence:'fresh settings',observedAt:iso(),explicitSelectors:true}};
}
const observed=(p,turnId,profile)=>({...p.activity,threadId:p.threadId,turnId,previousTurnId:p.assignment.previousTurnId,
  model:profile.model,effort:profile.effort,messageSha256:hash(p.prompt),observedAt:iso(),evidence:'recipient turn'});
async function installed(t){
  const cwd=await realpath(await mkdtemp(join(tmpdir(),'direct-')));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const run=(args,input)=>spawnSync(process.execPath,args,{cwd,encoding:'utf8',input:JSON.stringify(input),
    env:{...process.env,CODEX_THREAD_ID:owner}});
  const r=run([fileURLToPath(new URL('../scripts/vydykhai.mjs',import.meta.url)),'install',cwd]);
  assert.equal(r.status,0,r.stderr);
  await writeFile(join(cwd,'PROJECT_STATE.md'),state);
  const event=(kind,extra={})=>{
    const child=run([hook],{hook_event_name:kind,session_id:owner,turn_id:'owner-1',cwd,...extra});
    assert.equal(child.status,0,child.stderr);
    return JSON.parse(child.stdout||'{}');
  };
  event('UserPromptSubmit');
  const command=(op,p)=>{
    const child=run([cli,'action-receipt','--visible-chat-args',op],p);
    const v=JSON.parse(child.stdout||'{}');
    if(child.status!==0)assert.equal(v.args,undefined);
    else assert.ok(['PREPARED','READBACK_MATCH'].includes(v.status));
    return v;
  };
  const send=(tool_input,tool_name=native,extra={})=>event('PreToolUse',{tool_name,tool_input,...extra}).hookSpecificOutput?.permissionDecision;
  return {cwd,send,event,prepare:p=>command('--prepare-send',p),confirm:p=>command('--confirm-send',p),
    journal:()=>readFile(join(cwd,'.vydykhai/guard-foreground.json'),'utf8')};
}

test('installed owner hook sees direct tool names, binds one correction and demands both original selectors',async t=>{
  const {cwd,send,prepare,confirm,journal}=await installed(t);
  const cfg=join(cwd,'.codex/hooks.json'), current=JSON.parse(await readFile(cfg));
  for(const name of ['.agents/skills/framework-orchestrator/SKILL.md','docs/workflows/context-routing.md']){
    const text=await readFile(join(cwd,name),'utf8');
    assert.match(text,/codex_app\.send_message_to_thread/);
    assert.match(text,/--prepare-send/);
  }
  assert.doesNotMatch(await readFile(join(cwd,'AGENTS.md'),'utf8'),/--prepare-send/);
  const matcher=current.hooks.PreToolUse[0].matcher;
  for(const name of [native,'codex_app.send_message_to_thread','codex_app__send_message_to_thread'])
    assert.match(name,new RegExp(matcher));
  const old=structuredClone(current);
  old.hooks.PreToolUse[0].matcher=matcher.slice(0,matcher.indexOf('|^(?:mcp__)?codex_app'));
  assert.match(old.hooks.PreToolUse[0].matcher,/read_thread/);
  await writeFile(cfg,JSON.stringify(old));
  await installOpenHook(cwd);
  assert.deepEqual(JSON.parse(await readFile(cfg)),current);
  const p=packet('worker','T0','once');
  const raw={threadId:p.threadId,prompt:p.prompt,thinking:'high'};
  assert.equal(send(raw),'deny');
  assert.equal(send({...raw,model:high.model}),'deny');
  const first=prepare(p);
  assert.equal(first.delivery,'UNVERIFIED');
  assert.deepEqual(first.args,{...raw,model:high.model});
  assert.equal(prepare(p).args,undefined);
  assert.equal(send(raw),'deny');
  for(const bad of [{prompt:'replaced'},{model:'other'},{thinking:'low'},{unexpected:true},{threadId:'other'}])
    assert.equal(send({...first.args,...bad}),'deny');
  assert.equal(send(first.args,native,{turn_id:'stale'}),'deny');
  assert.equal(send(first.args,native,{session_id:'other'}),'deny');
  assert.equal(send(first.args,'codex_app.send_message_to_thread'),undefined);
  assert.equal(send(first.args),'deny');
  assert.equal(prepare(packet('worker','T1','resolved')).args,undefined);
  const actual=observed(p,'T1',high);
  for(const bad of [{effort:'low'},{work:'other'},{turnId:'T0'},{evidence:''},{messageSha256:hash('wrong')},{observedAt:'bad'}])
    assert.notEqual(confirm({...actual,...bad}).status,'READBACK_MATCH');
  assert.deepEqual(confirm(actual),{status:'READBACK_MATCH',hookObserved:true,nativeVerified:false,restorePending:true,replayAuthorized:false});
  assert.equal(prepare(packet('worker','T1','once')).args,undefined);
  const inherited=packet('worker','T1',null,high);
  inherited.activity.manualProfile=null;
  assert.equal(prepare(inherited).args,undefined);
  const again=packet('worker','T1','resolved');
  const next=prepare(again);
  assert.deepEqual(next.args,{threadId:'worker',prompt:again.prompt,model:base.model,thinking:base.effort});
  assert.equal(send({...next.args,thinking:'high'}),'deny');
  assert.equal(send(next.args),undefined);
  assert.equal(send(next.args),'deny');
  assert.equal(confirm(observed(again,'T2',base)).restorePending,false);
  assert.equal(prepare(p).args,undefined);
  assert.doesNotMatch(await journal(),/Private message|single issue|alternate/);
});

test('manual High wins, no assumed interception, denied pause, changed State and unknown delivery stay safe',async t=>{
  const {cwd,prepare,confirm,send,event}=await installed(t);
  const manual={...high,source:'explicit human choice'};
  const p=packet('worker','T0','once');
  const {args}=prepare(p);
  assert.equal(send(args),undefined);
  assert.equal(confirm(observed(p,'T1',high)).restorePending,true);
  const chosen=packet('worker','T1',null,manual);
  const selected=prepare(chosen);
  assert.equal(selected.args.thinking,'high');
  assert.equal(selected.args.model,manual.model);
  const readback=confirm(observed(chosen,'T2',manual));
  assert.equal(readback.hookObserved,false);
  assert.equal(readback.nativeVerified,false);
  const next=packet('worker','T2',null,manual);
  delete next.activity.manualProfile;
  assert.equal(prepare(next).args,undefined);
  next.activity.manualProfile=manual;
  const prepared=prepare(next);
  const file=join(cwd,'PROJECT_STATE.md');
  await writeFile(file,state+'Changed assignment\n');
  assert.equal(send(prepared.args),'deny');
  await writeFile(file,state.replace('RESUME','PAUSED'));
  assert.equal(send(prepared.args),'deny');
  await writeFile(file,state);
  event('Stop');
  assert.equal(send(prepared.args),'deny');
  assert.equal(prepare(next).args,undefined);
});

test('existing elevated thread needs documented resolution, explicit selectors and fresh idle evidence',async t=>{
  const {prepare,confirm,send}=await installed(t);
  const known=packet('legacy','old','resolved');
  for(const delta of [{manualProfile:high},{explicitSelectors:false},{status:'ACTIVE'},{observedAt:'1999-01-01T00:00:00Z'}]){
    assert.equal(prepare({...known,activity:{...known.activity,...delta}}).args,undefined);
  }
  for(const recovery of [null,{...known.assignment.recovery,state:'paused'},{...known.assignment.recovery,evidence:''}]){
    assert.equal(prepare({...known,assignment:{...known.assignment,recovery}}).args,undefined);
  }
  const {args}=prepare(known);
  assert.deepEqual(args,{threadId:'legacy',prompt:known.prompt,model:base.model,thinking:base.effort});
  assert.equal(send(args),undefined);
  assert.notEqual(confirm(observed(known,'next',high)).status,'READBACK_MATCH');
  assert.equal(send(args),'deny');
  assert.equal(prepare(packet('legacy','next',null)).args,undefined);
});

test('a later human Low replaces the temporary model, including after sender restart',async t=>{
  const {prepare,confirm,send}=await installed(t);
  const once=packet('worker','T0','once');
  assert.equal(send(prepare(once).args),undefined);
  assert.equal(confirm(observed(once,'T1',high)).restorePending,true);
  const low={model:'new-choice',effort:'low',source:'new human choice'};
  const resumed=packet('worker','T1',null,low);
  const wrong=structuredClone(resumed);
  wrong.assignment.spawnProfile=high;
  assert.equal(prepare(wrong).args,undefined);
  const {args}=prepare(resumed);
  assert.deepEqual(args,{threadId:'worker',prompt:resumed.prompt,model:low.model,thinking:'low'});
  assert.equal(send({...args,thinking:'high'}),'deny');
  assert.equal(send(args),undefined);
  assert.equal(confirm(observed(resumed,'T2',low)).restorePending,false);
});
