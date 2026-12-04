// One durable claim per owner and Return id. Never start a second timed wait.
import {watch} from 'node:fs';
import {readFile,writeFile,lstat,realpath,link,unlink} from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {portableGuard,foregroundState,waitClaimName,compactWaitView,ownerStopMarkerName,nativeResumeUnavailable} from './project-guard-open.mjs';

const need=(ok,message)=>{if(!ok)throw Error(message);};
const idPattern=/^[a-zA-Z0-9_.:-]{1,180}$/;
const validId=value=>typeof value==='string' && idPattern.test(value);
const validHandle=value=>validId(value) || (typeof value==='string' && value.length<=180 &&
  /^\/root(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.:-]*)+$/.test(value));
const withinBounds=(remaining,budget)=>remaining>0 && remaining<=900000 && remaining+500<=budget;
export const usableNativeWait=(remaining,budget)=>remaining>=10000 && withinBounds(remaining,budget);
const checkpointMaxBytes=16384;
async function smallJson(file){
  const info=await lstat(file);
  need(info.isFile() && info.size<=checkpointMaxBytes && await realpath(file)===file,'unsafe or oversized wait checkpoint');
  return JSON.parse(await readFile(file,'utf8'));
}
// Link a complete immutable record into place; a crash cannot publish partial JSON.
async function once(file,data,beforePublish){
  const tmp=file+'.'+randomUUID();
  try{
    await writeFile(tmp,JSON.stringify(data)+'\n',{flag:'wx',mode:0o600});
    if(beforePublish)await beforePublish();
    try{await link(tmp,file);return true;}catch(e){if(e.code==='EEXIST')return false;throw e;}
  }finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
async function waitPaths(project,receipt,owner){
  need(validId(receipt) && validId(owner),'invalid wait identity');
  const dir=path.join(project,'.vydykhai');
  need(await realpath(dir)===dir,'wait state is redirected');
  return {dir,claim:path.join(dir,waitClaimName(owner,receipt))};
}
async function readPlan(dir,receipt,owner,optional=false){
  let plan;
  try{plan=await smallJson(path.join(dir,'manager-wait-plan.json'));}catch(e){
    if(optional && e.code==='ENOENT')return null;
    throw e;
  }
  if(optional && validId(plan.owner) && validId(plan.receipt) && (plan.owner!==owner || plan.receipt!==receipt))return null;
  need(plan.owner===owner && plan.receipt===receipt,'dispatch identity mismatch');
  need(validBounds(plan),'invalid wait bounds');
  return {...plan,view:compactWaitView(plan.view)};
}
const validBounds=plan=>Number.isSafeInteger(plan?.outerBudgetMs) && plan.outerBudgetMs>0 &&
  typeof plan.deadline==='string' && Number.isFinite(Date.parse(plan.deadline));
const localDelivery='local-outbox';
const localArgs=receipt=>['context-run','--wait-for',receipt,'--dispatch'];
const localDispatchKey=(dispatch,fence)=>createHash('sha256').update(JSON.stringify([dispatch,fence])).digest('hex');
const nonempty=value=>typeof value==='string' && value.trim().length>0;

const currentView=()=>Object.fromEntries(['dod','obligations','pause','effects','spend','sources']
  .map(field=>[field,'Read current Project State and the accepted assignment']));
async function localPlan(dir,dispatch,readContinuation){
  const {owner,work,revision,actor,observation}=dispatch;
  let plan=await readPlan(dir,observation.receipt,owner,Boolean(dispatch.stateSha256));
  if(dispatch.stateSha256){
    need(typeof readContinuation==='function','State-pinned observation requires current State');
    // A State pin authorizes only this observation, never an unrelated legacy plan.
    const {sourceSha256,receipt:a}=await foregroundState(path.dirname(dir),{session:owner,readContinuation,launchInput:true});
    need(sourceSha256===dispatch.stateSha256 && a.work===work && a.revision===revision && a.actor===actor &&
      isDeepStrictEqual(a.observation,observation) && isDeepStrictEqual(a.spawnProfile,dispatch.spawnProfile),
      'Local Return differs from the current State-pinned assignment');
    plan??={...a.observation,owner,work,revision,actor,view:currentView()};
  }
  need(observation.delivery===localDelivery && plan.delivery===localDelivery &&
    nonempty(work) && nonempty(revision) && nonempty(actor) &&
    plan.work===work && plan.revision===revision && plan.actor===actor &&
    plan.deadline===observation.deadline && plan.outerBudgetMs===observation.outerBudgetMs,
    'Local Return plan differs from the accepted assignment');
  return plan;
}

function localBinding(owner,receipt,input){
  const {handoff,binding}=input ?? {};
  const dispatch=handoff?.dispatch, observation=dispatch?.observation, profile=dispatch?.spawnProfile;
  const fence=handoff?.ownerFence, turn=binding?.ownerTurnId;
  need(handoff?.status==='AWAIT_LOCAL_RETURN' && nonempty(fence) && dispatch?.owner===owner &&
    observation?.receipt===receipt && validBounds(observation) && observation.delivery===localDelivery &&
    isDeepStrictEqual(handoff.args,localArgs(receipt)), 'invalid Local Return dispatch or owner/receipt mismatch');
  need([dispatch.work,dispatch.revision,dispatch.actor,profile?.source,profile?.model,profile?.effort].every(nonempty) &&
    (!Object.hasOwn(dispatch,'previousTurnId') || nonempty(dispatch.previousTurnId)), 'incomplete Local Return assignment');
  // As with native dispatch, the host authenticates the spawn mapping. The key only correlates it.
  const key=localDispatchKey(dispatch,fence);
  need(key===handoff.dispatchKey && key===binding?.dispatchKey,'Local Return dispatch handoff mismatch');
  need(binding.actor===dispatch.actor && validHandle(binding.handle) && binding.handle!==owner &&
    validId(binding.workerThreadId) && binding.workerThreadId!==owner && validId(turn) &&
    (!dispatch.actor?.startsWith('/root/') || binding.handle===dispatch.actor), 'invalid Local Return worker binding or actor mismatch');
  const source=JSON.stringify([dispatch.work,dispatch.revision,dispatch.actor,binding.workerThreadId]);
  return {fence,turn,source};
}

// These checks correlate host readbacks; a digest is not authentication.
function dispatchProjection(owner,{handoff,binding}){
  const dispatch=handoff?.dispatch, observation=dispatch?.observation;
  need(handoff?.status==='BIND_NATIVE_WAIT' && dispatch?.owner===owner && validId(owner) &&
    validId(observation?.receipt) && validBounds(observation),'invalid dispatch or wait owner mismatch');
  const key=createHash('sha256').update(JSON.stringify(dispatch)).digest('hex');
  need(key===handoff.dispatchKey && key===binding?.dispatchKey,'native dispatch handoff mismatch');
  return dispatch;
}
function dispatchPlan(owner,dispatch,binding){
  const {observation}=dispatch;
  need(['named','any'].includes(binding.selector),'native wait selector unavailable');
  need(validHandle(binding.handle) && binding.handle!==owner,'invalid native worker handle');
  need(binding.actor===dispatch.actor && typeof dispatch.actor==='string' && dispatch.actor.length>0 &&
    (!dispatch.actor.startsWith('/root/') || binding.handle===dispatch.actor),'native worker actor mismatch');
  // The Guard's existing view is a pointer here, not a snapshot of obligations.
  const view=currentView();
  return {...observation,owner,view,targets:[binding.handle],
    reviewDispatch:{receipt:observation.receipt,actor:binding.handle},selector:binding.selector};
}
const returnArgs=receipt=>['context-run','--wait-for',receipt];
const returnTrigger=({owner,receipt,reviewDispatch})=>({
  event:'DURABLE_RETURN',owner,receipt,actor:reviewDispatch.actor,args:returnArgs(receipt)
});
const boundReturn=plan=>plan.reviewDispatch?{owner:plan.owner,deadline:plan.deadline,
  reviewDispatch:plan.reviewDispatch,onSettled:returnArgs(plan.receipt),returnTrigger:returnTrigger(plan)}:{};
function claimRecord({owner,receipt,deadline,outerBudgetMs,view}){
  return {owner,receipt,deadline,outerBudgetMs,view};
}

export const retiredWorkerResume=()=>({status:'LIMITED',reason:nativeResumeUnavailable,ownerNext:'RECONCILE_LAST_RETURN',executionProven:false,replayAuthorized:false});
// Preflight never consumes the one-shot claim; binding rechecks after dispatch.
export async function preflightDispatch(project,session,r,binding) {
  if(r.resumeArgs)return retiredWorkerResume();
  if (!r.afterDispatch) return r;
  const h={...r.afterDispatch}, owner=h.dispatch?.owner ?? h.owner, receipt=h.dispatch?.observation.receipt ?? h.receipt;
  const local=h.status==='AWAIT_LOCAL_RETURN';
  let reason;
  try {
    need(owner===session,'current host owner differs from accepted Return owner');
    const {dir,claim}=await waitPaths(project,receipt,owner);
    const existing=await lstat(claim).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    need(!existing,'Return already claimed; reconcile it before assigning distinct remaining work');
    if(local && binding?.expectedStateSha256)h.dispatch={...h.dispatch,stateSha256:binding.expectedStateSha256};
    if(local)await localPlan(dir,h.dispatch,binding?.readContinuation);
    if(h.dispatch)need(usableNativeWait(Date.parse(h.dispatch.observation.deadline)-Date.now(),h.dispatch.observation.outerBudgetMs),
      'Return deadline no longer usable');
    const guardOptions={session,receipt,bindingOnly:true,expectedStateSha256:binding?.expectedStateSha256};
    const g=await portableGuard(project,{...guardOptions,...(local?{parse:binding?.parse,localReturn:{fresh:true}}:
      {checkNativeWait:h.status==='BIND_NATIVE_WAIT'})});
    if(g.status!=='OWNER_BOUND') reason=g.status==='PAUSED'?'PAUSED':g.reason || 'owner not bound';
    else if(local){
      need(nonempty(g.ownerFence),'Local Return owner fence unavailable');
      need(usableNativeWait(Date.parse(h.dispatch.observation.deadline)-Date.now(),h.dispatch.observation.outerBudgetMs),
        'Return deadline no longer usable');
      return {...r,afterDispatch:{...h,ownerFence:g.ownerFence,
        dispatchKey:localDispatchKey(h.dispatch,g.ownerFence),args:localArgs(receipt)}};
    }
  } catch(e) { reason=e.code?'Return state unavailable':e.message; }
  if(!reason)return r;
  const {spawnArgs,resumeArgs,afterDispatch,...rest}=r;
  return {...rest,status:reason==='PAUSED'?'PAUSED':'LIMITED',reason};
}

// call via waitArgs; LIMITED (reason) and PAUSED grant none. Never replay a PASS.
export async function prepareNativeWait(project,receipt,owner,targets,dispatch){
  let recorded;
  const limited=reason=>({status:'LIMITED',reason,...(recorded?boundReturn(recorded):{})});
  try{
    const projection=dispatch===undefined?null:dispatchProjection(owner,dispatch);
    if(projection)receipt=projection.observation.receipt;
    const {dir,claim}=await waitPaths(project,receipt,owner);
    const alreadyClaimed=async()=>{
      const stored=await smallJson(claim);
      need(stored.owner===owner && stored.receipt===receipt,'wait claim identity mismatch');
      recorded=stored;
      return limited('existing wait claim; do not re-arm');
    };
    const existing=await lstat(claim).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(existing)return await alreadyClaimed();
    const bound=projection?dispatchPlan(owner,projection,dispatch.binding):null;
    if(bound)targets=bound.targets;
    const requested=Array.isArray(targets)?new Set(targets):new Set();
    const plan=bound ?? await readPlan(dir,receipt,owner);
    need(plan.delivery!==localDelivery,'Local Return requires the authenticated dispatch handoff');
    const intended=plan.targets;
    if(!Array.isArray(targets) || !Array.isArray(intended) || !intended.length || !intended.every(validHandle) ||
      new Set(intended).size!==intended.length || requested.size!==targets.length ||
      requested.size!==intended.length || !intended.every(id=>requested.has(id))){
      return limited('native wait targets do not match dispatch plan');
    }
    const record={...claimRecord(plan),targets:intended,...(bound?{reviewDispatch:bound.reviewDispatch}:{})};
    if(!await once(claim,record))return await alreadyClaimed();
    recorded=record;
    const remaining=Date.parse(plan.deadline)-Date.now();
    if(!usableNativeWait(remaining,plan.outerBudgetMs))return limited('deadline outside native wait bounds; do not re-arm');
    const waitArgs={...(bound?.selector==='any'?{}:{targets:intended}),timeout_ms:remaining};
    const guard=await portableGuard(project,{session:owner,receipt,bindingOnly:true,nativeGrant:{
      op:'wait',identity:receipt,args:waitArgs,deadline:Date.parse(plan.deadline)}});
    if(guard.status==='PAUSED')return {status:'PAUSED',...boundReturn(record)};
    if(guard.status!=='OWNER_BOUND'){
      return limited(guard.reason || 'native wait guard did not admit');
    }
    return {status:'PASS',waitArgs,
      ...(bound?{...boundReturn(record),
        onUnmatchedEvent:{ifSupported:'CONTINUE_ORIGINAL_HANDLE',
          otherwise:{status:'LIMITED',returnTrigger:returnTrigger(bound)},rearmAuthorized:false}}:{})};
  }catch(e){
    return limited(e.code?'native wait state unavailable':e.message);
  }
}

export async function waitForReturn(project,receipt,owner,parse,input,readContinuation){
  const packet=input===undefined?undefined:structuredClone(input);
  const {dir,claim}=await waitPaths(project,receipt,owner);
  let plan=await smallJson(claim).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
  let first=false,localReturn;
  const refused=(reason,status='LIMITED')=>({status,owner,receipt,reason,replayAuthorized:false});
  if(packet!==undefined || plan?.delivery===localDelivery){
    try{
      need(packet!==undefined,'Local Return requires the authenticated dispatch handoff');
      need(typeof parse==='function','Local Return outbox parser unavailable');
      localReturn=localBinding(owner,receipt,packet);
      const {handoff,binding}=packet;
      if(!plan){
        const original=await localPlan(dir,handoff.dispatch,readContinuation);
        const requireTime=()=>need(withinBounds(Date.parse(original.deadline)-Date.now(),original.outerBudgetMs),
          'Local Return deadline outside original bounds');
        requireTime();
        const {fence,turn}=localReturn;
        const guardOptions={session:owner,receipt,parse,bindingOnly:true,localReturn:{fence,turn},expectedStateSha256:handoff.dispatch.stateSha256};
        const guard=await portableGuard(project,guardOptions);
        if(guard.status!=='OWNER_BOUND')return refused(guard.reason || 'Local Return owner turn not bound',
          guard.status==='PAUSED'?'PAUSED':'LIMITED');
        need(guard.ownerFence===fence,'Local Return owner fence not confirmed');
        const record={...claimRecord(original),delivery:localDelivery,handoff,binding};
        need(Buffer.byteLength(JSON.stringify(record)+'\n')<=checkpointMaxBytes,'Local Return claim exceeds checkpoint limit');
        first=await once(claim,record,async()=>{
          await localPlan(dir,handoff.dispatch,readContinuation);
          requireTime();
        });
        plan=first?record:await smallJson(claim);
      }
      need(plan.delivery===localDelivery && isDeepStrictEqual(plan.handoff,handoff) &&
        isDeepStrictEqual(plan.binding,binding) && plan.deadline===handoff.dispatch.observation.deadline &&
        plan.outerBudgetMs===handoff.dispatch.observation.outerBudgetMs,'Local Return claim belongs to another dispatch or binding');
    }catch(e){return refused(e.code?'Local Return state unavailable':e.message);}
  }else if(!plan){
    // Preserve the legacy file wait only for plans not enrolled in local dispatch.
    const original=await readPlan(dir,receipt,owner);
    if(original.delivery===localDelivery)return refused('Local Return requires the authenticated dispatch handoff');
    plan=claimRecord(original);
    first=await once(claim,plan);
    if(!first)plan=await smallJson(claim);
    if(plan.delivery===localDelivery)return refused('Local Return requires the authenticated dispatch handoff');
  }
  need(plan.owner===owner && plan.receipt===receipt,'wait claim identity mismatch');
  const check=()=>portableGuard(project,{session:owner,receipt,parse,...(localReturn?{
    localReturn,expectedStateSha256:plan.handoff.dispatch.stateSha256}:{})});
  const result=(status,extra={})=>({status,owner,receipt,deadline:plan.deadline,...boundReturn(plan),...extra});
  const limited=async reason=>{
    await once(claim+'.limited', {at:new Date().toISOString(),reason,owner,receipt});
    return result('LIMITED',{reason,view:plan.view,obligation:path.basename(claim)});
  };
  const terminal=async r=>{
    if(r.status==='QUIET')return null;
    if(r.status==='LIMITED')return limited(r.reason);
    return result(r.status,{...(r.changed?{changed:r.changed}:{}),
      ...(r.application?{application:r.application}:{}),
      ...(r.assurance?{assurance:r.assurance}:{}),view:plan.view,
      ...((localReturn || plan.reviewDispatch) && ['RETURN','APPLICATION_PENDING'].includes(r.status)?
        {returnApplication:{args:['action-receipt','--input'],boundary:'return-application',receiptId:receipt}}:{}),
      replayAuthorized:false});
  };
  const remaining=Date.parse(plan.deadline)-Date.now();
  if(!first || !withinBounds(remaining,plan.outerBudgetMs)){
    let observed;
    try{observed=await terminal(await check());}
    catch(e){if(!plan.reviewDispatch && !localReturn)throw e;return limited(e.message);}
    if(observed)return observed;
    const earlier=await smallJson(claim+'.limited').catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(earlier)return result('LIMITED',{reason:earlier.reason,view:plan.view,obligation:path.basename(claim)});
    if(!withinBounds(remaining,plan.outerBudgetMs))return limited('deadline or outer bound; next actual return requires owner entry');
    return limited('existing wait claim does not prove a live observer; reconcile return coverage without re-arming');
  }
  let wake,dirty=true,error,timer,expired=false;
  const signal=()=>{dirty=true;wake?.();};
  const watchers=[];
  try{
    // Subscribe before first read. Watch the directory to cover atomic replacement.
    const guardFiles=localReturn?['guard-outbox.md','guard-foreground.json',ownerStopMarkerName]:['guard-outbox.md'];
    // Guard writes only on a state delta; a QUIET read after its own write does not trigger another wake.
    for(const [root,names] of [[dir,guardFiles],[project,['PROJECT_STATE.md']]]){
      const watcher=watch(root,(_,file)=>{if(!file || names.includes(file))signal();});
      watcher.on('error',e=>{error=e;signal();});watchers.push(watcher);
    }
    timer=setTimeout(()=>{expired=true;signal();},remaining);
    while(true){
      dirty=false;
      const observed=await terminal(await check());if(observed)return observed;
      if(error)return limited('filesystem wake unavailable: '+error.message);
      if(expired || Date.now()>=Date.parse(plan.deadline))return limited('deadline reached without Return; re-enter only on new evidence');
      if(!dirty)await new Promise(resolve=>{wake=resolve;});wake=null;
    }
  }catch(e){
    const held=await limited(e.message);
    try{return await terminal(await check()) || held;}catch{return held;}
  }
  finally{clearTimeout(timer);for(const watcher of watchers)watcher.close();}
}
