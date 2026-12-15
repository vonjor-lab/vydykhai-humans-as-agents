// Local, non-authoritative preparation for an existing lease. No dispatch,
// shared writes, source execution, or service calls. Each event is immutable.
import {createHash,randomUUID} from "node:crypto";
import {lstat,realpath,mkdir,readFile,link,unlink,open} from "node:fs/promises";
import {resolve,relative,sep} from "node:path";
import {section,tableRows} from "./artifact-markdown.mjs";
import {auditMemory,deriveMemoryRoute} from "./memory-route.mjs";

const hash=x=>createHash("sha256").update(typeof x==="string"?x:JSON.stringify(x)).digest("hex");
const check=(ok,message)=>{if(!ok)throw Error(message);};
const label=x=>typeof x==="string" && x.trim().length>0 && x.length<=320 && !/[\r\n]/.test(x);
const stages=["sources","facts","mapping","review"];
const command="node scripts/vydykhai.mjs adoption-step";
const instructions={
  READ_PROJECT_STATE:"Reconcile existing work, Return, pauses and permissions. In the installed root send {state,work,graph,sources:[approved relative paths],readiness?:export path} via --stdin. Only the authorised owner at a safe checkpoint may prepare a private copy.",
  COLLECT_FACTS:"Read the approved originals, including unmarked lines. Before opening the graph send {cursor,facts:[{source,line,kind,request,expect}]}. Use forward, reverse, condition, neighbour and access (or noAccess). Cite each file. No IDs, credentials or private content.",
  MAP_FACTS:"Open the graph now. Send {cursor,graphSha256,checks:[{required?,transfers?,access?,exclude?}]} in fact order. Map transfers as [producer,data,consumer]. Repeat applicable access anchors per request. Reverse needs the three handoff IDs in required. Condition needs a rule containing expect. Neighbour must exclude the changed boundary. Use anticipated IDs for absent facts.",
  REPAIR_SHADOW:"Check proposed transfer rows against the sources. Edit only the private draft. Restore missing edges, aliases, data rules with their exceptions, and safe owner pointers. Check consumer and control against sources. Submit {cursor,review:true} once ready. No cutover.",
  INDEPENDENT_REVIEW:"Return candidate digest to the existing owner for a fresh unhinted reader, access recheck where needed, publication approval and real use. Local preparation never closes adoption.",
  WAIT_CHECKPOINT:"Return the failed bounded attempt and remaining gaps to the existing owner. Do not retry or replace the owner.",
  RECONCILE_OWNER:"Reconcile the current State, authority, sources and prior effects with the same owner. Do not replay.",
};
const answer=(action,data={})=>({status:"PENDING",executionAuthorized:false,command,action,next:instructions[action],...data});
const missing=e=>{if(e.code!=="ENOENT")throw e;};
async function directory(path,create=false){
  if(create)await mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=="EEXIST")throw e;});
  const st=await lstat(path).catch(missing);
  if(!st)return false;
  check(st.isDirectory() && await realpath(path)===path,"Unsafe adoption directory");
  return true;
}
async function local(root,name,max=8*1024*1024){
  check(label(name) && relative(root,resolve(root,name))===name && !name.startsWith(".."+sep) &&
    !/(^|[/\\])(?:\.git|\.env[^/]*|\.ssh|\.aws|\.gnupg)([/\\]|$)|\.(pem|key|p12)$/i.test(name),"Use approved local non-secret files");
  const path=resolve(root,name),st=await lstat(path);
  check(st.isFile() && st.size<=max && await realpath(path)===path,"Unsafe or oversized local input");
  return readFile(path,"utf8");
}
// Hard-link publication is atomic and cannot replace a concurrent winner.
// A crash can leave an unreferenced private temp, never a partial checkpoint.
async function publish(dir,name,text){
  const tmp=resolve(dir,"."+randomUUID()),file=await open(tmp,"wx",0o600);
  try{
    try{await file.writeFile(text);await file.sync();}finally{await file.close();}
    await link(tmp,resolve(dir,name));
    const folder=await open(dir,"r");
    try{await folder.sync();}finally{await folder.close();}
  }finally{await unlink(tmp);}
}
function cues(text){
  const lines=text.split(/\r?\n/),result={lines:lines.length};
  // Line numbers only. Never copy implementation, runbook or environment values.
  for(const [key,re] of Object.entries({
    handoff:/\b(import|export|read|write|consume|produce|emit|return|schema|contract|receive)\w*|контракт|переда|получа/i,
    condition:/\b(if|else|when|default|legacy|except|unless|missing|case|fallback)\b|\?\?|исключ|если|отсутств/i,
    resource:/\b(role|service|permission|access|viewer|owner|environment|endpoint)\b|доступ|хранилищ|владел/i
  })){
    const hits=lines.flatMap((s,i)=>re.test(s)?[i+1]:[]);
    if(hits.length)result[key]=hits.length>24?"inspect original":hits;
  }
  return result;
}
const kinds=["forward","reverse","condition","neighbour","access","noAccess"];
function inspect(graph,facts,checks){
  check(Array.isArray(checks) && checks.length===facts.length,"Map every independent fact in order");
  const cases=facts.map(({kind,request},i)=>{
    const {required=[],transfers=[],access=[],exclude=[]}=checks[i];
    check([required,transfers,access,exclude].every(Array.isArray) &&
      (kind!=="forward" || transfers.length) && (kind!=="reverse" || required.length>=3) &&
      (kind!=="condition" || required.some(id=>/^MEM-/.test(id))) &&
      (kind!=="neighbour" || (required.length && exclude.length)) &&
      (kind!=="access" || access.length) && (kind!=="noAccess" || !access.length) &&
      exclude.every(id=>/^(MEM|ENT)-[\w-]+$/.test(id)),"Incomplete mapping at fact "+i);
    return {request,required,transfers,access};
  });
  const report=auditMemory(graph,{checks:cases});
  check(report.checks,"Invalid mapping. Use public ENT-/MEM- identifiers and transfer triples");
  const findings=[],recheck=new Set();
  for(const row of report.checks){
    const i=row.index, c=cases[i],fact=facts[i];
    const route=deriveMemoryRoute(graph,c.request,{impact:true});
    const excluded=(checks[i].exclude||[]).filter(id=>route.impact?.required.includes(id));
    const absentCondition=fact.kind==="condition" && !route.items?.some(n=>c.required.includes(n.id) &&
      n.type!=="POINTER" && [n.apply,n.scope].some(s=>s?.toLowerCase().includes(fact.expect.toLowerCase())));
    for(const a of row.accessReview) if(a.state==="RECHECK_ACCESS")recheck.add(a.anchor);
    const protectedOnly=report.pointerOnly?.includes(i);
    if(row.missing.length || row.missed.length || row.broken.length || row.offRoute.length ||
       excluded.length || absentCondition || row.accessReview.some(a=>a.state!=="RECHECK_ACCESS") ||
       (row.recall!=="RECALL_CANDIDATE" && !protectedOnly)) findings.push({...row,excluded,absentCondition});
  }
  return {findings,verifyAccess:[...recheck]};
}
// Only draft a missing half of an observed handoff with known endpoints.
// Keep the original and the original findings. Never synthesize business rules.
function draftTransfers(text,facts,findings,validate){
  const before=tableRows(section(text,"## Entity Routes",["## Current Memory Nodes"]),/^From$/i);
  const known=new Set(tableRows(section(text,"## Anchor Index",["## Entity Routes"]),/^ID$/i).map(r=>r[0]));
  const links=new Set(before.map(row=>row.slice(0,3).join("|")));
  const rows=[];
  for(const finding of findings)for(const [producer,data,consumer] of finding.broken){
    const fact=facts[finding.index];
    if(fact.kind!=="forward" || ![producer,data,consumer].every(id=>known.has(id)) ||
        fact.source.includes("|") || producer===consumer)continue;
    const pair=[[producer,"produces",data],[consumer,"consumes",data]];
    const missing=pair.filter(row=>!links.has(row.join("|")));
    if(missing.length!==1)continue;
    links.add(missing[0].join("|"));
    rows.push("| "+missing[0].join(" | ")+" | proposed transfer, verify applicability | "+fact.source+"#L"+fact.line+" |");
  }
  if(!rows.length)return text;
  const draft=text.replace(/^Declared routes:[ \t]*\d+/m,"Declared routes: "+(before.length+rows.length))
    .replace(/^## Current Memory Nodes/m,heading=>rows.join("\n")+"\n"+heading);
  return validate(draft).length?text:draft;
}
export async function adoptionStep(root,plan,input,validate){
  check(/^[a-f0-9]{64}$/.test(plan.id),"Unknown plan identity");
  const parent=resolve(root,".vydykhai"),dir=resolve(parent,"adoption-"+plan.id);
  const draft=relative(root,resolve(dir,"candidate.md"));
  const events=[];
  let cursor=hash([root,plan.id,plan.sourceRevision]);
  if(await directory(parent) && await directory(dir)){
    for(const stage of stages){
      const file=stage+".json";
      const text=await local(dir,file).catch(missing);
      if(text===undefined)break;
      const event=JSON.parse(text);
      check(event.previous===cursor && event.digest===hash(event.data),"Reconcile damaged or stale adoption checkpoint");
      events.push(event.data);cursor=hash(text);
    }
  }
  const save=async data=>{
    const text=JSON.stringify({previous:cursor,digest:hash(data),data});
    await publish(dir,stages[events.length]+".json",text);
    events.push(data);cursor=hash(text);
  };
  if(!events.length && !input)return answer("READ_PROJECT_STATE");
  if(events.length && input)check(input.cursor===cursor,"Stale cursor. Resume adoption-step before submitting");
  const initial=events[0]||input;
  const {state,work,graph,sources,readiness}=initial;
  check(label(work) && label(state) && label(graph) && Array.isArray(sources) && sources.length &&
    sources.length<=32 && new Set(sources).size===sources.length && sources.every(x=>label(x) &&
    ![graph,state,readiness].includes(x)),"Specify State, work, graph and 1-32 distinct approved primary sources");
  const snapshot=await local(root,state);
  const rows=tableRows(section(snapshot,"## Execution Leases",["## Pending Return Inbox"]),/^Work$/i)
    .filter(([id])=>id===work || id.startsWith(work+" "));
  const [,status,owner]=rows[0]||[];
  const identity={work,owner,plan:plan.id};
  if(rows.length!==1 || !label(owner) || !["STARTED","WORKING"].includes(status) ||
     snapshot.match(/^Human attention:.*$/gm)?.length!==1 || !/^Human attention:[ \t]*NONE[ \t]*\r?$/m.test(snapshot))
    return answer("RECONCILE_OWNER",{...identity,lease:status||"UNKNOWN"});
  const records=snapshot.match(/^Capability adoption:.*$/gm)||[];
  if(records.length>1)return answer("RECONCILE_OWNER",identity);
  const record=records[0]?.slice("Capability adoption:".length).trim();
  const adopted=record?JSON.parse(record):null;
  const ready=readiness?JSON.parse(await local(root,readiness)):adopted?.readiness;
  if((adopted?.work && adopted.work!==work) || [ready,adopted?.readiness].some(r=>
    (r?.owner && (![work,owner].includes(r.owner.id) || !["STARTED","WORKING"].includes(r.owner.status) ||
       r.owner.scope!==r.scope)) || r?.repairAttemptedFor || (r?.boundaryChange && !r.boundaryApproved)))
    return answer("RECONCILE_OWNER",identity);
  const refs=[];
  for(const source of sources){
    const text=await local(root,source);
    refs.push({source,sha256:hash(text),...cues(text)});
  }
  const binding=hash([snapshot,ready,refs]);
  if(!events.length){
    await directory(parent,true);await directory(dir,true);
    if(!await lstat(resolve(dir,".gitignore")).catch(missing))await publish(dir,".gitignore","*\n");
    check(await local(dir,".gitignore")==="*\n","Keep preparation private");
    check(!await lstat(resolve(root,draft)).catch(missing),"Reconcile an existing draft");
    await save({state,work,owner,graph,sources,binding,...(readiness?{readiness}:{})});input=null;
  }
  if(binding!==events[0].binding)return answer("RECONCILE_OWNER",{...identity,reason:"STATE_OR_SOURCE_CHANGED"});
  const view=(action,data)=>answer(action,{...identity,cursor,...data});
  if(events.length===1){
    if(!input)return view("COLLECT_FACTS",{refs});
    const facts=input.facts;
    check(Array.isArray(facts) && facts.length<=32 && facts.every(f=>f && kinds.includes(f.kind) &&
      label(f.expect) && label(f.request) && !/\b(?:ENT|MEM)-/i.test(f.request+" "+f.expect) &&
      Number.isInteger(f.line) && f.line>0 && f.line<=refs.find(r=>r.source===f.source)?.lines) &&
      sources.every(s=>facts.some(f=>f.source===s)) && kinds.slice(0,4).every(k=>facts.some(f=>f.kind===k)) &&
      facts.some(f=>["access","noAccess"].includes(f.kind)),"Cite each original, both directions, condition, control and access disposition");
    await save(facts.map(({source,line,kind,request,expect})=>({source,line,kind,request,expect})));input=null;
  }
  // The graph is first opened after the independent observations are durable.
  const baseline=await local(root,graph);
  check(!validate(baseline).length,"Need a valid local v4 shadow baseline. Reconcile protected or multipart memory with its owner");
  const facts=events[1],graphSha256=hash(baseline);
  if(events.length===2){
    if(!input)return view("MAP_FACTS",{facts,graph,graphSha256});
    check(input.graphSha256===graphSha256,"Graph changed. Resume mapping");
    const checks=input.checks?.map(({required,transfers,access,exclude})=>({required,transfers,access,exclude}));
    const audit=inspect(baseline,facts,checks);
    await save({graphSha256,checks,...audit});input=null;
  }
  const mapping=events[2];
  if(graphSha256!==mapping.graphSha256)return view("RECONCILE_OWNER",{reason:"GRAPH_CHANGED"});
  if(!mapping.findings.length)return view("INDEPENDENT_REVIEW",{graph,graphSha256,verifyAccess:mapping.verifyAccess});
  if(events.length===3){
    if(!await lstat(resolve(root,draft)).catch(missing))await publish(dir,"candidate.md",draftTransfers(baseline,facts,mapping.findings,validate));
    const candidate=await local(root,draft);
    if(!input){
      const changed=candidate!==baseline;
      const preview=!changed?{}:validate(candidate).length?{invalidDraft:true}:inspect(candidate,facts,mapping.checks);
      return view("REPAIR_SHADOW",{draft,facts,...mapping,...preview,changed,originalGaps:mapping.findings.map(f=>f.index)});
    }
    check(input.review===true && candidate!==baseline,"Submit a changed shadow only");
    check(!validate(candidate).length,"Invalid draft structure. Validate the candidate before review");
    await save({sha256:hash(candidate),...inspect(candidate,facts,mapping.checks)});
  }
  const review=events[3];
  if(hash(await local(root,draft))!==review.sha256)return view("RECONCILE_OWNER",{reason:"DRAFT_CHANGED"});
  return view(review.findings.length?"WAIT_CHECKPOINT":"INDEPENDENT_REVIEW",{draft,...review});
}
