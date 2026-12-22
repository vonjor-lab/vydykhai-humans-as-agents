// Read-only assistance for ordinary work. The original request stays intact.
// Candidate checks, authority and acceptance belong to the existing owner.
import path from "node:path";
import {lstat,readFile,readdir,realpath} from "node:fs/promises";
import {canonicalJson,sha256} from "./memory-brief.mjs";
import {workerConstraint,checkTransfers,caseRules,contractOutcomes,observePublicExamples} from "./task-continuity.mjs";
import {deriveMemoryRoute,onlyAccessGaps,parseSnapshot} from "./memory-route.mjs";

const named = x=>typeof x==="string" && x.trim().length>0;
const unique = xs=>Array.isArray(xs) && xs.length && xs.every(named) && new Set(xs).size===xs.length;
const need = (condition,code)=>{ if (!condition) throw Error(code); };
const hash = data=>sha256(canonicalJson(data));
const source = /\.(?:[cm]?[jt]sx?|json|py)$/i;
const safe = file=>named(file) && !/[\\:\0]/.test(file) &&
  file.split("/").every(p=>p && p!=="." && p!==".." && p!==".git" && p!=="node_modules");

export async function readScope(scope, directory=process.cwd()) {
  need(unique(scope),"SPECIFY_APPROVED_SOURCE_PATHS");
  const root = await realpath(directory), files = new Map();
  let bytes = 0;
  async function visit(name,explicit) {
    need(safe(name),"INVALID_SCOPE");
    const file = path.join(root,name), stat = await lstat(file);
    need(!stat.isSymbolicLink() && await realpath(file)===file,"REVIEW_INDIRECT_SOURCE");
    if (stat.isDirectory()) {
      for (const child of (await readdir(file)).sort()) {
        if (child===".git" || child==="node_modules") continue;
        await visit(name+"/"+child,false);
      }
    } else if (explicit || source.test(name)) {
      if (files.has(name)) return;
      need(stat.isFile() && (bytes+=stat.size)<=64*1024*1024 && files.size<10000,"SPLIT_SOURCE_SCOPE");
      files.set(name,new TextDecoder("utf8",{fatal:true}).decode(await readFile(file)));
    }
  }
  for (const name of scope) await visit(name,true);
  return Object.fromEntries(files);
}

// Only compare references with already approved paths. Never open a path
// obtained from memory. Ambiguous owners need a public boundary decision.
function mapOwner(graph,targets) {
  const {anchors}=parseSnapshot(graph);
  const owners=new Set();
  for (const target of targets) {
    if (!safe(target)) return null;
    const matches=anchors.filter(([,kind,,,docs])=>{
      if (!["MODULE","CAPABILITY"].includes(kind)) return false;
      const refs=docs.match(/^contract:\s*(.+?)\s*;\s*implementation:\s*(.+)$/i);
      return refs && (target===refs[1] || refs[2].split(/\s*,\s*/).some(p=>
        safe(p.replace(/\/$/,"")) && (p.endsWith("/")?target.startsWith(p):target===p)));
    });
    for (const [id] of matches) owners.add(id);
    if (!matches.length) owners.add(null);
  }
  return owners.size>1?false:[...owners][0];
}

export function focusWork({request,targets,entry,outcomes,contract}, files, graph, before=files) {
  need(named(request) && unique(targets) && targets.every(f=>Object.hasOwn(files,f) || Object.hasOwn(before,f)),"RESTORE_REQUEST_AND_TARGETS");
  const impact = inspectChange(before,files,targets);
  const result = {executionAuthorized:false,productAccepted:false,impact};
  const hold = reason=>({...result,status:"HELD",reason});
  if (impact.outside.length) return hold("CHECK_OUTSIDE_CHANGES");
  const focus = {request,targets};
  const consumers = impact.affected.filter(f=>!targets.includes(f));
  if (consumers.length) focus.verify = consumers.length>8 ? {count:consumers.length,see:"owner"} : consumers;
  if (outcomes!==undefined && (!Array.isArray(outcomes) || outcomes.some(o=>o?.edges!==undefined)))
    return hold("CHECK_RECEIVERS");
  if (contract!==undefined) {
    if (outcomes!==undefined || !safe(contract) || !Object.hasOwn(files,contract) ||
        targets.includes(contract) || files[contract]!==before[contract]) return hold("CHECK_RECEIVERS");
    try { outcomes = contractOutcomes(JSON.parse(files[contract])); } catch { return hold("CHECK_RECEIVERS"); }
    if (!outcomes?.some(o=>o.edges) || outcomes.some(o=>o.edges?.some(e=>e.source.split("#")[0]!==contract)))
      return hold("CHECK_RECEIVERS");
  }
  if (graph===undefined && (entry!==undefined || outcomes!==undefined)) return hold("RESTORE_GRAPH");
  if (graph!==undefined) {
    let route = deriveMemoryRoute(graph,request,{impact:true});
    if (entry===undefined && route.reason==="NO_ANCHOR_MATCH") {
      const owner=mapOwner(graph,targets);
      if (owner===false) return hold("CHECK_ENTRY");
      if (owner) {
        route=deriveMemoryRoute(graph,request,{impact:true,scope:[owner]});
        impact.mappedEntry=owner;
      }
    }
    // A confirmed entry can resolve a miss. Never narrow another match.
    if (entry!==undefined && route.reason==="NO_ANCHOR_MATCH")
      route = deriveMemoryRoute(graph,request,{impact:true,scope:[entry]});
    if (route.status!=="RECALL_CANDIDATE") {
      impact.gap = route.reason ?? route.gaps?.[0] ?? route.code ?? "CHECK_GRAPH";
      // A protected operation stays HELD. An authorised graph reader may
      // still inspect rules of the public transfer, never a partial assignment.
      if (route.items && onlyAccessGaps(route,route.items.filter(n=>n.type==="POINTER").map(n=>n.id)) &&
          (entry===undefined || route.roots.includes(entry)) &&
          (outcomes===undefined || !checkTransfers(outcomes,route,new Set(route.impact.required),()=>true))) {
        const outputs=new Set(route.routes.filter(r=>r.relation==="produces").map(r=>r.to));
        const data=new Set(route.routes.filter(r=>r.relation==="consumes" && outputs.has(r.to)).map(r=>r.to));
        const rules=route.items.filter(n=>["DECISION","REQUIREMENT","INVARIANT"].includes(n.type) &&
          n.status==="ACTIVE" && n.about.some(id=>data.has(id))).map(workerConstraint);
        if (rules.length && rules.every(r=>[r.scope,r.apply,r.source,r.verify].every(named)) &&
            Buffer.byteLength(JSON.stringify(rules))<=4096)
          return {...hold("RESOLVE_MEMORY"),readOnly:{rules,access:"RECHECK_WITH_OWNER"}};
      }
      if (route.reason!=="NO_ANCHOR_MATCH" || outcomes!==undefined || entry!==undefined)
        return hold("RESOLVE_MEMORY");
    } else {
      if (entry!==undefined && !route.roots.includes(entry)) return hold("CHECK_ENTRY");
      if (outcomes!==undefined || caseRules(route).length) {
        const mismatch = checkTransfers(outcomes,route,new Set(route.impact.required),
          (reason,missing)=>({reason,missing}));
        if (mismatch) {
          impact.transfer = mismatch;
          return hold("CHECK_RECEIVERS");
        }
      }
      if (route.items.some(item=>!named(item.scope))) return hold("RESTORE_CONDITION");
      focus.decisions = route.items.map(item=>({...workerConstraint(item),because:item.because}));
      if (contract!==undefined)
        focus.verifyAtReceiver = outcomes.flatMap(({producer,input,consumer,signal,edges})=>
          (edges??[]).map(({source,given,expected})=>({producer,input,consumer,signal,source,given,expected})));
      if (route.impact.preserve) focus.preserve = route.impact.preserve;
      if (route.impact.reuse) focus.reuse = route.impact.reuse;
    }
  }
  if (Buffer.byteLength(JSON.stringify(focus))>4096) return hold("SPLIT_WITHOUT_DROPPING_CONSTRAINTS");
  return {...result,status:"FOCUS",focus};
}

// Owner-only replay on an independently read snapshot. Never accept worker output as proof.
export async function observeFocus(input,base,readCurrent,measure) {
  const gap = {status:"UNVERIFIED",productAccepted:false};
  const spec = structuredClone(input), original = structuredClone(base);
  if (!spec?.contract || !original?.graph || !original.files || typeof measure!=="function" || typeof readCurrent!=="function" ||
      !focusWork(spec,original.files,original.graph).focus?.verifyAtReceiver) return gap;
  const current = await readCurrent();
  if (current?.graph!==original.graph || !current.files ||
      !focusWork(spec,current.files,current.graph,original.files).focus?.verifyAtReceiver) return gap;
  const pin = hash(current.files);
  const verdict = await observePublicExamples(JSON.parse(original.files[spec.contract]),measure);
  const fresh = await readCurrent();
  return fresh?.graph===original.graph && fresh.files && pin===hash(fresh.files) ? verdict : gap;
}

// A lower bound on impact, independent of the graph and registry. Include
// removed edges as well as added ones. Never execute project code here.
export function inspectChange(before,after,targets) {
  need(unique(targets) && targets.every(safe),"RESTORE_TARGETS");
  const names = new Set([...Object.keys(before),...Object.keys(after)]);
  const changed = [...names].filter(f=>before[f]!==after[f]).sort();
  const outside = changed.filter(f=>!targets.includes(f));
  const uses = new Map(), hints = new Map(), unresolved = new Set();
  const link=(map,from,to)=>{
    if (!map.has(from)) map.set(from,new Set());
    map.get(from).add(to);
  };
  // Only relative JS/TS imports enter the normal worker projection.
  // Named calls and Python module resolution are leads for the owner.
  for (const files of before===after ? [before] : [before,after]) {
    const symbols = new Map();
    const code = Object.entries(files).filter(([file,body])=>{
      need(safe(file) && typeof body==="string","INVALID_SOURCE_SNAPSHOT");
      return /\.(?:[cm]?[jt]sx?|py)$/.test(file);
    });
    const symbol=(file,id)=>(file.endsWith(".py")?"py:":"js:")+id;
    for (const [file,body] of code) {
      const py=file.endsWith(".py");
      const pattern=py ? /^[ \t]*(?:async[ \t]+)?def[ \t]+(\w{6,})\s*\(/gm : /\bfunction\s+(\w{6,})\s*\(/g;
      for (const [,id] of body.matchAll(pattern)) link(symbols,symbol(file,id),file);
      if (py) {
        for (const [,mod,member] of body.matchAll(/^[ \t]*(?:from\s+([.\w]+)\s+)?import\s+([.\w]+)/gm)) {
          const name=mod??member, dots=name.match(/^\.+/)?.[0].length??0;
          const root=dots?path.posix.join(path.posix.dirname(file),"../".repeat(dots-1)):"";
          const base=path.posix.join(root,name.slice(dots).replaceAll(".","/"));
          const paths=[base+".py",base+"/__init__.py"];
          if (mod) paths.push(path.posix.join(base,member+".py"));
          if (!dots) paths.push(...paths.map(p=>path.posix.join(path.posix.dirname(file),p)));
          for (const key of paths) if (Object.hasOwn(files,key) && key!==file) link(hints,key,file);
        }
        continue;
      }
      if (/\b(?:require|import)\s*\(\s*(?![\s'"])/.test(body)) unresolved.add(file);
      const imports = /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)["']([^"'\r\n]+)["']/g;
      for (const [,spec] of body.matchAll(imports)) {
        if (!spec.startsWith(".")) {
          if (!spec.startsWith("node:")) unresolved.add(file);
          continue;
        }
        const base = path.posix.join(path.posix.dirname(file),spec);
        const candidates = new Set([base]);
        for (const suffix of [".ts",".tsx",".js",".jsx",".mjs",".cjs",".mts",".cts",".json"]) {
          candidates.add(base+suffix);
          candidates.add(base+"/index"+suffix);
          candidates.add(base.replace(/\.[cm]?jsx?$/,suffix));
        }
        const hits = [...candidates].filter(name=>Object.hasOwn(files,name));
        if (hits.length!==1) unresolved.add(file);
        for (const name of hits) link(uses,name,file);
      }
    }
    for (const [file,body] of code) for (const [,id] of body.matchAll(/\b(\w{6,})\s*\(/g)) {
      const found=symbols.get(symbol(file,id));
      if (found?.size===1 && !found.has(file)) link(hints,found.values().next().value,file);
    }
  }
  const touched = new Set(changed.length ? changed : targets);
  for (const name of touched) for (const user of uses.get(name) ?? []) touched.add(user);
  const affected = [...touched].sort();
  const possible = new Set(touched);
  for (const file of possible) for (const index of [uses,hints])
    for (const user of index.get(file) ?? []) possible.add(user);
  const review = [...possible].filter(f=>!touched.has(f)).sort();
  const candidate = hash([...affected,...review].map(f=>[f,before[f]??null,after[f]??null]));
  return {changed,outside,affected,unresolved:[...unresolved].sort(),candidate,...(review.length?{review}:{})};
}

// A normal test runner supplies observations, never commands. This report
// locates a public discrepancy. It cannot prove who measured the values.
export async function checkPublicRun(input) {
  const limits={executionAuthorized:false,productAccepted:false};
  const gap=reason=>({...limits,status:"UNVERIFIED",reason});
  const {revision,contract,receivers,observations}=input??{};
  const rows=contractOutcomes(contract);
  const fields=["producer","input","consumer","signal","given"];
  const valid=s=>named(s) && s.trim()===s && s.length<=4096 && !/[\n\r\0]/.test(s);
  if (!valid(revision) || !rows?.length || !Array.isArray(receivers) || !Array.isArray(observations) ||
      !rows.every(r=>[...fields,"control","expected","absent","source"].every(k=>valid(r[k])) &&
        r.given!==r.control && r.expected!==r.absent)) return gap("RESTORE_PUBLIC_CASES");
  const expected=new Set(rows.map(r=>JSON.stringify([r.producer,r.input,r.consumer])));
  if (receivers.length!==expected.size || !receivers.every(t=>expected.delete(JSON.stringify(t))))
    return gap("CHECK_RECEIVERS");
  const key=o=>JSON.stringify([...fields.map(k=>o[k]),o.substitute??null]);
  const seen=new Map();
  for (const o of observations) {
    if (o?.revision!==revision || ![...fields,"actual","evidence"].every(k=>valid(o[k])) ||
        (o.substitute!==undefined && !valid(o.substitute)) || seen.has(key(o))) return gap("CHECK_OBSERVATIONS");
    seen.set(key(o),o);
  }
  const report=await observePublicExamples(contract,args=>{
    const row=seen.get(key(args));
    seen.delete(key(args));
    return row;
  });
  if (seen.size || report.status==="UNVERIFIED") return gap("RECONCILE_OBSERVATIONS");
  return Buffer.byteLength(JSON.stringify(report))<=4096 ? {...limits,...report} : gap("SPLIT_PUBLIC_REPORT");
}
