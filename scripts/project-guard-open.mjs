// Synchronous host callbacks use only the installed project. No scheduler or model.
import {lstat,realpath,readFile,writeFile,mkdir,rename,rm,stat} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
const run=promisify(execFile), sourceFile='.vydykhai/guard-state-source.json';
export const ownerStopMarkerName='guard-owner-stop.json';
const stopMarkerFile='.vydykhai/'+ownerStopMarkerName;
const sessionId=s=>typeof s==='string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s);
const ownerId=s=>typeof s==='string' && /^[A-Za-z0-9_.:-]{1,180}$/.test(s);
const issuePath=url=>typeof url==='string' && /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/([1-9]\d*)$/.exec(url);

async function githubState(project,binding){
  const match=issuePath(binding.url);
  if(!match || !sessionId(binding.session) || match[1].split('/').some(x=>x==='.' || x==='..'))throw Error('invalid State locator');
  const options={cwd:project,timeout:5000,maxBuffer:2*1024*1024};
  try{
    const remote=(await run('git',['remote','get-url','origin'],options)).stdout.trim().replace(/\.git$/i,'').toLowerCase();
    if(!['https://github.com/','git@github.com:','ssh://git@github.com/'].some(prefix=>remote===prefix+match[1].toLowerCase()))throw Error();
    const {stdout}=await run('gh',['api','--hostname','github.com','--method','GET','repos/'+match[1]+'/issues/'+match[2]],options);
    const issue=JSON.parse(stdout);
    if(issue.pull_request || issue.state!=='open' || issue.html_url.toLowerCase()!==binding.url.toLowerCase() ||
        typeof issue.body!=='string' || !issue.body.trim())throw Error();
    return issue.body.replaceAll('\r\n','\n');
  }catch{throw Error('authoritative GitHub State unavailable or identity mismatch; no cached fallback');}
}
function routeOwner(route){
  const lines=route.match(/^Orchestrator health:.*$/gm)||[];
  const declarations=route.match(/^Guard foreground owner:.*$/gm)||[];
  if(lines.length>1 || declarations.length>1)return {};
  const declared=/^Guard foreground owner: ([A-Za-z0-9_.:-]{1,180})$/.exec(declarations[0])?.[1];
  const health=lines[0]||'',native=/\| Context: codex:\/\/threads\/([a-f0-9-]{36})(?:\s|$)/.exec(health)?.[1];
  if((declarations.length && !declared) || (health.match(/\| Context:/g)||[]).length>1 ||
      (health.includes('codex://threads/') && !sessionId(native)) || (declared && native && declared!==native))return {};
  return {native,owner:declared||native};
}
function effectivePause(route,paused){
  const flags=route.match(/^Project Guard:.*$/gm)||[];
  if(flags.some(line=>/^Project Guard: PAUSED\b/.test(line)))return true;
  if(flags.length===1 && /^Project Guard: RESUME[ \t]*$/.test(flags[0]))return false;
  return Boolean(paused);
}
const clearForReadback=(route,paused)=>!effectivePause(route,paused) &&
  route.match(/^Human attention:.*$/gm)?.length===1 && /^Human attention:[ \t]*NONE[ \t]*\r?$/m.test(route);
// A readback is a decision for the existing owner, never authority to run a task.
async function openHandoff(project,current,parse){
  const {work,id:actionId,state}=current.value;
  const lease=current.binding?.leaseIdentity, base={work,actionId,state};
  if(!lease || ['CLOSED','OUTCOME_UNKNOWN'].includes(lease.state) || !parse)return {...base,next:'RECONCILE_STATE'};
  const out=parse(await localText(project,'.vydykhai/guard-outbox.md'));
  if(out.issues.some(issue=>!/^Durable outbox: return .* requires routing$/.test(issue)))
    return {...base,next:'RECONCILE_OUTBOX'};
  const applied=new Set(out.routes.filter(r=>r.valid && r.application).map(r=>r.id));
  const receipts=out.returns.filter(r=>{
    const source=r.fields['Task / context / PR / commit / artifact'];
    let w,actor;
    if(source?.startsWith('[')){
      try{
        const tuple=JSON.parse(source);
        if(!Array.isArray(tuple) || tuple.length!==4 || !tuple.every(x=>typeof x==='string' && x.length))return false;
        [w,,actor]=tuple;
      }catch{return false;}
    }else [w,actor]=(source||'').split(/\s+\/\s+/);
    return r.valid && ownerId(r.id) && !applied.has(r.id) && w===work && lease.owner.split(/\s+\/\s+/).includes(actor);
  });
  // Matching work and actor locates evidence, not the current assignment.
  // Fingerprint the entire outstanding set; a retained older item must not mask arrivals.
  if(receipts.length)return {...base,next:'CHECK_RETURN_BINDINGS',count:receipts.length,
    candidates:receipts.slice(-4).map(r=>r.id),digest:digestText(JSON.stringify(receipts.map(r=>r.sha256).sort()))};
  return {...base,next:state==='WAITING'?'CHECK_RESUME_CONDITION':state==='WORKING'?'RETAIN_OWNER':'RECONCILE_ACTION'};
}
async function updatedPlan(project){
  const lock=JSON.parse(await localText(project,'.vydykhai-lock.json')||'null'), p=lock?.adoptionPlan;
  const sha=v=>typeof v==='string' && /^[a-f0-9]{64}$/.test(v);
  return p?.schema==='vydykhai.adoption-plan.v1' && p.target?.version===lock.installedVersion &&
    sha(p.id) && sha(p.supersedesPlanId) && p.id!==p.supersedesPlanId?p.id:null;
}
export function historicalLocalWork(route,session,readContinuation){
  const current=readContinuation(route);
  if(!sessionId(session) || routeOwner(route).native!==session || !current.key ||
     current.orchestrator!=='codex://threads/'+session || current.value.work.length>256)throw Error('Historical owner/work unresolved');
  return {source:'PROJECT_STATE.md',session,work:current.value.work};
}
async function stateBinding(project){
  const raw=await localText(project,sourceFile);
  if(!raw && !await lstat(path.join(project,sourceFile)).catch(e=>{if(e.code!=='ENOENT')throw e;}))return null;
  const b=JSON.parse(raw||'null');
  if(!b || !sessionId(b.generation) || !sessionId(b.session) || !issuePath(b.url))throw Error('Invalid State binding; reconcile current owner/source');
  return b;
}
export async function preUpdateWork(project,session,readContinuation,fetchState=githubState){
  try{
    project=await realpath(project);
    const b=await stateBinding(project);
    if(b && b.session!==session)return null;
    const route=b?await fetchState(project,b):await localText(project,'PROJECT_STATE.md');
    const current=readContinuation(route),native=routeOwner(route).native;
    if(!current.key || !native || (b && b.session!==native) || current.orchestrator!=='codex://threads/'+native ||
       current.value.work.length>256)return null;
    return {source:b?.url||'PROJECT_STATE.md',session:native,work:current.value.work};
  }catch{return null;} // Unavailable prior State cannot be inferred after installation.
}
export async function savedAcceptance(project){
  const raw=await localText(project,'.vydykhai/update-acceptance.json');
  return raw?JSON.parse(raw):undefined;
}
export async function foregroundState(project,{session,url,readContinuation,parse,fetchState=githubState,launchInput=false,expectWork,receipt}){
  project=await realpath(project);
  if(!sessionId(session))throw Error('actual owner session required');
  const prior=await stateBinding(project);
  const binding=url?{session,url,generation:prior?.generation||randomUUID()}:prior;
  if(binding && (!sessionId(binding.generation) || !issuePath(binding.url) || binding.session!==session ||
      (prior && (prior.url!==binding.url || prior.session!==session))))throw Error('State binding conflict; reconcile current owner/source');
  const route=binding?await fetchState(project,binding):await localText(project,'PROJECT_STATE.md');
  const current=readContinuation(route);
  if(!current.key || routeOwner(route).native!==session ||
      current.orchestrator!=='codex://threads/'+session)throw Error('State or current owner/action unresolved');
  const lock=!launchInput && JSON.parse(await localText(project,'.vydykhai-lock.json')||'{}');
  let marker=lock?.ownerHandoff;
  if(marker && receipt===undefined)receipt=await savedAcceptance(project);
  if(marker && receipt && (await import('./adoption-plan.mjs')).assessUpdateAcceptance({version:lock.installedVersion,sourceRevision:lock.sourceRevision,
    workspace:project,ownerHandoff:marker},receipt).checks.find(c=>c.id==='continuation').status==='CONFIRMED'){
    marker=null;
    if(!url && expectWork===undefined)expectWork=current.value.work;
  }
  if(marker && !url && expectWork===undefined){
    if(!marker.before?.work)return {status:'LIMITED',reason:'PRE_UPDATE_WORK_UNCONFIRMED',executionAuthorized:false};
    expectWork=marker.before.work;
  }
  // Owner readback does not install a callback, bind a locator or authorize a launch.
  if(expectWork!==undefined){
    if(launchInput || typeof expectWork!=='string' || !expectWork.trim() || expectWork.length>256 ||
       /[\r\n]/.test(expectWork))throw Error('expected work key required for read-only owner handoff');
    const source=binding?.url||'PROJECT_STATE.md', work=current.value.work;
    const evidence={source,sourceSha256:digestText(route),work,executionAuthorized:false};
    if(work!==expectWork)return {...evidence,status:'LIMITED',reason:'WORK_MISMATCH',expectedWork:expectWork};
    if(marker && (!marker.before || marker.before.work!==work || marker.before.session!==session || marker.before.source!==source))
      return {...evidence,status:'LIMITED',reason:'PRE_UPDATE_WORK_UNCONFIRMED',expectedWork:expectWork};
    const local=JSON.parse(await localText(project,'.vydykhai/guard-foreground.json')||'{}');
    const clear=clearForReadback(route,local.paused);
    const handoffId=marker?.id;
    return {...evidence,status:'OWNER_READBACK_ONLY',session,expectedWork:expectWork,...(handoffId?{handoffId}:{}),
      handoff:clear?await openHandoff(project,current,parse):{next:'HOLD'}};
  }
  const expected=hookConfigs(project).expected;
  if(JSON.stringify(JSON.parse(await localText(project,'.codex/hooks.json')||'null'))!==JSON.stringify(expected))throw Error('managed Stop is not installed; custom hooks preserved');
  const dir=path.join(project,'.vydykhai');
  if(await realpath(dir)!==dir)throw Error('redirected Guard directory');
  if(url && !prior)await writeFile(path.join(project,sourceFile),JSON.stringify(binding)+'\n',{flag:'wx',mode:0o600});
  const state=JSON.parse(await localText(project,'.vydykhai/guard-foreground.json')||'{}');
  const source=binding?.url||'PROJECT_STATE.md',sourceSha256=createHash('sha256').update(route).digest('hex');
  if(launchInput){
    if(effectivePause(route,state.paused) || route.match(/^Human attention:.*$/gm)?.length!==1 ||
       !/^Human attention:[ \t]*NONE[ \t]*\r?$/m.test(route))throw Error('Current pause/attention does not admit a fresh launch');
    const p=current.launchReceipt, lane=current.ownerRoute;
    if(current.value.state!=='READY' || lane?.next!=='action-receipt' || !p || p.actionId!==current.value.id ||
        typeof p.file!=='string' || !/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,125}\.json$/.test(p.file) ||
        typeof p.sha256!=='string' || !/^[a-f0-9]{64}$/.test(p.sha256))
      throw Error('Bind the accepted receipt and its separate PREPARED worker to the current READY action; do not start from history');
    const raw=await localText(project,'.vydykhai/'+p.file);
    if(!raw || createHash('sha256').update(raw).digest('hex')!==p.sha256)throw Error('Accepted launch receipt missing or changed');
    const receipt=JSON.parse(raw);
    if(receipt.work!==current.value.work || receipt.actor!==lane.worker || receipt.routing?.orchestrator!==current.orchestrator)
      throw Error('Accepted launch receipt does not match current work, worker or coordinator');
    return {receipt,sourceSha256,receiptSha256:p.sha256};
  }
  const last=state.lastOwnerStop?.session===session && state.lastOwnerStop.source===source &&
    state.lastOwnerStop.generation===(binding?.generation||null)?state.lastOwnerStop:null;
  const canReconcile=clearForReadback(route,state.paused);
  return {status:'CONFIGURED_STATE_BOUND',source,session,work:current.value.work,actionId:current.value.id,state:current.value.state,
    ...(marker && url?{handoff:{next:'OWNER_HANDOFF_PENDING',executionAuthorized:false}}:
      parse?{handoff:canReconcile?await openHandoff(project,current,parse):{next:'HOLD'}}:{}),
    sourceSha256,lastObservedStop:last,callbackEvidence:!last?'UNOBSERVED':last.sourceSha256===sourceSha256?'LOCAL_RECORD_CURRENT':'LOCAL_RECORD_HISTORICAL'};
}

async function localText(project,relative){
  const file=path.join(project,relative);
  try{
    if(await realpath(file)!==file)throw Error('project source is redirected');
    const info=await stat(file);
    if(!info.isFile() || info.size>2*1024*1024)throw Error('project source outside supported bounds');
    return await readFile(file,'utf8');
  }catch(e){if(e.code==='ENOENT')return '';throw e;}
}
export async function changedReturns(project,previous,parse,scopedReceipt){
  const relative='.vydykhai/guard-outbox.md',file=path.join(project,relative);
  let stamp='absent';
  try{
    if(await realpath(file)!==file)throw Error('redirected outbox');
    const s=await stat(file,{bigint:true});if(!s.isFile() || s.size>2097152n)throw Error('invalid outbox');
    stamp=[s.dev,s.ino,s.size,s.ctimeNs,s.mtimeNs].join(':');
  }catch(e){if(e.code!=='ENOENT')throw e;}
  if(scopedReceipt===undefined && previous?.stamp===stamp && Array.isArray(previous.routed) &&
      Array.isArray(previous.reports) && Array.isArray(previous.bound))return previous;
  const result=parse(await localText(project,relative));
  if(!result.issues.every(x=>/^Durable outbox: return .* requires routing$/.test(x)))throw Error('invalid outbox; existing evidence retained');
  const rows=new Map(result.returns.map(r=>[r.id,r.fields]));
  const pending=result.pendingReturnIds.map(id=>{
    if(!/^[a-zA-Z0-9_.:-]{1,180}$/.test(id))throw Error('unsafe receipt id');
    const row=rows.get(id);return [id,row.Status,createHash('sha256').update(JSON.stringify(row)).digest('hex')];
  });
  const reports=result.returns.map(r=>[r.id,createHash('sha256').update(JSON.stringify(r.fields)).digest('hex')]);
  const bound=result.routes.filter(row=>row.valid && row.application).map(row=>row.id);
  const row=rows.get(scopedReceipt);
  const target=row?{source:row['Task / context / PR / commit / artifact'],status:row.Status}:undefined;
  return {stamp,pending,routed:result.routedReturnIds,bound,reports,...(target?{target}:{})};
}
async function writeAtomic(file,data){
  const tmp=file+'.'+randomUUID();try{
    await writeFile(tmp,JSON.stringify(data)+'\n',{flag:'wx',mode:0o600});await rename(tmp,file);
  }finally{await rm(tmp,{force:true});}
}
export function waitClaimName(owner,receipt){
  return 'manager-wait-'+createHash('sha256').update(JSON.stringify([owner,receipt])).digest('hex')+'.json';
}
export function compactWaitView(view){
  const fields=['dod','obligations','pause','effects','spend','sources'];
  if(!fields.every(k=>typeof view?.[k]==='string' && view[k].length<=768))throw Error('invalid compact wait view');
  return Object.fromEntries(fields.map(k=>[k,view[k]]));
}
const toolMatcher='^(?:(?:collaboration|multi_agent_v1)(?:__|[.:/])?)?(?:followup_task|wait_agent)$';
const selfReadName='mcp__codex_app__read_thread';
const previousEntry=toolMatcher+'|^'+selfReadName+'$';
// The installed orchestrator prepares the actual Codex call. The hook can
// consume its digest once. Neither step proves delivery or native settings.
const visibleMatcher='^(?:mcp__)?codex_app(?:__|[.:/])?send_message_to_thread$';
const visibleTool=name=>typeof name==='string' && new RegExp(visibleMatcher).test(name);
const visibleScope=a=>digestText(JSON.stringify([a.work,a.revision,a.actor,a.role]));
const visiblePair=p=>digestText(JSON.stringify([p.model,p.effort]));
const visibleBase=p=>digestText(JSON.stringify([p.source,p.model,p.effort]));
const visibleKey=(id,turn)=>digestText(JSON.stringify([id,turn]));
const visibleArgs=a=>digestText(JSON.stringify([a.threadId,a.prompt,a.model,a.thinking]));

async function visibleDelivery(state,session,request,event,basis){
  const input=event?event.tool_input:request.input;
  const id=input?.threadId;
  if(!ownerId(id) || id===session)return limited('Invalid visible worker');
  const target=digestText(id), records=state.visibleDelivery??{}, prior=records[target];
  if(event){
    if(!prior?.pending || prior.admitted || prior.basis!==basis || prior.until<=Date.now() ||
        Object.keys(input).length!==4 || !['threadId','prompt','model','thinking'].every(k=>typeof input[k]==='string') ||
        prior.args!==visibleArgs(input))
      return limited('Use exact fresh --prepare-send args once, including model and thinking. Reconcile any pending send without retry.');
    prior.admitted=true;
    return {status:'ADMITTED'};
  }
  if(request.op==='--confirm-send'){
    const n=input;
    if(!prior?.pending || prior.owner!==digestText(session) || n.actor!==id ||
        !Number.isFinite(Date.parse(n.observedAt)) || Date.parse(n.observedAt)<prior.created ||
        Date.parse(n.observedAt)>Date.now() || n.messageSha256!==prior.message ||
        ![n.work,n.revision,n.role,n.model,n.effort,n.evidence].every(x=>typeof x==='string' && x.trim()) ||
        !validTurn(n.turnId) || !validTurn(n.previousTurnId) || n.turnId===n.previousTurnId ||
        prior.scope!==visibleScope(n) || prior.key!==visibleKey(id,n.previousTurnId) ||
        state.visibleClaims?.[visibleKey(id,n.turnId)])
      return limited('Need independent current recipient turn metadata, no replay');
    if(prior.pair!==visiblePair(n))return limited('Native profile mismatch, reconcile without replay');
    const due=prior.restore;
    records[target]=due?{due,turn:digestText(n.turnId)}:{};
    return {status:'READBACK_MATCH',hookObserved:prior.admitted,nativeVerified:false,restorePending:Boolean(due),replayAuthorized:false};
  }
  if(request.op!=='--prepare-send')return limited('Unknown visible operation');
  const {assignment:a,activity:n}=input;
  if(!validTurn(a?.previousTurnId) || prior?.pending)return limited('Pending or unknown visible delivery. Reconcile without replay.');
  const key=visibleKey(id,a.previousTurnId);
  if(state.visibleClaims?.[key])return limited('Prior recipient turn already claimed');
  const {visibleChatArgs}=await import('./task-continuity.mjs');
  const args=visibleChatArgs(input), r=a.recovery;
  const scope=visibleScope(a), base=visibleBase(a.spawnProfile);
  if(prior?.due && !n.manualProfile && (prior.turn!==digestText(n.turnId) || prior.due.scope!==scope ||
      prior.due.base!==base || r?.state!=='resolved' || visibleBase(r.profile)!==prior.due.raised ||
      digestText(r.blocker)!==prior.due.blocker))
    return limited('Restore the original assignment profile or reconcile a documented human change');
  const once=r?.state==='once';
  const until=Math.min(Date.now()+60000,Date.parse(n.observedAt)+300000,once?Date.parse(r.until):Infinity);
  if(!(until>Date.now()))return limited('Expired visible delivery');
  (state.visibleClaims??={})[key]=true;
  state.visibleDelivery=records;
  records[target]={pending:true,admitted:false,owner:digestText(session),basis,scope,key,until,
    created:Date.now(),message:digestText(args.prompt),args:visibleArgs(args),pair:visiblePair({model:args.model,effort:args.thinking}),
    ...(once?{restore:{base,scope,raised:visibleBase(r.profile),blocker:digestText(r.blocker)}}:{})};
  return {status:'PREPARED',args,expiresAt:new Date(until).toISOString(),delivery:'UNVERIFIED',replayAuthorized:false};
}
const entryMatcher=previousEntry+'|'+visibleMatcher;
export const ownerMetadataRead=e=>e?.hook_event_name==='PreToolUse' && e.tool_name===selfReadName &&
  sessionId(e.session_id) && validTurn(e.turn_id) && e.tool_input?.threadId===e.session_id &&
  e.tool_input.includeTurns===false && (e.tool_input.hostId===undefined || e.tool_input.hostId==='local');
export const guardedNativeTool=name=>typeof name==='string' && (new RegExp(toolMatcher).test(name) || visibleTool(name));
const digestText=value=>createHash('sha256').update(value).digest('hex');
const fingerprint=s=>digestText(s.trim().replace(/\s+/g,' ').toLowerCase());
const validTurn=turn=>typeof turn==='string' && /^[\w:-]{1,180}$/.test(turn);
const limited=reason=>({status:'LIMITED',reason});
function stopHistory(state){
  return state.ownerStopHistory??{epoch:0,recent:[]};
}
function rememberStop(state,session,turn){
  const {epoch,recent}=stopHistory(state);
  if(recent.some(([owner,id])=>owner===session && id===turn))return false;
  if(!Number.isSafeInteger(epoch+1))throw Error('invalid owner Stop epoch');
  const {session:priorOwner,turn:prior}=state.lastOwnerStop??{};
  const legacy=epoch===0 && ownerId(priorOwner) && validTurn(prior) &&
    (priorOwner!==session || prior!==turn)?[[priorOwner,prior]]:[];
  state.ownerStopHistory={epoch:epoch+1,recent:[...legacy,...recent,[session,turn]].slice(-16)};
  return true;
}
async function interruptContendedStop(project,session,turn){
  const binding=await stateBinding(project);
  const owner=binding?binding.session:routeOwner(await localText(project,'PROJECT_STATE.md')).owner;
  if(owner!==session)return;
  // Independent of the Guard lock. A new revision invalidates prior fences even if an older turn ID recurs.
  await writeAtomic(path.join(project,stopMarkerFile),{session,turn,revision:randomUUID()});
}
function cursorHas(cursor,receipt){
  return cursor?.reports?.some(([id])=>id===receipt) || cursor?.pending?.some(([id])=>id===receipt) ||
    cursor?.routed?.includes(receipt) || cursor?.bound?.includes(receipt);
}
export const nativeResumeUnavailable='Managed Codex follow-up cannot verify this handoff. Keep the current owner and reconcile the last Return. Review a delivered candidate, or launch only separately authorized unstarted work; never replay or replace an active worker.';
function admitWait(opened,grant,event,route){
  const live=opened.wait, now=Date.now(), basis=digestText(route);
  if(grant){
    if(grant.op!=='wait')return limited(nativeResumeUnavailable);
    if(!Number.isFinite(grant.deadline) || grant.deadline<=now)return limited('Admission deadline exhausted');
    if(live?.used && live.identity===grant.identity)return limited('Already used; reconcile the Return without replay');
    if(live && !live.used && live.deadline>now && live.identity!==grant.identity)return limited('Use the outstanding admission first');
    opened.wait={...grant,basis};return {status:'OWNER_BOUND'};
  }
  if(opened.turn!==event.turn_id || !live || live.used || live.basis!==basis || live.deadline<=now)
    return limited('No live wait admission; use the bound Return, not status polling');
  const input=event.tool_input ?? {};
  if(input.timeout_ms!==live.args.timeout_ms || JSON.stringify(input.targets)!==JSON.stringify(live.args.targets) ||
      !Object.keys(input).every(k=>Object.hasOwn(live.args,k)) || live.deadline-now<10000)
    return limited('Use the single admitted waitArgs for the intended worker and remaining deadline');
  live.used=true;
  return {status:'ADMITTED',updatedInput:{...input,timeout_ms:Math.min(input.timeout_ms,live.deadline-now)}};
}
export async function portableGuard(project,{parse,readOutbox,session,decision,receipt,bindingOnly=false,event,nativeGrant,checkNativeWait=false,readContinuation,fetchState=githubState,expectedStateSha256,localReturn,visibleRequest}={}){
  project=await realpath(project);
  const dir=path.join(project,'.vydykhai');await mkdir(dir,{recursive:true});
  if(await realpath(dir)!==dir)throw Error('redirected project state');
  const lock=path.join(dir,'guard-foreground.lock'),file=path.join(dir,'guard-foreground.json');
  const stop=event?.hook_event_name==='Stop' && ownerId(session) && validTurn(event.turn_id);
  try{await mkdir(lock);}catch(e){
    if(e.code!=='EEXIST')throw e;
    if(stop)await interruptContendedStop(project,session,event.turn_id);
    return limited('foreground state busy or interrupted');
  }
  try{
    let state;const previous=await localText(project,'.vydykhai/guard-foreground.json');
    state=previous?JSON.parse(previous):{schema:1,background:'UNSET',paused:false,seen:[]};
    if(state.schema!==1 || !Array.isArray(state.seen) || !['UNSET','DECLINED','APPROVED'].includes(state.background))throw Error('invalid Guard state');
    if(localReturn!==undefined && (!localReturn || typeof localReturn!=='object' || Array.isArray(localReturn) ||
        !ownerId(receipt) ||
        (localReturn.fresh!==undefined && typeof localReturn.fresh!=='boolean') ||
        (localReturn.turn!==undefined && !validTurn(localReturn.turn)) ||
        (localReturn.source!==undefined && typeof localReturn.source!=='string') ||
        event || nativeGrant || checkNativeWait || decision))return limited('invalid local Return binding');
    const opened=state.ownerTurn;
    const selfRead=ownerMetadataRead(event) && event.session_id===session && await realpath(event.cwd)===project;
    if(event?.tool_name===selfReadName && !selfRead)return limited('not an owner metadata read');
    if(selfRead && opened)return limited('existing owner turn retained');
    // Retire the old turn before fallible IO. A repeated Stop must not replay after a failed read.
    if(opened && opened.session===session && (event?.hook_event_name==='UserPromptSubmit' ||
        (event?.hook_event_name==='Stop' && opened.turn===event.turn_id))){
      if(stop)rememberStop(state,session,event.turn_id);
      delete state.ownerTurn;await writeAtomic(file,state);
    }
    const binding=await stateBinding(project);
    if(stop && binding && binding.session===session && rememberStop(state,session,event.turn_id))await writeAtomic(file,state);
    const before=JSON.stringify(state);
    const sending=event?.hook_event_name==='PreToolUse' && visibleTool(event.tool_name);
    if(!selfRead && !sending && event?.hook_event_name==='PreToolUse' && (binding?.session===session || opened?.session===session)){
      if(event.tool_name.endsWith('followup_task'))return limited(nativeResumeUnavailable);
      if(opened?.turn!==event.turn_id || !opened?.wait || opened.wait.used)return limited('No outstanding wait; do not poll');
    }
    const readRoute=()=>binding?(session===binding.session?fetchState(project,binding):''):localText(project,'PROJECT_STATE.md');
    const route=await readRoute();
    if(expectedStateSha256 && digestText(route)!==expectedStateSha256)return {status:'LIMITED',reason:'State changed since launch selection; reread current assignment'};
    const source=binding?.url||'PROJECT_STATE.md';
    const generation=binding?.generation??null;
    const {native,owner}=routeOwner(route);
    if(binding && binding.session===session && native!==session)return {status:'LIMITED',reason:'bound State no longer identifies the native owner'};
    state.paused=effectivePause(route,state.paused);
    if(sending || visibleRequest){
      if(!ownerId(session))return limited('Missing visible sender identity');
      const current=binding?.session??owner;
      if(sending && current && current!==session && !state.nativeOwners?.includes(session)){
        const target=event.tool_input?.threadId;
        if(ownerId(target) && state.visibleDelivery?.[digestText(target)]?.pending)
          return limited('Visible delivery belongs to another sender');
        return {status:'OTHER_OWNER'};
      }
      if(owner!==session || !current || current!==session)return limited('Visible sender is not the current owner');
      const confirm=!sending && visibleRequest.op==='--confirm-send';
      if(!confirm){
        if(!clearForReadback(route,state.paused)){
          if(JSON.stringify(state)!==before)await writeAtomic(file,state);
          return limited('Visible dispatch needs explicit clear attention and no pause');
        }
        const marker=JSON.parse(await localText(project,stopMarkerFile)||'null');
        if(opened && (opened.session!==session || opened.source!==source || opened.generation!==generation ||
            (marker?.session===session && marker.turn===opened.turn)))return limited('Stale visible owner turn');
        if(sending && (event.session_id!==session || !validTurn(event.turn_id) ||
            opened?.turn!==event.turn_id || stopHistory(state).recent.some(([s,t])=>s===session && t===event.turn_id)))
          return limited('No active owner turn for visible delivery');
      }
      const basis=digestText(JSON.stringify([session,opened?.turn,source,generation,route]));
      const result=await visibleDelivery(state,session,visibleRequest,event,basis);
      if(result.status==='PREPARED' && !state.nativeOwners?.includes(session))(state.nativeOwners??=[]).push(session);
      if(JSON.stringify(state)!==before)await writeAtomic(file,state);
      return result;
    }
    if(selfRead){
      // Observe the host turn, never grant a tool or replace an existing turn.
      const marker=JSON.parse(await localText(project,stopMarkerFile)||'null');
      const current=readContinuation?.(route);
      if(!binding || native!==session)return limited('metadata read has no bound State owner');
      if(state.paused){if(JSON.stringify(state)!==before)await writeAtomic(file,state);return {status:'PAUSED'};}
      if(!current?.key ||
          current.orchestrator!=='codex://threads/'+session || current.value.state!=='READY' ||
          route.match(/^Human attention:.*$/gm)?.length!==1 || !/^Human attention:[ \t]*NONE[ \t]*\r?$/m.test(route) ||
          state.lastOwnerStop?.turn===event.turn_id || stopHistory(state).recent.some(([s,t])=>s===session && t===event.turn_id) ||
          marker?.turn===event.turn_id)return limited('no new live owner binding');
      state.ownerTurn={session,turn:event.turn_id,source,generation,work:current.value.work,prior:current.value.id,
        step:fingerprint(current.value.action),basis:fingerprint(current.value.evidence)};
      await writeAtomic(file,state);return {status:'OWNER_BOUND'};
    }
    if(opened && (state.paused || (binding?.session ?? owner)!==opened.session)){
      delete opened.resume;delete opened.wait;
    }
    let scopedCursor,interrupted;
    if(localReturn){
      if(state.paused){
        if(owner===session && !bindingOnly && !localReturn.fresh && JSON.stringify(state)!==before)await writeAtomic(file,state);
        return {status:'PAUSED'};
      }
      if(!owner || owner!==session)return limited('local Return owner is not bound');
      const marker=await localText(project,stopMarkerFile), interrupt=marker?JSON.parse(marker):null;
      if(marker && (!ownerId(interrupt?.session) || !validTurn(interrupt.turn) || !sessionId(interrupt.revision)))
        throw Error('invalid owner Stop marker');
      interrupted=async()=>await localText(project,stopMarkerFile)!==marker;
      const {epoch,recent}=stopHistory(state), lastStop=recent.findLast(([owner])=>owner===session)?.[1];
      const legacyStop=state.lastOwnerStop?.session===session?state.lastOwnerStop.turn:null;
      const interruptedTurn=interrupt?.session===session?interrupt.turn:null;
      const stopped=turn=>turn===legacyStop || turn===interruptedTurn || recent.some(([owner,id])=>owner===session && id===turn);
      const open=opened?.session===session && validTurn(opened.turn)?opened:null;
      if(localReturn.turn!==undefined && (stopped(localReturn.turn) || (open && open.turn!==localReturn.turn)))
        return limited('host turn already stopped or contradicts the open owner turn');
      if(open && (open.source!==source || open.generation!==generation || stopped(open.turn)))
        return limited('open owner turn is not live for the current State source');
      // Host turn is checked separately: preflight need not have it when the enclosing call does.
      const lifetime=open?['open',open.turn]:['last-stop',lastStop??legacyStop];
      const ownerFence=digestText(JSON.stringify([session,source,generation,lifetime,epoch,interrupt?.revision??null]));
      if(localReturn.fence!==undefined && localReturn.fence!==ownerFence)
        return limited('local Return owner fence no longer matches');
      if(localReturn.fresh || !bindingOnly){
        if(typeof parse!=='function')return limited('current outbox evidence unavailable');
        scopedCursor=await changedReturns(project,state.cursor,parse,localReturn.fresh?undefined:receipt);
        if(localReturn.fresh && (cursorHas(scopedCursor,receipt) || cursorHas(state.cursor,receipt) ||
            state.seen.some(([id])=>id===receipt)))return limited('local Return receipt already exists; reconcile without replay');
        if(!localReturn.fresh && localReturn.source!==undefined && cursorHas(scopedCursor,receipt) &&
            scopedCursor.target?.source!==localReturn.source)return limited('local Return source does not match the accepted assignment');
      }
      // Preflight must not advance even the shared cursor. The enclosing foreground call owns the observer.
      if(bindingOnly || localReturn.fresh)
        return await interrupted()?limited('local Return interrupted by owner Stop'):{status:'OWNER_BOUND',ownerFence};
    }
    if(stop && owner && owner===session)rememberStop(state,session,event.turn_id);
    if(nativeGrant || checkNativeWait || event?.hook_event_name==='PreToolUse'){
      if(JSON.stringify(state)!==before)await writeAtomic(file,state);
      if(event?.hook_event_name==='PreToolUse' && ((binding && binding.session!==session) || (owner && owner!==session)))
        return state.nativeOwners?.includes(session)?{status:'LIMITED',reason:'former owner; admission revoked'}:{status:'OTHER_OWNER'};
      if(state.paused)return {status:'PAUSED'};
      if(!owner || owner!==session)return {status:'LIMITED',reason:'wait owner is not bound'};
      if(nativeGrant?.op==='resume' || event?.tool_name?.endsWith('followup_task'))return limited(nativeResumeUnavailable);
      const enrolled=event || JSON.parse(await localText(project,'.codex/hooks.json') || '{}')
        .hooks?.PreToolUse?.some(entry=>entry.matcher===toolMatcher || entry.matcher===previousEntry || entry.matcher===entryMatcher);
      if(enrolled){
        if(opened?.session!==session || !opened.turn || opened.source!==source || opened.generation!==(binding?.generation??null))
          return limited('No open owner turn bound to the current State; read your own chat once with read_thread(includeTurns:false), then retry preparation only if bound');
        const marker=JSON.parse(await localText(project,stopMarkerFile)||'null');
        if(marker?.session===session && marker.turn===opened.turn)return limited('Owner turn interrupted by Stop');
        if(checkNativeWait && opened.wait && !opened.wait.used && opened.wait.deadline>Date.now())
          return {status:'LIMITED',reason:'Outstanding native wait: receive its Return before transferring more work'};
        // Preflight only: the real handle and one-shot wait admission come after spawn.
        if(checkNativeWait && !nativeGrant)return {status:'OWNER_BOUND'};
        const r=admitWait(opened,nativeGrant,event,route);
        if(r.status==='OWNER_BOUND' && !state.nativeOwners?.includes(session))(state.nativeOwners??=[]).push(session);
        if(JSON.stringify(state)!==before)await writeAtomic(file,state);
        return r;
      }
    }
    if(decision)state.background=decision;
    // An unbound or foreign session must not acknowledge the owner's notices.
    let continueOwner=false,ownerRoute,handoff;
    if(owner && owner===session && event && typeof readContinuation==='function' &&
        validTurn(event.turn_id)){
      const turn=event.turn_id, current=readContinuation(route);
      const valid=!state.paused && current.key && current.orchestrator==='codex://threads/'+session;
      const noAttention=route.match(/^Human attention:.*$/gm)?.length===1 && /^Human attention:[ \t]*NONE[ \t]*\r?$/m.test(route);
      if(event.hook_event_name==='UserPromptSubmit'){
        if(valid && noAttention)ownerRoute=current.ownerRoute;
        // Baseline only. A fresh prompt (including a pause) cannot inherit an old continuation.
        state.ownerTurn={session,turn,source,generation:binding?.generation||null,work:valid?current.value.work:null,prior:valid?current.value.id:null,
          ...(valid?{step:fingerprint(current.value.action),basis:fingerprint(current.value.evidence)}:{})};
      }else if(event.hook_event_name==='Stop' && opened?.session===session && opened.turn===turn){
        delete state.ownerTurn;
        continueOwner=Boolean(valid && event.stop_hook_active===false && opened.source===source &&
          opened.generation===(binding?.generation||null) && opened.work===current.value.work &&
          opened.step && opened.basis && opened.step!==fingerprint(current.value.action) &&
          opened.basis!==fingerprint(current.value.evidence) &&
          opened.prior!==current.value.id && current.value.state==='READY' &&
          ['PREPARED','RETURNED','WAITING'].includes(current.binding.leaseIdentity?.state) &&
          noAttention);
      }
      const onEntry=event.hook_event_name==='UserPromptSubmit';
      const onStop=stop && event.stop_hook_active===false && opened?.session===session && opened.turn===turn &&
        opened.source===source && opened.generation===generation && opened.work===current.value?.work;
      if(valid && native===session && noAttention && (onStop || onEntry) && readOutbox){
        const plan=await updatedPlan(project), next=await openHandoff(project,current,readOutbox);
        const key=digestText(JSON.stringify([session,source,generation]));
        const prior=state.ownerHandoff?.key===key?state.ownerHandoff:{key};
        const late=next.next==='CHECK_RETURN_BINDINGS'?next.digest:null;
        if((plan && plan!==prior.plan) || (late && (onEntry || late!==prior.late))){
          handoff=next;
          if(onStop){state.ownerHandoff={key,plan,late};continueOwner=true;}
        }
      }
      if(event.hook_event_name==='Stop' && current.key && native===session){
        state.lastOwnerStop={source,session,turn,generation:binding?.generation||null,actionId:current.value.id,state:current.value.state,
          sourceSha256:createHash('sha256').update(route).digest('hex'),decision:continueOwner?'CONTINUE':'QUIET'};
      }
    }
    const changed=[];
    let cursor=state.cursor;
    if(parse && !state.paused && owner && owner===session){
      cursor=scopedCursor??await changedReturns(project,state.cursor,parse);
      if(!localReturn)state.cursor=cursor;
      const seen=new Map(state.seen.map(r=>[r[0],r]));
      for(const [id,hash] of cursor.reports){
        if(localReturn && id!==receipt)continue;
        if(seen.has(id) && seen.get(id)[2]!==hash)throw Error('conflicting immutable return; reconcile without replay');
        if(localReturn && !seen.has(id) && cursor.routed.includes(id))state.seen.push([id,cursor.target.status,hash]);
      }
      for(const item of cursor.pending){
        if(receipt && receipt!==item[0])continue;
        const previous=seen.get(item[0]);
        if(previous && previous[2]!==item[2])throw Error('conflicting immutable return; reconcile without replay');
        if(!previous && changed.length<16){state.seen.push(item);changed.push(item.slice(0,2));}
      }
    }
    let managerView;
    if(!receipt && changed.length){
      for(const [id] of changed){
        const raw=await localText(project,'.vydykhai/'+waitClaimName(owner,id));
        if(!raw)continue;
        const claim=JSON.parse(raw);
        if(claim.owner!==owner || claim.receipt!==id)throw Error('manager wait binding mismatch');
        managerView={receipt:id,dispatchView:compactWaitView(claim.view)};
        break;
      }
    }
    if(interrupted && await interrupted())return limited('local Return interrupted by owner Stop');
    if(localReturn && expectedStateSha256 && cursorHas(cursor,receipt) && digestText(await readRoute())!==expectedStateSha256)
      return limited('State changed while observing the local Return; reconcile current assignment');
    const wrote=JSON.stringify(state)!==before || !previous;
    if(wrote)await writeAtomic(file,state);
    if(interrupted && await interrupted()){
      // The contended Stop uses a separate file. Undo only this observation, never its interruption.
      if(wrote){
        if(previous)await writeAtomic(file,JSON.parse(previous));
        else await rm(file,{force:true});
      }
      return limited('local Return interrupted by owner Stop');
    }
    if(receipt){
      if(state.paused)return {status:'PAUSED'};
      if(!owner || owner!==session)return {status:'LIMITED',reason:'wait owner is not bound'};
      if(bindingOnly)return {status:'OWNER_BOUND'};
      if(typeof parse!=='function')return {status:'LIMITED',reason:'current outbox evidence unavailable'};
      if(cursor?.routed?.includes(receipt)){
        // A legacy route closes notification, not the owner's application obligation.
        if(!cursor.bound.includes(receipt))return {status:'APPLICATION_PENDING',application:'RECONCILE_CURRENT_STATE_WITHOUT_REPLAY'};
        return {status:'ALREADY_RECONCILED',application:'RECORDED_NOT_EXECUTION_PROOF',assurance:'DECLARED_ROUTE_NOT_TASK_ACCEPTANCE'};
      }
      if(changed.length)return {status:'RETURN',changed,application:'PENDING'};
      // Observation deduplicates notification, not the owner's obligation to apply.
      if(cursor?.pending?.some(([id])=>id===receipt))return {status:'APPLICATION_PENDING',receipt};
      if(state.seen.some(([id])=>id===receipt))return {status:'LIMITED',reason:'observed return missing from current outbox; reconcile retained evidence'};
    }
    return {status:state.paused?'PAUSED':continueOwner?'OWNER_STEP_READY':changed.length?'CHANGED':'QUIET',background:state.background,changed,...(managerView?{managerView}:{}),
      ...(handoff?{handoff}:{}),...(ownerRoute && !state.cursor?.pending?.length ? {ownerRoute} : {})};
  }finally{await rm(lock,{recursive:true});}
}
function hookConfigs(project){
  const script=path.join(project,'scripts/project-guard-hook.mjs');
  const unsafe=process.platform==='win32'?/[%"!&|<>^$`\r\n]/:/[\r\n]/;
  if(unsafe.test(script))throw Error('hook command path unsupported');
  const quoted=process.platform==='win32'?'"'+script+'"':"'"+script.replaceAll("'","'\\''")+"'";
  const group=[{hooks:[{type:'command',command:'node '+quoted}]}];
  const legacy={hooks:{SessionStart:group,UserPromptSubmit:group}};
  const prior={hooks:{...legacy.hooks,Stop:group}};
  const native=matcher=>({hooks:{...prior.hooks,PreToolUse:[{matcher,hooks:group[0].hooks}]}});
  return {legacy,prior,previous:native(toolMatcher),priorEntry:native(previousEntry),expected:native(entryMatcher)};
}
export async function installOpenHook(project){
  const dir=path.join(project,'.codex');await mkdir(dir,{recursive:true});
  if(await realpath(dir)!==dir)return 'LIMITED (redirected hook directory)';
  const {legacy,prior,previous,priorEntry,expected}=hookConfigs(project);
  const file=path.join(dir,'hooks.json');
  try{await writeFile(file,JSON.stringify(expected,null,2)+'\n',{flag:'wx',mode:0o600});}
  catch(e){
    if(e.code!=='EEXIST')throw e;
    let same=false;
    if((await lstat(file)).isFile()){
      try{
        const current=JSON.stringify(JSON.parse(await localText(project,'.codex/hooks.json')));
        same=current===JSON.stringify(expected);
        if([legacy,prior,previous,priorEntry].some(v=>current===JSON.stringify(v))){await writeAtomic(file,expected);same=true;}
      }
      catch{/* A malformed or redirected custom hook remains owned by the project. */}
    }
    if(!same)return 'LIMITED (existing hook configuration preserved)';
  }
  if(JSON.stringify(JSON.parse(await localText(project,'.codex/hooks.json')))!==JSON.stringify(expected))return 'LIMITED (Stop readback mismatch)';
  return 'CONFIGURED (Stop registered; State binding and native execution require separate readback)';
}
