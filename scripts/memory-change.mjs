// Compile reviewed public facts into a separate v4 draft. No filesystem access.
// Stable identity is the owner and condition, never a guess from similar text.
import {sha256} from "./memory-brief.mjs";
import {parseSnapshot} from "./memory-route.mjs";
import {memoryHealth,reviewInventory} from "./memory-review.mjs";
import {section,tableRows} from "./artifact-markdown.mjs";

const limits={admission:"NOT_GRANTED",semanticTruth:"NOT_VERIFIED",executionAuthorized:false};
const norm=x=>x.normalize("NFKC").toLowerCase().replace(/\s+/gu," ").trim();
const safe=x=>typeof x==="string" && x.trim()===x && x.length && x.length<=512 &&
  !/[\x00-\x1f\x7f<>|\\`]|## |-----BEGIN|\bBearer\s|:\/\/[^/\s]*@|(?:password|passwd|secret|token|signature|api[_-]?key)\s*=/i.test(x);
const exact=(x,keys)=>x && typeof x==="object" && Object.keys(x).every(k=>keys.includes(k));
const stop=(code,ids=[])=>({...limits,status:"BLOCKED",code,ids:ids.slice(0,8),next:"REVIEW_SOURCE_WITH_OWNER"});
const phrases=n=>n.fields.get("Recall when").split(";").map(norm);
const evidenceConflict=(n,pair)=>norm(n.fields.get("Source / checked"))===norm(pair.join(" / "));
const row=values=>"| "+values.join(" | ")+" |";

export function draftChanges(graph,input,validate,review) {
  if (input?.graphSha256!==sha256(graph)) return stop("STALE_GRAPH");
  // A replay of existing audit cases can also bind their original probe slots.
  // Never infer expected IDs from what the lookup happened to find.
  if (Object.hasOwn(input,"checks")) {
    const {checks,...rest}=input;
    if ("probes" in rest || !Array.isArray(checks) || !checks.length || checks.length>4)
      return stop("CHECK_PROBE");
    const rows=tableRows(section(graph,"## Live Retrieval Probes",["## Legacy Source Map"]),/^Slot$/i);
    const probes=[];
    for (const check of checks) {
      const match=rows.filter(r=>r[1]===check?.request);
      if (match.length!==1 || !exact(check,["request","required","transfers","exclude"]))
        return stop("CONFIRM_PROBE");
      probes.push({...check,slot:match[0][0],source:match[0][5]});
    }
    input={...rest,probes};
  }
  const {changes=[],probes=[]}=input;
  if (!exact(input,["graphSha256","changes","probes"]) || !Array.isArray(changes) || changes.length>32 ||
      !Array.isArray(probes) || probes.length>4 || !(changes.length+probes.length) ||
      !graph.includes("<!-- vydykhai:project-memory-graph v4 -->") || validate(graph).length)
    return stop("CHECK_GRAPH_AND_CHANGES");
  const {anchors,nodes,routes}=parseSnapshot(graph);
  const ledger=tableRows(section(graph,"## Source Coverage Ledger",["## Pending Memory Events"]),/^Source \/ participant$/i);
  const resolve=name=>anchors.filter(a=>a[0]===name || a[2].split(/\s+\/\s+/).some(s=>norm(s)===norm(name)));
  const eol=graph.includes("\r\n")?"\r\n":"\n";
  const lines=graph.split(/\r?\n/);
  const insert=(before,content)=>{
    let at=lines.indexOf("## "+before);
    if (at<0) throw Error("missing section");
    while (at && !lines[at-1].trim()) at--;
    lines.splice(at,0,...content);
  };
  const ids=new Set(), added=[], links=[], sources=[], replay=[], pending=[];
  for (let change of changes) {
    // Use the reader's original words once. Repeating them in a draft proves nothing.
    if (change?.expectation!==undefined) {
      const {expectation,...fields}=change;
      const rule=review?.expectations?.[expectation];
      if (!Number.isInteger(expectation) || !Array.isArray(rule) || rule.length!==4 ||
          ["about","when","apply","verify"].some(k=>k in fields)) return stop("CHECK_EXPECTATION");
      const [when,about,apply,verify]=rule;
      change={...fields,when,about,apply,verify};
    }
    if (!exact(change,["about","when","apply","because","verify","source","previous","links","avoid","scope"]))
      return stop("CHECK_FIELDS");
    const {about,when,apply,because,verify,source,previous,links:edges=[]}=change;
    if (![about,when,apply,because,verify].every(safe) || when.includes(";") ||
        !Array.isArray(source) || source.length!==2 || !source.every(safe) ||
        !Array.isArray(edges) || edges.length>32 ||
        [previous,change.avoid,change.scope].some(x=>x!==undefined && !safe(x))) return stop("PUBLIC_FACT_REQUIRED");
    const owners=resolve(about);
    if (owners.length!==1) return stop("CONFIRM_OWNER",owners.map(a=>a[0]));
    const owner=owners[0][0], key=norm(when);
    const matches=nodes.filter(n=>n.about.includes(owner) && phrases(n).includes(key));
    if (matches.length>1) return stop("AMBIGUOUS_RULE",matches.map(n=>n.id));
    const prior=matches[0];
    const id=prior?.id ?? "MEM-"+sha256(JSON.stringify([owner,key])).slice(0,16);
    if (ids.has(id)) return stop("RECONCILE_INPUTS",[id]);
    ids.add(id);
    if (!prior && (previous!==undefined || nodes.some(n=>n.id===id))) return stop("CHECK_IDENTITY",[id]);
    if (prior && (prior.status!=="ACTIVE" || prior.about.length!==1 ||
        !["DECISION","INVARIANT","REQUIREMENT"].includes(prior.type))) return stop("PROTECTED_RULE",[id]);
    const old=k=>prior?.fields.get(k);
    const scope=change.scope ?? old("Applies / exceptions") ?? when;
    const avoid=change.avoid ?? old("Avoid") ?? "Do not extend beyond this condition";
    const fields=[["Apply",apply],["Because",because],["Verify",verify],["Avoid",avoid],["Applies / exceptions",scope]];
    const changed=fields.some(([k,v])=>old(k)!==v);
    if (prior && changed && (previous!==old("Apply") || evidenceConflict(prior,source) ||
        old("Verify").startsWith("case:") && verify!==old("Verify")))
      return stop("CONFIRM_REVISION",[id]);
    const duplicate=pending.find(n=>n.owner===owner &&
      (n.apply===norm(apply) || n.scope===norm(scope)));
    if (duplicate) return stop("RECONCILE_INPUTS",[duplicate.id,id]);
    pending.push({id,owner,apply:norm(apply),scope:norm(scope)});
    if (!prior || changed) {
      const overlaps=nodes.filter(n=>n.id!==id && n.about.includes(owner) &&
        ((apply!==old("Apply") && norm(n.fields.get("Apply"))===norm(apply)) ||
         (scope!==old("Applies / exceptions") && norm(n.fields.get("Applies / exceptions"))===norm(scope))));
      if (overlaps.length) return stop("CHECK_EXISTING_RULE",overlaps.map(n=>n.id));
    }
    const evidence=source.join(" / ");
    const linksBefore=links.length;
    const touched=new Set([owner]);
    for (const edge of edges) {
      if (!Array.isArray(edge) || edge.length!==4 || !edge.every(safe)) return stop("CHECK_LINK");
      const [from,relation,to,condition]=edge, a=resolve(from), b=resolve(to);
      if (a.length!==1 || b.length!==1) return stop("CONFIRM_ENDPOINT");
      const left=a[0][0], right=b[0][0];
      if (left!==owner && right!==owner) return stop("CHECK_LINK_SCOPE");
      touched.add(left); touched.add(right);
      const known=[...routes,...links].find(r=>r[0]===left && r[1]===relation && r[2]===right);
      if (known && known[3]!==condition) return stop("CONFIRM_LINK",[left,right]);
      if (!known) links.push([left,relation,right,condition,evidence]);
    }
    const covered=ledger.find(r=>r[0]===source[0] && r[1]===source[1]);
    if (covered) {
      if (changed || links.length!==linksBefore || covered[4]!=="COVERED" || !covered[3].split(/\s*[,;]\s*/).includes(id) ||
          [...touched].some(a=>!covered[2].split(/\s*[,;]\s*/).includes(a)))
        return stop("CHECK_SOURCE_REVISION",[id]);
    } else {
      let record=sources.find(s=>s[0]===source[0] && s[1]===source[1]);
      if (!record) sources.push(record=[...source,new Set(),[]]);
      for (const anchor of touched) record[2].add(anchor);
      record[3].push(id);
    }
    replay.push([when,id]);
    if (!changed) continue;
    fields.push(["Source / checked",evidence]);
    if (prior) {
      const start=lines.findIndex(x=>x.startsWith("### "+id+" "));
      if (start<0) return stop("REVIEW_FORMAT",[id]);
      // Evidence of the prior revision stays in the original snapshot.
      if (old("Latest verification")) {
        const pos=lines.indexOf("- Latest verification: "+old("Latest verification"),start);
        if (pos<0 || lines.slice(start+1,pos).some(x=>x.startsWith("##"))) return stop("REVIEW_FORMAT",[id]);
        lines.splice(pos,1);
      }
      for (const [k,v] of fields) {
        const pos=lines.indexOf("- "+k+": "+old(k),start);
        if (pos<0 || lines.slice(start+1,pos).some(x=>x.startsWith("##"))) return stop("REVIEW_FORMAT",[id]);
        lines[pos]="- "+k+": "+v;
      }
    } else {
      added.push(id);
      insert("Source Coverage Ledger",["### "+id+" - "+when,"- Type / status: DECISION / ACTIVE",
        "- About: "+owner,"- Recall when: "+when,...fields.map(([k,v])=>"- "+k+": "+v),
        "- Owner gate: none","- Return / close when: NOT_REQUIRED","- Relations: about -> "+owner]);
    }
  }
  if (links.length) insert("Current Memory Nodes",links.map(row));
  if (sources.length) insert("Pending Memory Events",sources.map(([s,r,a,n])=>
    row([s,r,[...a].join(", "),n.join(", "),"COVERED","Review decision and behaviour",s+" / "+r])));
  // Bind missing baselines only. Existing executable probes cannot be weakened.
  const seen=new Set();
  let bound=0;
  for (const probe of probes) {
    if (!exact(probe,["slot","request","required","exclude","transfers","source"])) return stop("CHECK_PROBE");
    const {slot,request,required,exclude=[],transfers=[],source}=probe;
    const valid=id=>typeof id==="string" && /^(?:MEM|ENT)-[\w-]+$/.test(id);
    if (!["CURRENT","NEXT","CROSS_DOMAIN","PRIOR_MISS"].includes(slot) || seen.has(slot) ||
        !safe(request) || !safe(source) || !Array.isArray(required) || !required.every(valid) ||
        !required.some(id=>id.startsWith("MEM-")) || !Array.isArray(exclude) || !exclude.every(valid) ||
        !Array.isArray(transfers) || !transfers.every(t=>Array.isArray(t) && t.length===3 &&
          t.every(id=>valid(id) && id.startsWith("ENT-"))) || slot==="CROSS_DOMAIN" && !transfers.length)
      return stop("CHECK_PROBE");
    seen.add(slot);
    const pos=lines.findIndex((line,i)=>i>lines.indexOf("## Live Retrieval Probes") &&
      line.startsWith("|") && line.split("|")[1].trim()===slot);
    if (pos<0) return stop("REVIEW_FORMAT");
    const check=["check",...required,...exclude.map(x=>"!"+x),...transfers.map(t=>t.join(">"))].join(" ");
    const cells=lines[pos].split("|").map(x=>x.trim());
    if (cells[3].startsWith("check ")) {
      if (cells[2]!==request || cells[3]!==check || cells[6]!==source) return stop("RETAIN_PROBE");
      continue;
    }
    lines[pos]=row([slot,request,check,"Local retrieval replay","PASS / retrieval only",source]);
    bound++;
  }
  if (!bound && !sources.length && !links.length) return {...limits,status:"NO_CHANGE",ids:[...ids]};
  for (const [name,count] of [["nodes",nodes.length+added.length],["routes",routes.length+links.length]]) {
    const pos=lines.findIndex(x=>x.startsWith("Declared "+name+":"));
    if (pos<0) return stop("REVIEW_FORMAT");
    lines[pos]="Declared "+name+": "+count;
  }
  const candidate=lines.join(eol);
  if (validate(candidate).length) return stop("INVALID_DRAFT");
  const after=parseSnapshot(candidate);
  for (const [request,id] of replay) {
    const route=after.impact(request);
    if (route.status!=="RECALL_CANDIDATE" || !route.items.some(n=>n.id===id)) return stop("REPLAY_FAILED",[id]);
  }
  const health=memoryHealth(candidate);
  if (health.status==="REVIEW_BRANCH" || health.findings.some(f=>seen.has(f.slot))) return stop("REPLAY_FAILED");
  return {...limits,status:"DRAFT_ONLY",ids:[...ids],bound,added:added.length,links:links.length,
    graphSha256:input.graphSha256,candidateSha256:sha256(candidate),health:health.status,
    next:"INDEPENDENT_REVIEW",candidate};
}

// Host freezes a list of public paths before the worker sees the task. Use
// this same byte identity for the writer and the independent review. Historical
// rows describe the prior graph only, never proof that a decision is correct.
export function sourceRanges(sources,files,recover,graphSha256) {
  return [...sources.map(path=>[path,sha256(files[path])]),
    ...recover.map(id=>["graph#"+id,graphSha256])];
}

export async function composeDraft(graph,input,validate,read,uncovered) {
  const {compose,graphSha256,review,changes=[],...rest}=input;
  const {sources=[],recover=[]}=compose;
  const list=a=>Array.isArray(a) && new Set(a).size===a.length && a.every(safe);
  if (!exact(compose,["sources","recover"]) || !list(sources) || !list(recover) ||
      sources.some(f=>f.split("/").some(part=>!part || part.startsWith("."))) ||
      !Array.isArray(changes) || !exact(rest,["checks","probes"])) return stop("CHECK_PUBLIC_INPUT");
  if (sha256(graph)!==graphSha256) return stop("STALE_GRAPH");
  if (recover.length!==uncovered.length || uncovered.some(id=>!recover.includes(id)))
    return stop("CONFIRM_HISTORICAL_IDS",uncovered);
  const files=sources.length?await read(sources):{};
  const ranges=sourceRanges(sources,files,recover,graphSha256);
  if (changes.some(c=>!Number.isInteger(c?.source) || !sources[c.source]) ||
      sources.some((_,i)=>!changes.some(c=>c.source===i))) return stop("CHECK_PUBLIC_SOURCE");
  let seed=graph;
  if (recover.length) {
    const {nodes}=parseSnapshot(graph);
    const rows=recover.map((id,i)=>row([...ranges[sources.length+i],
      nodes.find(n=>n.id===id).about.join(", "),id,"COVERED","Prior record only","Pending independent review"]));
    const eol=graph.includes("\r\n")?"\r\n":"\n";
    seed=graph.replace(/^## Pending Memory Events/m,()=>rows.join(eol)+eol+"## Pending Memory Events");
    if (validate(seed).length) return stop("CHECK_GRAPH_AND_CHANGES");
  }
  const result=changes.length || rest.checks || rest.probes ? draftChanges(seed,{
    ...rest,graphSha256:sha256(seed),changes:changes.map(c=>({...c,source:ranges[c.source]}))
  },validate,review) : {status:"NO_CHANGE",...limits};
  if (result.status==="BLOCKED") return result;
  const candidate=result.candidate??seed;
  if (candidate!==graph) Object.assign(result,{status:"DRAFT_ONLY",candidate,graphSha256,
    candidateSha256:sha256(candidate),previousUncovered:uncovered,next:"INDEPENDENT_REVIEW"});
  if (review!==undefined)
    result.review=await reviewInventory(graph,candidate,review,read,uncovered);
  if (sources.length) {
    const live=await read(sources);
    if (sources.some((p,i)=>sha256(live[p])!==ranges[i][1])) return stop("STALE_SOURCE");
  }
  return result;
}

// One failed result, one independent expectation. Never guess a missing ID
// from retrieval or promote a source check to a passed retrieval probe.
export function repairProbe(graph,input,validate) {
  if (!exact(input,["repairProbe","graphSha256"]) || sha256(graph)!==input.graphSha256)
    return stop("CHECK_GRAPH_AND_CHANGES");
  const {slot,request,expected,source}=input.repairProbe??{};
  const issues=validate(graph);
  if (issues.length!==1 || issues[0]!==`Project Memory Graph: ${slot} retrieval probe has not passed` ||
      !safe(request) || !safe(source) || typeof expected!=="string" || !expected.startsWith("check "))
    return stop("CONFIRM_PROBE");
  const rows=tableRows(section(graph,"## Live Retrieval Probes",["## Legacy Source Map"]),/^Slot$/i);
  const old=rows.find(r=>r[0]===slot);
  if (!old || old.length!==6 || old[1]!==request || old[5]!==source ||
      old[2].replace(/ and (?=(?:MEM|ENT)-)/g," ")!==expected) return stop("RETAIN_PROBE");
  const line=row(old);
  if (graph.split(line).length!==2) return stop("REVIEW_FORMAT");
  const replay=graph.replace(line,()=>row([slot,request,expected,old[3],old[4],source]));
  const health=memoryHealth(replay);
  if (health.status!=="PROBES_MATCH") return stop("REPLAY_FAILED");
  const candidate=graph.replace(line,()=>row([slot,request,expected,"Local retrieval replay","PASS / retrieval only",source]));
  if (validate(candidate).length) return stop("INVALID_DRAFT");
  return {...limits,status:"DRAFT_ONLY",graphSha256:input.graphSha256,candidateSha256:sha256(candidate),
    checked:health.checked,health:health.status,next:"INDEPENDENT_REVIEW",candidate};
}
