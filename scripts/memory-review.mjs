// Owner diagnostics over one validated v4 snapshot. No file traversal,
// dispatch, value inference, automatic cutover or alternative memory store.
import {section,tableRows} from "./artifact-markdown.mjs";
import {parseSnapshot,deriveMemoryRoute,auditMemory,onlyAccessGaps} from "./memory-route.mjs";
import {sha256,canonicalJson} from "./memory-brief.mjs";

const limits={admission:"NOT_GRANTED",semanticTruth:"NOT_VERIFIED",executionAuthorized:false};
const slots=["CURRENT","NEXT","CROSS_DOMAIN","PRIOR_MISS"];
const table=(graph,title,next,heading)=>tableRows(section(graph,"## "+title,next?["## "+next]:[]),heading);
const ledger=g=>table(g,"Source Coverage Ledger","Pending Memory Events",/^Source \/ participant$/i);
const probes=g=>table(g,"Live Retrieval Probes","Legacy Source Map",/^Slot$/i);
const triggers=s=>s.split(";").map(t=>t.trim()).filter(Boolean);
const norm=s=>s.normalize("NFKC").toLowerCase().replace(/\s+/gu," ").trim();

// Backwards compatible with prose slots. Only an explicit, independently
// authored expectation can be replayed. A saved PASS is never an observation.
function expectation(row) {
  if (!row || row.length!==6 || !row[1].trim() || !row[2].startsWith("check ")) return;
  const required=[],transfers=[],exclude=[];
  for (const token of row[2].slice(6).trim().split(/\s+/)) {
    if (/^ENT-[\w-]+>ENT-[\w-]+>ENT-[\w-]+$/.test(token)) transfers.push(token.split(">"));
    else if (/^!?(ENT|MEM)-[\w-]+$/.test(token)) {
      if (token.startsWith("!")) exclude.push(token.slice(1));
      else required.push(token);
    } else return;
  }
  if (!required.some(x=>x.startsWith("MEM-")) || (row[0]==="CROSS_DOMAIN" && !transfers.length)) return;
  return {request:row[1],required,transfers,exclude};
}

export function memoryHealth(graph) {
  const rows=probes(graph);
  const checks=[], findings=[];
  for (const slot of slots) {
    const matches=rows.filter(r=>r[0]===slot);
    const check=matches.length===1 && expectation(matches[0]);
    if (!check) {findings.push({slot,reason:"BIND_EXPECTATION"});continue;}
    checks.push({slot,...check});
  }
  if (checks.length) {
    const report=auditMemory(graph,{checks:checks.map(({slot,exclude,...c})=>c)});
    for (const [index,{slot,request,exclude,required}] of checks.entries()) {
      const r=report.checks?.[index];
      const route=exclude.length || r?.recall==="NEEDS_DISCOVERY" ? deriveMemoryRoute(graph,request,{impact:true}) : null;
      // A named access gate must remain a gate. This never resolves access.
      const reached=r?.recall==="RECALL_CANDIDATE" ||
        (route && onlyAccessGaps(route,required.filter(id=>route.items?.some(n=>n.id===id && n.type==="POINTER"))));
      if (!r || !reached || r.missing.length || r.missed.length || r.broken.length || r.offRoute.length ||
          exclude.some(id=>route.impact?.required.includes(id))) {
        findings.push({slot,reason:!r?"INVALID_PROBE":!reached?r.recall:
          r.broken.length?"BROKEN_TRANSFER":r.missing.length?"MISSING_RECORD":
          r.missed.length || r.offRoute.length?"MISSED_RECORD":"UNEXPECTED_NEIGHBOUR"});
      }
    }
  }
  return {...limits,graphSha256:sha256(graph),checked:checks.length,findings,
    status:findings.some(x=>x.reason!=="BIND_EXPECTATION")?"REVIEW_BRANCH":
      findings.length?"BASELINE_REQUIRED":"PROBES_MATCH"};
}

// Unhinted cold lookup. Use only the selected route, never descend through
// unrelated siblings of a parent. A large branch stays with the owner.
export function around(route) {
  const {graphSha256,status,reason,code,roots=[],routes=[],items=[],gaps=[]}=route;
  const header={...limits,graphSha256,status,reason,code,navigationOnly:true,
    counts:{roots:roots.length,links:routes.length,rules:items.length,gaps:gaps.length}};
  if (reason==="RECALL_PACKET_TOO_LARGE") return {...header,overflow:true,next:"REVIEW_FULL_ROUTE",stats:route.stats};
  const view={...header,roots,why:[],from:[],to:[],how:[],rules:items.map(n=>n.id)};
  for (const {from,relation,to} of routes) {
    const key=["serves","part-of"].includes(relation)?"why":relation==="produces"?"from":
      relation==="consumes"?"to":"how";
    view[key].push([from,relation,to]);
  }
  if (Buffer.byteLength(JSON.stringify(view))<2048) return view;
  return {...header,status:status==="BLOCKED"?status:"NEEDS_DISCOVERY",overflow:true,next:"REVIEW_FULL_ROUTE"};
}

// Pin a reviewed decision and its owning boundary, never a receiver verdict.
// The independent owner supplies the exact public paths and publishes the
// reviewed comparison. Nothing in graph text can select a file to read.
const digest=x=>sha256(canonicalJson(x));
function meaning(snapshot,node) {
  return digest([node.id,[...node.fields],node.about.map(id=>snapshot.anchors.find(a=>a[0]===id))]);
}
const publicFiles=xs=>Array.isArray(xs) && xs.length>0 && xs.length<=32 &&
  new Set(xs).size===xs.length && xs.every(x=>typeof x==="string" && x.length<=512 &&
    x.split("/").every(p=>p && !p.startsWith(".") && !/[\\:\x00-\x1f]/.test(p)));
export async function reviewInventory(before,after,input,read,uncovered=[]) {
  const report=compareInventory(before,after,input,uncovered);
  if (report.status!=="READY_FOR_REVIEW" || input.basis===undefined) return report;
  const snapshot=parseSnapshot(after), pins=[];
  const fail=()=>({...limits,status:"BLOCKED",code:"CHECK_PUBLIC_BASIS"});
  try {
    if (!Array.isArray(input.basis) || !input.basis.length || input.basis.length>128) return fail();
    for (const [index,paths] of input.basis) {
      if (!Number.isInteger(index) || !publicFiles(paths)) return fail();
      const [request,owner,apply,verify]=input.expectations[index];
      const hit=snapshot.impact(request).items.find(n=>n.about.includes(owner) && n.apply===apply && n.verify===verify);
      const n=snapshot.nodes.find(n=>n.id===hit.id);
      if (!["REQUIREMENT","DECISION","INVARIANT"].includes(n.type) || n.status!=="ACTIVE" ||
          n.relations.some(r=>r.kind!=="about") ||
          // A reviewed requirement can describe a gated action. Its gate stays in
          // the digest and the live packet. A commitment itself is never pinned.
          (n.fields.get("Owner gate")!=="none" && (n.type!=="REQUIREMENT" ||
            n.fields.get("Return / close when")==="NOT_REQUIRED")) ||
          pins.some(p=>p.id===n.id)) return fail();
      const files=await read(paths);
      pins.push({id:n.id,about:n.about,meaning:meaning(snapshot,n),sources:paths.map(p=>[p,sha256(files[p])])});
    }
  } catch {return fail();}
  return {...report,pins,inventoryKey:digest([report.inventoryKey,pins])};
}

// An owner-provided review is a scoped input, never a permission or proof of
// adoption. Ignore unrelated files. Re-read only the selected public inputs.
export async function recheck(route,graph,accepted,read) {
  if (!accepted || !graph || !route.items || route.status==="BLOCKED") return {};
  const changed=[],sources=new Set(),reuse=[],cache=new Map();
  try {
    const {status,inventoryKey,pins,previousSha256,graphSha256,rangesSha256,expectationsSha256,rows}=JSON.parse(accepted);
    const original=sha256(JSON.stringify({previousSha256,graphSha256,rangesSha256,expectationsSha256,rows}));
    if (status!=="READY_FOR_REVIEW" || !Array.isArray(pins) || !pins.length || pins.length>128 ||
        inventoryKey!==digest([original,pins])) throw Error();
    const snapshot=parseSnapshot(graph);
    for (const pin of pins) {
      const n=snapshot.nodes.find(n=>n.id===pin.id);
      if (!route.items.some(x=>x.id===pin.id)) {
        if (pin.about.some(id=>route.anchors?.some(a=>a.id===id)) &&
            (!n || meaning(snapshot,n)!==pin.meaning)) changed.push(pin.id);
        continue;
      }
      if (!n || meaning(snapshot,n)!==pin.meaning) {changed.push(pin.id);continue;}
      if (!publicFiles(pin.sources.map(([p])=>p))) throw Error();
      for (const [p] of pin.sources) if (!cache.has(p)) {
        try {cache.set(p,sha256((await read([p]))[p]));} catch {cache.set(p,null);}
      }
      const drift=pin.sources.filter(([p,h])=>!cache.get(p) || cache.get(p)!==h);
      if (!drift.length) reuse.push(pin.id);
      else {
        changed.push(pin.id);
        for (const [path] of drift) sources.add(path);
      }
    }
  } catch {return {invalidReview:true};}
  return {...(reuse.length?{reuseFacts:reuse}:{}),...(changed.length?{changed}:{}),
    ...(sources.size?{changedSources:[...sources]}:{})};
}

// Short owner view. Do not send a worker a subset of a large or unresolved branch.
export function knowledge(route,checked={},maxBytes=4096) {
  const view=around(route);
  if (view.status==="BLOCKED" || view.overflow) return {...view,next:view.next??"CONFIRM_SCOPE_OR_SOURCE"};
  if (checked.invalidReview) return {...view,status:"NEEDS_DISCOVERY",next:"RESTORE_ACCEPTED_REVIEW"};
  if (view.status!=="RECALL_CANDIDATE" || checked.changed) {
    // Surface the actual obstacle. Keep the affected action held, including
    // pending decisions, protected pointers, conflicts and ambiguous routes.
    const hints=(route.suggestions??[]).slice(0,3).map(a=>a.id);
    const hold={...view,status:"NEEDS_DISCOVERY",next:checked.changed?"REVIEW_CHANGED_FACT":
      hints.length?"CONFIRM_ENTRY":view.next??"CONFIRM_SCOPE_OR_SOURCE",
      ...(hints.length?{hints}:{}),...(route.gaps?.length?{gap:route.gaps[0].slice(0,200)}:{})};
    if (checked.changed) hold.changed=checked.changed;
    if (checked.changedSources) hold.changedSources=checked.changedSources;
    if (route.navigationCandidates?.length) hold.resolve=route.navigationCandidates.map(n=>n.id);
    if (checked.reuseFacts?.length && (route.status==="RECALL_CANDIDATE" ||
        (route.navigationCandidates?.length && route.gaps?.length===1))) {
      const retained=route.items.filter(n=>n.ownerGate==="none" && checked.reuseFacts.includes(n.id)).map(({id,scope,apply,verify,source})=>
        ({id,scope,apply,verify,source}));
      if (Buffer.byteLength(JSON.stringify({...hold,retained}))<=4096) hold.retained=retained;
    }
    return Buffer.byteLength(JSON.stringify(hold))<=4096?hold:{...view,status:"NEEDS_DISCOVERY",next:"REVIEW_FULL_ROUTE"};
  }
  const decisions=route.items.map(({id,about,recallWhen,scope,apply,because,avoid,verify,source,ownerGate,returnWhen})=>({
    id,about,when:recallWhen,scope,apply,because,avoid,verify,source,
    ...(ownerGate!=="none"?{ownerGate}:{}),...(returnWhen!=="NOT_REQUIRED"?{returnWhen}:{})
  }));
  const packet={...view,...checked,decisions,...(route.impact?.preserve?{preserve:route.impact.preserve}:{}),
    ...(route.impact?.reuse?{reuse:route.impact.reuse}:{})};
  const hold={...view,status:"NEEDS_DISCOVERY",next:"REVIEW_FULL_ROUTE"};
  if (route.navigationCandidates?.length || route.items.some(n=>n.type==="POINTER" || n.protectedPointer)) return hold;
  const fits=x=>Buffer.byteLength(JSON.stringify(x))<=maxBytes;
  if (fits(packet)) return packet;
  // Only provenance, motive and search terms stay behind at graph#id.
  // Keep the complete route, every operative field, all gates and receiver obligations.
  const fields=["about","scope","apply","avoid","verify","ownerGate","returnWhen"];
  const {decisions:full,...header}=packet;
  const compact={...header,fields,rows:Object.fromEntries(route.items.map(n=>[n.id,fields.map(k=>n[k])])),details:"graph#id"};
  if (fits(compact)) return compact;
  const overflow={...hold,reason:"PACKET_BYTES",bytes:Buffer.byteLength(JSON.stringify(compact))};
  return fits(overflow)?overflow:hold;
}

// Walk every declared record, including records outside the four live probes.
// Row locations refer to parsed tables on this exact graph, never file paths.
export function reviewPage(graph,cursor) {
  const digest=sha256(graph);
  const offset=cursor===undefined?0:Number(cursor.split(":")[1]);
  const {anchors,routes,nodes,pending,impact}=parseSnapshot(graph);
  const entries=[],seen=new Map();
  const add=(kind,at,fields,flag)=>entries.push({kind,at,...fields,...(flag?{flag}:{})});
  const coverage=ledger(graph);
  anchors.forEach(([id],i)=>add("anchor",i+1,{id}));
  routes.forEach(([from,relation,to],i)=>add("route",i+1,{from,relation,to}));
  nodes.forEach(({id,type,status,fields,about,relations})=>{
    const key=JSON.stringify([[...about].sort(),type,norm(fields.get("Apply")??""),norm(fields.get("Applies / exceptions")??"")]);
    const same=status==="ACTIVE" && seen.get(key);
    if (status==="ACTIVE" && !same) seen.set(key,id);
    // Include About once on the node. Make every other typed link reviewable.
    add("node",id,{type,status,about,...(same?{compare:same}:{})},same?"CHECK_REUSE":status==="CONFLICT"?"OWNER_DECISION":null);
    for (const {kind,targets} of relations) for (const to of targets)
      if (kind!=="about" || !about.includes(to)) add("relation",id,{relation:kind,to});
  });
  coverage.forEach((row,i)=>add("source",i+1,{coverage:row[4]},["PARTIAL","CONFLICT","UNAVAILABLE"].includes(row[4])?"SOURCE_GAP":null));
  pending.forEach((row,i)=>add("event",i+1,{state:row[7]},row[7]!=="INTEGRATED"?"OPEN_EVENT":null));
  probes(graph).forEach((row,i)=>add("probe",i+1,{},!expectation(row)?"BIND_EXPECTATION":null));
  table(graph,"Legacy Source Map",null,/^Previous id/i).forEach((_,i)=>add("legacy",i+1,{}));
  const total=entries.length;
  if (cursor!==undefined && (cursor!==digest+":"+offset || !Number.isSafeInteger(offset) || offset<=0 ||
      offset%24 || offset>=total)) throw Error("STALE_REVIEW_CURSOR");
  const rows=entries.slice(offset,offset+24);
  // Replay at most the current page. Stale pointers and commitments are
  // reconciled by their owner, never activated by diagnostic reads.
  const byId=new Map(nodes.map(n=>[n.id,n])), retrieved=new Map();
  for (const entry of rows) {
    if (entry.kind!=="node" || entry.status!=="ACTIVE" ||
        !["DECISION","INVARIANT","REQUIREMENT"].includes(entry.type)) continue;
    const phrases=triggers(byId.get(entry.at).fields.get("Recall when")??"");
    const found=phrases.length && phrases.every(request=>{
      if (!retrieved.has(request)) {
        const r=impact(request);
        retrieved.set(request,new Set(r.status==="RECALL_CANDIDATE"?r.items.map(n=>n.id):[]));
      }
      return retrieved.get(request).has(entry.at);
    });
    if (!found) entry.trigger="CHECK_RECALL";
  }
  return {...limits,graphSha256:digest,offset,total,rows,flagged:entries.filter(x=>x.flag).length,
    pageMisses:rows.filter(x=>x.trigger).length,
    next:offset+rows.length<total?digest+":"+(offset+rows.length):null};
}

// Compare both snapshots to an inventory captured independently of the graph.
// Keep evidence from rejected experiments. Only return locations, never source text.
export function compareInventory(before,after,input,uncovered=[]) {
  const ranges=input?.ranges;
  const pair=r=>Array.isArray(r) && r.length===2 && r.every(x=>typeof x==="string" && x.trim()===x && x.length);
  const key=r=>JSON.stringify(r.slice(0,2));
  if (![before,after].every(g=>g.includes("<!-- vydykhai:project-memory-graph v4 -->")) ||
      !Array.isArray(ranges) || !ranges.length || !ranges.every(pair) || new Set(ranges.map(key)).size!==ranges.length)
    return {...limits,status:"BLOCKED",code:"INDEPENDENT_SOURCE_RANGES_REQUIRED"};
  const old=parseSnapshot(before), now=parseSnapshot(after);
  const rows=ledger(after), available=new Map(rows.map(r=>[key(r),r]));
  const ids=new Map(now.nodes.map(n=>[n.id,n]));
  const refs=s=>s.match(/MEM-[A-Za-z0-9_-]+/g)??[];
  const legacy=table(after,"Legacy Source Map",null,/^Previous id/i);
  const issues=[];
  const miss=(reason,index)=>issues.push({reason,index:index+1});
  ranges.forEach((r,i)=>{if (!available.has(key(r))) miss("MISSING_SOURCE",i);});
  ledger(before).forEach((r,i)=>{
    const replacement=available.get(key(r));
    if (!replacement) miss("LOST_HISTORY",i);
    else if (refs(r[3]).some(id=>!refs(replacement[3]).includes(id))) miss("UNLINKED_FINDING",i);
  });
  const known=new Set(ranges.map(key));
  rows.forEach((r,i)=>{
    if (!known.has(key(r))) miss("UNCHECKED_SOURCE",i);
    if (!["COVERED","EVIDENCE_ONLY"].includes(r[4])) miss("SOURCE_GAP",i);
  });
  old.nodes.forEach((n,i)=>{
    const revised=ids.get(n.id);
    if (!revised) miss("LOST_NODE",i);
    else if (uncovered.includes(n.id) && (!rows.some(r=>r[4]==="COVERED" && refs(r[3]).includes(n.id) &&
      n.about.every(id=>r[2].split(/\s*[,;]\s*/).includes(id))) ||
      n.about.some(id=>!revised.about.includes(id)))) miss("UNCOVERED_HISTORY",i);
    else if (n.type==="COMMITMENT" && n.status==="ACTIVE" &&
        (revised.type!=="COMMITMENT" || revised.status!=="ACTIVE")) miss("REVIEW_COMMITMENT_CLOSURE",i);
  });
  // A retired route still needs its previous identity and the reason for the change.
  const mapped=new Set(legacy.filter(r=>r.length===4 && r.every(Boolean)).map(r=>r[0]));
  const routes=new Set(now.routes.map(r=>r.slice(0,3).join(" ")));
  old.routes.forEach((r,i)=>{
    const edge=r.slice(0,3).join(" ");
    if (!routes.has(edge) && !mapped.has(edge)) miss("LOST_ROUTE",i);
  });
  const events=new Set(now.pending.map(r=>r[0]));
  old.pending.forEach((r,i)=>{if (!events.has(r[0]) && !mapped.has(r[0])) miss("LOST_EVENT",i);});
  const retained=new Set(legacy.map(r=>key(r)));
  table(before,"Legacy Source Map",null,/^Previous id/i).forEach((r,i)=>{
    if (!retained.has(key(r))) miss("LOST_LEGACY_MAPPING",i);
  });
  now.pending.forEach((r,i)=>{if (r[7]!=="INTEGRATED") miss("OPEN_EVENT",i);});
  // Independent public expectations can refute a plausible but false record.
  // Bind them to this comparison. Never derive them from the candidate itself.
  const expectations=input.expectations??[];
  if (!Array.isArray(expectations) || expectations.some(e=>!Array.isArray(e) || e.length!==4 ||
      !e.every(x=>typeof x==="string" && x.trim()))) return {...limits,status:"BLOCKED",code:"INVALID_EXPECTATION"};
  expectations.forEach(([request,owner,apply,verify],i)=>{
    const route=now.impact(request);
    if (route.status!=="RECALL_CANDIDATE" ||
        route.items.filter(n=>n.status==="ACTIVE" && n.about.includes(owner) &&
          n.apply===apply && n.verify===verify).length!==1) miss("CHECK_MEANING",i);
  });
  const health=memoryHealth(after);
  const record={previousSha256:sha256(before),graphSha256:health.graphSha256,
    rangesSha256:sha256(JSON.stringify(ranges)),
    ...(expectations.length?{expectationsSha256:sha256(JSON.stringify(expectations))}:{}),rows:reviewPage(after).total};
  const ready=!issues.length && health.status==="PROBES_MATCH";
  return {...limits,...record,...(ready?{inventoryKey:sha256(JSON.stringify(record))}:{}),health:health.status,
    status:ready?"READY_FOR_REVIEW":"NEEDS_DISCOVERY",
    issues:issues.slice(0,24),issueCount:issues.length,sourceCount:rows.length};
}

// A failure prompts a comparison, not a new rule. Check the actual independent
// registry even when the graph forgot a whole recipient. No worker input or
// failure text in the report. One owner hint per affected route.
export function reviewIncident(graph,request,surface) {
  if (typeof graph!=="string" || !request) return;
  const route=deriveMemoryRoute(graph,request,{impact:true});
  const transfers=surface?.groups?.flatMap(g=>g.consumers.map(c=>[g.producer,g.input,c]))??[];
  const check=transfers.length ? auditMemory(graph,{checks:[{request,transfers}]}).checks?.[0] : null;
  const mismatch=transfers.length && (!check || check.broken.length || check.offRoute.length || check.missed.length);
  return {route:around(route),registered:transfers.length,broken:check?.broken.length,
    action:mismatch?"RECONCILE_RECEIVERS":route.status!=="RECALL_CANDIDATE"?"RECOVER_SOURCE":"CHECK_BEHAVIOR_FIRST"};
}

// Refine a single canonical rule, preserving its identity and neighbouring
// records. The owner supplies public evidence, never a model-generated verdict.
export function refineMemory(graph,input,validate) {
  const blocked=code=>({...limits,status:"BLOCKED",code});
  const {graphSha256,checks,refine}=input;
  if (graphSha256!==sha256(graph)) return blocked("STALE_GRAPH");
  const {id,apply,because,verify,source,recallWhen}=refine??{};
  const safe=x=>typeof x==="string" && x.trim()===x && x.length>0 && x.length<=512 && !/[\r\n\0<>|]/.test(x);
  if (!/^MEM-[\w-]+$/.test(id) || ![apply,because,verify,source,recallWhen].every(safe))
    return blocked("PUBLIC_RULE_REQUIRED");
  const original=auditMemory(graph,{checks});
  if (!original.checks || checks.length<2 || new Set(checks.filter(c=>c.required?.includes(id)).map(c=>norm(c.request))).size<2 ||
      !checks.some((c,i)=>c.required?.includes(id) &&
        original.checks[i].recall==="RECALL_CANDIDATE" && !original.checks[i].missed.includes(id)))
    return blocked("RETAIN_EXISTING_ROUTE");
  const snapshot=parseSnapshot(graph);
  const rule=snapshot.nodes.find(n=>n.id===id);
  if (rule?.status!=="ACTIVE" || !["DECISION","INVARIANT","REQUIREMENT"].includes(rule.type) ||
      rule.fields.get("Verify")?.startsWith("case:") && rule.fields.get("Verify")!==verify)
    return blocked("CHECK_RULE_AND_EXAMPLES");
  const lines=graph.split("\n");
  const start=lines.findIndex(x=>x.startsWith("### "+id+" - "));
  if (start<0) return blocked("REVIEW_FORMAT");
  const edits=[["Apply",apply],["Because",because],["Verify",verify],["Recall when",recallWhen],["Source / checked",source]];
  if (edits.slice(0,-1).every(([k,v])=>norm(rule.fields.get(k)??"")===norm(v))) return blocked("NO_SEMANTIC_CHANGE");
  for (const [k,v] of edits) {
    const prefix="- "+k+": ";
    const index=lines.findIndex((line,i)=>i>start && line.startsWith(prefix));
    if (index<0 || lines.slice(start+1,index).some(s=>/^##/.test(s)) ||
        lines[index].trimEnd()!==prefix+rule.fields.get(k)) return blocked("REVIEW_FORMAT");
    lines[index]=prefix+v+(lines[index].endsWith("\r")?"\r":"");
  }
  const candidate=lines.join("\n");
  if (validate(candidate).length) return blocked("INVALID_DRAFT");
  const updated=parseSnapshot(candidate).nodes.find(n=>n.id===id);
  if (!updated || !edits.every(([k,v])=>updated.fields.get(k)===v)) return blocked("REVIEW_FORMAT");
  // A correction cannot silently retire a previously working symptom.
  const resolves=(text,q)=>{
    const r=deriveMemoryRoute(text,q,{impact:true});
    return r.status==="RECALL_CANDIDATE" && r.items.some(n=>n.id===id);
  };
  const prior=triggers(rule.fields.get("Recall when"));
  const next=triggers(recallWhen);
  if (!next.length || next.some(q=>!resolves(candidate,q)) ||
      prior.some(q=>resolves(graph,q) && !resolves(candidate,q))) return blocked("REPLAY_FAILED");
  const after=auditMemory(candidate,{checks}), health=memoryHealth(candidate);
  if (after.status!=="EXPECTED_LINKS_FOUND" || health.status==="REVIEW_BRANCH" ||
      !checks.some(c=>next.some(q=>norm(c.request)===norm(q)) && c.required?.includes(id)))
    return blocked("REPLAY_FAILED");
  return {...limits,status:"DRAFT_ONLY",graphSha256,candidateSha256:sha256(candidate),
    id,checked:checks.length,health:health.status,next:"INDEPENDENT_REVIEW",candidate};
}
