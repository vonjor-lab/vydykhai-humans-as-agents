import {realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {portableGuard,guardedNativeTool,ownerMetadataRead} from './project-guard-open.mjs';
import {parseDurableOutboxComment as parse,readProductionContinuation} from './vydykhai.mjs';
if(process.argv[1] && await realpath(process.argv[1]).catch(()=>null)===fileURLToPath(import.meta.url)){
  let kind;
  try{
    let raw='';for await(const b of process.stdin){raw+=b;if(Buffer.byteLength(raw)>2*1024*1024)throw Error('oversize hook event');}
    const e=JSON.parse(raw);const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
    kind=e.hook_event_name;
    if(ownerMetadataRead(e) && await realpath(e.cwd)===project){
      kind='owner metadata read';
      await portableGuard(project,{session:e.session_id,event:e,readContinuation:readProductionContinuation});
    }else if(e.hook_event_name==='PreToolUse' && guardedNativeTool(e.tool_name)){
      const r=await portableGuard(project,{session:e.session_id,event:e});
      if(r.status==='ADMITTED' && r.updatedInput)console.log(JSON.stringify({hookSpecificOutput:{
        hookEventName:'PreToolUse',permissionDecision:'allow',updatedInput:r.updatedInput}}));
      else if(!['ADMITTED','OTHER_OWNER'].includes(r.status))console.log(JSON.stringify({hookSpecificOutput:{
        hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:r.reason || r.status}}));
    }else if(['SessionStart','UserPromptSubmit','Stop'].includes(e.hook_event_name) && await realpath(e.cwd)===project){
      const stop=e.hook_event_name==='Stop';
      const r=await portableGuard(project,{parse:stop?undefined:parse,readOutbox:parse,session:e.session_id,event:e,readContinuation:readProductionContinuation});
      const checkpoint=r.handoff?'Current owner checkpoint (not authority): '+JSON.stringify(r.handoff)+'. ':'';
      const route=r.ownerRoute && 'State lease (not authority): '+JSON.stringify(r.ownerRoute)+'. Newer instructions prevail. '+(r.ownerRoute.next==='retain-worker'
        ? 'Retain the existing worker; no duplicate launch or manager-side execution.'
        : 'For authorized technical work use its worker route before inspection.');
      if(r.status==='OWNER_STEP_READY')console.log(JSON.stringify({decision:'block',
        reason:checkpoint+'Reconcile current authority, pause, effects, allowance and review. Take the authorized control step without replay; preserve any gate. Technical work stays with its owner.'}));
      else if(r.status==='CHANGED')console.log(JSON.stringify({hookSpecificOutput:{hookEventName:e.hook_event_name,
        additionalContext:checkpoint+'Pending project returns (id, status); reconcile originals, never replay UNKNOWN: '+JSON.stringify(r.changed)+(r.managerView?' Compact dispatch snapshot; verify current authority and pauses: '+JSON.stringify(r.managerView):'')}}));
      else if(r.status==='LIMITED')console.log(JSON.stringify({systemMessage:r.reason}));
      else if(checkpoint || route)console.log(JSON.stringify({hookSpecificOutput:{hookEventName:e.hook_event_name,additionalContext:checkpoint+(route||'')}}));
      else if(stop)console.log('{}');
    }
  }catch(e){
    if(!kind || kind==='PreToolUse'){console.error('Local Guard LIMITED: '+e.message);process.exitCode=2;}
    else console.log(JSON.stringify({systemMessage:'Local Guard LIMITED: '+e.message}));
  }
}
