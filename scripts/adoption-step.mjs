// Local, non-authoritative preparation for an existing lease. No dispatch,
// shared writes, source execution, or service calls. Each event is immutable.
import {createHash,randomUUID} from "node:crypto";
import {lstat,realpath,mkdir,readFile,link,unlink,open,readdir} from "node:fs/promises";
import {resolve,relative,sep} from "node:path";
import {section,tableRows} from "./artifact-markdown.mjs";
import {adoptionDigest,roleReference} from "./adoption-plan.mjs";
import {focusWork} from "./work-focus.mjs";
import {memoryHealth,reviewPage} from "./memory-review.mjs";
import {auditMemory,deriveMemoryRoute} from "./memory-route.mjs";

const hash=x=>createHash("sha256").update(typeof x==="string"?x:JSON.stringify(x)).digest("hex");
const check=(ok,message)=>{if(!ok)throw Error(message);};
const label=x=>typeof x==="string" && x.trim().length>0 && x.length<=320 && !/[\r\n]/.test(x);
const stages=["sources","facts","mapping","review"];
const command="node scripts/vydykhai.mjs adoption-step";
const instructions={
  SELECT_SOURCES:"Current authorised owner: reconcile the lease, pauses and Return. Now run adoption-step --begin STATE WORK GRAPH SOURCE... with approved primary files (contract, receiver, decisions, examples, operations). Do not open the graph. If blocked name the missing permission or input.",
  COLLECT_FACTS:"Read the approved originals, including unmarked lines. Before opening the graph send {cursor,facts:[{source,line,kind,request,expect}]}. Use forward, reverse, condition, neighbour and access (or noAccess). For condition add given, expected, control, absent from a distinguishing example. Cite every file. No IDs or secrets.",
  MAP_FACTS:"Open the graph now. Send {cursor,graphSha256,checks:[{required?,transfers?,access?,exclude?}]} in fact order. Map transfers as [producer,data,consumer]. Repeat applicable access anchors per request. Reverse needs the three handoff IDs in required. Condition needs a rule containing expect. Neighbour must exclude the changed boundary. Use anticipated IDs for absent facts.",
  CHECK_EXAMPLES:"No route changes needed. Submit {cursor,review:true,results:[{observed,preserved,evidence}]} after checking the approved example and control.",
  REPAIR_SHADOW:"Check proposed transfer rows against the sources. Edit only the private draft. Restore missing edges, aliases, data rules with their exceptions, and safe owner pointers. Check consumer and control against sources. Send {cursor,review:true,results:[{observed,preserved,evidence}]} in condition order after running approved examples. No cutover.",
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
    // The true endpoint is the worker view, including the read-only view
    // during an access hold. No guessed scope, no evaluation of project code.
    const absentCondition=[];
    if(["forward","reverse","condition"].includes(fact.kind)){
      const packet=focusWork({request:c.request,targets:["probe"]},{probe:""},graph);
      const rules=packet.focus?.decisions ?? packet.readOnly?.rules ?? [];
      for(const [j,test] of facts.entries()){
        if(test.kind!=="condition" || (fact.kind==="condition" && i!==j))continue;
        if(!rules.some(n=>cases[j].required.includes(n.id) &&
          [n.apply,n.scope].some(s=>s?.toLowerCase().includes(test.expect.toLowerCase())) &&
          n.source?.includes(test.source) && label(n.verify)))absentCondition.push(j);
      }
    }
    for(const a of row.accessReview) if(a.state==="RECHECK_ACCESS")recheck.add(a.anchor);
    const protectedOnly=report.pointerOnly?.includes(i);
    if(row.missing.length || row.missed.length || row.broken.length || row.offRoute.length ||
       excluded.length || absentCondition.length || row.accessReview.some(a=>a.state!=="RECHECK_ACCESS") ||
       (row.recall!=="RECALL_CANDIDATE" && !protectedOnly)) findings.push({...row,excluded,absentCondition:absentCondition.length>0,missingRulesFor:absentCondition});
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
// A changed bundle gets a different directory. Never hide an earlier attempt
// behind a new SELECT_SOURCES. Read only the identity of the current start.
export async function preparationStatus(root,plan) {
  const parent=resolve(root,".vydykhai"), name="adoption-"+plan.id;
  if (!await directory(parent)) return "SELECT_SOURCES";
  for (const other of await readdir(parent)) {
    if (other!==name && /^adoption-[a-f0-9]{64}$/.test(other))
      return "RECONCILE_OWNER";
  }
  const dir=resolve(parent,name);
  if (!await directory(dir)) return "SELECT_SOURCES";
  const first=await local(dir,"sources.json").catch(missing);
  if (first===undefined)
    return (await readdir(dir)).some(f=>f.endsWith(".json") || f==="candidate.md") ?
      "RECONCILE_OWNER" : "SELECT_SOURCES";
  return JSON.parse(first).previous===hash([root,plan.id,plan.sourceRevision]) ?
    "RESUME_PREPARATION" : "RECONCILE_OWNER";
}

export async function adoptionStep(root,plan,input,validate){
  check(/^[a-f0-9]{64}$/.test(plan.id),"Unknown plan identity");
  const parent=resolve(root,".vydykhai"),dir=resolve(parent,"adoption-"+plan.id);
  if (await preparationStatus(root,plan)==="RECONCILE_OWNER")
    return answer("RECONCILE_OWNER",{reason:"REVIEW_PRIOR_CHECKPOINT"});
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
  if(!events.length && !input)return answer("SELECT_SOURCES");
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
    check(!text.includes("<!-- vydykhai:project-memory-graph"),"Graph cannot serve as an independent source");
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
  const view=(action,data)=>answer(action,{...identity,cursor,independentReading:"HOST_CHECK_REQUIRED",...data});
  if(events.length===1){
    if(!input)return view("COLLECT_FACTS",{refs});
    const facts=input.facts;
    check(Array.isArray(facts) && facts.length<=32 && facts.every(f=>f && kinds.includes(f.kind) &&
      label(f.expect) && label(f.request) && !/\b(?:ENT|MEM)-/i.test(f.request+" "+f.expect) &&
      Number.isInteger(f.line) && f.line>0 && f.line<=refs.find(r=>r.source===f.source)?.lines) &&
      sources.every(s=>facts.some(f=>f.source===s)) && kinds.slice(0,4).every(k=>facts.some(f=>f.kind===k)) &&
      facts.some(f=>["access","noAccess"].includes(f.kind)),"Cite each original, both directions, condition, control and access disposition");
    await save(facts.map(({source,line,kind,request,expect,given,expected,control,absent})=>{
      const fact={source,line,kind,request,expect};
      if(kind!=="condition")return fact;
      check([given,expected,control,absent].every(label) && given!==control && expected!==absent,
        "Bind the retained condition to its example and a distinguishing control");
      return {...fact,given,expected,control,absent};
    }));input=null;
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
  const repair=mapping.findings.length>0, file=repair?draft:graph;
  if(events.length===3){
    if(repair && !await lstat(resolve(root,draft)).catch(missing))await publish(dir,"candidate.md",draftTransfers(baseline,facts,mapping.findings,validate));
    const candidate=repair?await local(root,draft):baseline;
    if(!repair && !input)return view("CHECK_EXAMPLES",{graphSha256,facts});
    if(!input){
      const changed=candidate!==baseline;
      const preview=!changed?{}:validate(candidate).length?{invalidDraft:true}:inspect(candidate,facts,mapping.checks);
      return view("REPAIR_SHADOW",{draft,facts,...mapping,...preview,changed,originalGaps:mapping.findings.map(f=>f.index)});
    }
    check(input.review===true && (!repair || candidate!==baseline),"Submit a changed shadow only");
    check(!validate(candidate).length,"Invalid draft structure. Validate the candidate before review");
    const conditions=facts.filter(f=>f.kind==="condition");
    const rows=input.results;
    check(Array.isArray(rows) && rows.length===conditions.length &&
      rows.every(r=>[r?.observed,r?.preserved,r?.evidence].every(label)),"Need both outcomes and evidence for each condition");
    const failed=conditions.flatMap((f,i)=>rows[i].observed===f.expected && rows[i].preserved===f.absent?[]:[i]);
    await save({sha256:hash(candidate),...inspect(candidate,facts,mapping.checks),failed,
      exampleEvidence:rows.map(r=>r.evidence)});
  }
  const review=events[3];
  if(hash(await local(root,file))!==review.sha256)return view("RECONCILE_OWNER",{reason:"DRAFT_CHANGED"});
  return view(review.findings.length || review.failed.length?"WAIT_CHECKPOINT":"INDEPENDENT_REVIEW",{...(repair?{draft}:{graph}),...review});
}

// Final decision for the existing Project State transition. A documentary receipt
// and capability readiness are prerequisites, neither alone proves adoption.
export function assessTransition(plan, input, receipt, {graph, audit, integrity, stateSha256} = {}) {
  const r = plan.capabilityReadiness, t = input?.transition, lease = input?.owner;
  const policy = plan.requirements.find(q => q.id === "team-memory")?.reviewRevision;
  const base = {status:"PENDING", executionAuthorized:false, independentWork:"CONTINUE_WITHIN_EXISTING_AUTHORITY",
    assurance:"LOCAL_AUDIT_AND_DECLARED_EVIDENCE", scope:input?.scope ?? null};
  const next = (action, data={}) => ({...base,action,...data});
  const ref = x => roleReference(x) && !/[\r\n]/.test(x) && !/^(?:pass|verified|none|true|false|ok|done|unknown|<.*>)$/i.test(x);
  if (policy!=="routes-and-operations-v3") return next("REVIEW_LEGACY_KIT");
  if (integrity === false) return next("RESTORE_INSTALLATION");
  if (!input || !r) return next("READ_PROJECT_STATE");
  // A return is reviewed by the parent. Never treat a pause, stale lease or
  // an already delivered result as permission to start another worker.
  if (lease) {
    if (lease.scope !== input.scope || !ref(lease.id)) return next("RECONCILE_OWNER");
    if (lease.status === "WAITING") return next(ref(lease.checkpoint) ? "WAIT_OWNER" : "RECONCILE_OWNER");
    if (lease.status === "RETURNED") return next("REVIEW_MAINTENANCE_RETURN");
    if (!["PREPARED","STARTED","WORKING"].includes(lease.status)) return next("RECONCILE_OWNER");
  }
  if (input.boundaryChange && !input.boundaryApproved) return next("PROPOSE_MIGRATION");
  const repair = (reason, data={}) => {
    const action = input.repairAttemptedFor === r.defectKey ? "WAIT_CHECKPOINT" :
      !lease ? "ASSIGN_MAINTENANCE" : lease.status === "PREPARED" ? "START_OWNER" : "REUSE_OWNER";
    return next(action,{reason,defectKey:r.defectKey,...data});
  };
  if (r.inaccessible.length || r.architecture.limits.length) return next("LIMITED_ACCESS");
  if (!input.architecture || r.architecture.gaps.length) return repair("REVIEW_READINESS");
  const areas = input.architecture.inventory.areas;
  if (!Array.isArray(t?.probes) || !t.probes.length) return next("INVENTORY_ROUTES");
  // Compare to independent source coverage, including resources no longer in
  // the graph. The order and shape of claims may never silently shrink scope.
  const checks = [], covered = new Set(), inventory = new Set(areas);
  for (const p of t.probes) {
    if (!p || !inventory.has(p.area) || !ref(p.source) || !ref(p.request) ||
        !Array.isArray(p.required) || !Array.isArray(p.access) || !Array.isArray(p.transfers) ||
        (!p.access.length && !ref(p.noAccess)) || (!p.transfers.length && !ref(p.noTransfer)) ||
        !(p.required.length || p.access.length || p.transfers.length)) return next("INVENTORY_ROUTES");
    covered.add(p.area);
    const {request,required,access,transfers} = p;
    checks.push({request,required,access,transfers});
  }
  if (covered.size!==inventory.size) return next("INVENTORY_ROUTES");
  if (!graph) return next("READ_CURRENT_GRAPH");
  const graphSha256 = createHash("sha256").update(graph).digest("hex");
  const reviewKey = adoptionDigest({policy,readiness:r.relevantKey,graphSha256,probes:t.probes});
  const proof = t.review;
  const refs = (x,keys) => keys.every(k=>ref(x?.[k]));
  const reviewed = proof?.key===reviewKey && refs(proof,["author","reader","forward","reverse","neighbour"]) &&
    proof.author!==proof.reader && new Set([proof.forward,proof.reverse,proof.neighbour]).size===3 &&
    proof.reader===input.accepted?.acceptedBy;
  // Only the maintainer's explicit assessment can bind the verified source
  // set. Reuse an independently accepted review on unchanged patch inputs.
  const findings = [], access = new Set();
  for (let i=0;i<checks.length;i+=32) {
    const report = audit(graph,{checks:checks.slice(i,i+32)});
    if (!report.checks) return next("CHECK_GRAPH_AND_PROBES");
    for (const row of report.checks) {
      const index=i+row.index;
      const resources=row.accessReview;
      for (const a of resources) access.add(a.anchor);
      if (row.missing.length || row.missed.length || row.broken.length || row.offRoute.length ||
          resources.some(a=>a.state!=="RECHECK_ACCESS") || row.recall!=="RECALL_CANDIDATE" &&
          !(row.recall==="NEEDS_DISCOVERY" && resources.length && report.pointerOnly?.includes(row.index))) {
        findings.push({...row,index});
      }
    }
  }
  if (findings.length) return repair("REPAIR_ROUTES",{findings});
  if (r.gaps.length) return repair("REVIEW_READINESS");
  const keys={reviewKey,graphSha256};
  if (access.size && (!Array.isArray(t.access) || t.access.length!==access.size ||
      [...access].some(anchor=>!t.access.some(x=>x?.anchor===anchor && x.key===reviewKey &&
        refs(x,["owner","evidence"]) && x.status==="RECHECKED"))))
    return next("VERIFY_ACCESS",{...keys,anchors:[...access]});
  if (lease) return next(lease.status==="PREPARED" ? "START_OWNER" : "REUSE_OWNER",keys);
  if (r.status!=="ACCEPTED" || r.dependentDispatch!=="READY") return next(r.action==="REUSE_ACCEPTED" ?
    "REVIEW_LIMITS" : r.action,keys);
  const health=memoryHealth(graph);
  if (health.status!=="PROBES_MATCH") return repair("REVIEW_MEMORY_BRANCH",{...keys,findings:health.findings});
  if (!reviewed) return next("INDEPENDENT_REVIEW",keys);
  if (proof.inventory?.rows!==reviewPage(graph).total || !ref(proof.inventory.evidence) ||
      !/^[a-f0-9]{64}$/.test(proof.inventory.key??""))
    return next("REVIEW_MEMORY_INVENTORY",keys);
  keys.inventoryReviewed=true;
  const use = t.use;
  if (use?.key!==reviewKey || use.kind!=="REAL" || !refs(use,["work","application","verification","continuation"]) ||
      new Set([use.application,use.verification,use.continuation]).size!==3 || !Number.isSafeInteger(use.elapsedMs) || use.elapsedMs<=0 ||
      !(Number.isSafeInteger(use.tokens) && use.tokens>=0 || use.tokens===null && ref(use.unmetered)))
    return next("OBSERVE_NEXT_USE",keys);
  if (use.result!=="PASS") return repair("REVIEW_OBSERVED_FAILURE",keys);
  if (!stateSha256) return next("READ_ACCEPTED_STATE",keys);
  if (!receipt || receipt.stateSha256!==stateSha256 || plan.updateAcceptance?.status!=="DOCUMENTED_COMPLETE" || integrity!==true ||
      receipt?.planId!==plan.id || receipt?.reviewKey!==reviewKey ||
      !["installation","manager","memory","continuation","independence","productive-resumption"].every(id=>
        plan.updateAcceptance.checks.some(c=>c.id===id && c.status==="CONFIRMED" && ref(c.evidence) && ref(c.owner))))
    return next("RECONCILE_RECEIPT",keys);
  // Strings, hashes and even an internally consistent REAL receipt are claims.
  // Never let a workspace choose its own verifier or certify an effect.
  return next("VERIFY_HOST_APPLICATION",{...keys,status:"DECLARED_COMPLETE",claims:adoptionDigest({proof,use}),binding:adoptionDigest({
    plan:plan.id,source:plan.sourceRevision,stateSha256,...keys,scope:input.scope,receipt,proof,use
  })});
}

// Only a trusted host calls this API, from its own pinned runtime. The host
// re-derives the decision from current inputs and resolves each event by id in
// its authenticated journal. There is intentionally no CLI flag for this.
export async function verifyAdoptionUse(decision, transition, readEvent) {
  const wait = {...decision,status:"PENDING",action:"VERIFY_HOST_APPLICATION",executionAuthorized:false};
  if (decision?.status!=="DECLARED_COMPLETE" || !/^[a-f0-9]{64}$/.test(decision.binding) ||
      typeof readEvent!=="function") return wait;
  const {review:r,use:u}=transition||{};
  if(!r?.inventory?.evidence || !u || r.author===r.reader || adoptionDigest({proof:r,use:u})!==decision.claims)return wait;
  const observed=new Set();
  const refs=[r.forward,r.reverse,r.neighbour,u.application,u.verification,u.continuation,r.inventory.evidence];
  if(new Set(refs).size!==refs.length)return wait;
  let attempt;
  for (const [i,kind] of ["forward","reverse","neighbour","application","verification","continuation","inventory"].entries()) {
    let event;
    try{event=await readEvent(refs[i],decision.binding);}catch{return wait;}
    if(!event || (kind==="inventory" && (event.rows!==r.inventory.rows || event.inventoryKey!==r.inventory.key)) || event.id!==refs[i] || event.kind!==kind || event.binding!==decision.binding ||
       event.work!==u.work || !roleReference(event.attempt) || (attempt && attempt!==event.attempt) ||
       event.actor!==(i===3?r.author:i===5?event.owner:r.reader) || !roleReference(event.actor) ||
       event.source!=="LIVE" || !roleReference(event.readback) || observed.has(event.readback) ||
       !(i===5?["CONTINUE","WAIT","DONE"].includes(event.result):event.result==="PASS")) return wait;
    observed.add(event.readback);attempt=event.attempt;
  }
  return {...decision,status:"ACCEPTED",action:"REUSE_ACCEPTED",executionAuthorized:false,
    assurance:"HOST_VERIFIED_APPLICATION"};
}
