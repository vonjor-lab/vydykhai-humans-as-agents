// Read-only assistance for ordinary work. The original request stays intact.
// Candidate checks, authority and acceptance belong to the existing owner.
import path from "node:path";
import {lstat,readFile,readdir,realpath} from "node:fs/promises";
import {canonicalJson,sha256} from "./memory-brief.mjs";
import {workerConstraint,checkTransfers} from "./task-continuity.mjs";
import {deriveMemoryRoute} from "./memory-route.mjs";

const named = x=>typeof x==="string" && x.trim().length>0;
const unique = xs=>Array.isArray(xs) && xs.length && xs.every(named) && new Set(xs).size===xs.length;
const need = (condition,code)=>{ if (!condition) throw Error(code); };
const hash = data=>sha256(canonicalJson(data));
const source = /\.(?:[cm]?[jt]sx?|json)$/i;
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

export function focusWork({request,targets,entry,outcomes}, files, graph, before=files) {
  need(named(request) && unique(targets) && targets.every(f=>Object.hasOwn(files,f) || Object.hasOwn(before,f)),"RESTORE_REQUEST_AND_TARGETS");
  const impact = inspectChange(before,files,targets);
  const result = {executionAuthorized:false,productAccepted:false,impact};
  const hold = reason=>({...result,status:"HELD",reason});
  if (impact.outside.length) return hold("CHECK_OUTSIDE_CHANGES");
  const focus = {request,targets};
  const consumers = impact.affected.filter(f=>!targets.includes(f));
  if (consumers.length) focus.verify = consumers.length>8 ? {count:consumers.length,see:"owner"} : consumers;
  if (graph===undefined && (entry!==undefined || outcomes!==undefined)) return hold("RESTORE_GRAPH");
  if (graph!==undefined) {
    let route = deriveMemoryRoute(graph,request,{impact:true});
    // A confirmed entry can resolve a miss. Never narrow another match.
    if (entry!==undefined && route.reason==="NO_ANCHOR_MATCH")
      route = deriveMemoryRoute(graph,request,{impact:true,scope:[entry]});
    if (route.status!=="RECALL_CANDIDATE") {
      impact.gap = route.reason ?? route.gaps?.[0] ?? route.code ?? "CHECK_GRAPH";
      if (route.reason!=="NO_ANCHOR_MATCH" || outcomes!==undefined || entry!==undefined)
        return hold("RESOLVE_MEMORY");
    } else {
      if (entry!==undefined && !route.roots.includes(entry)) return hold("CHECK_ENTRY");
      if (outcomes!==undefined) {
        const mismatch = checkTransfers(outcomes,route,new Set(route.impact.required),
          (reason,missing)=>({reason,missing}));
        if (mismatch) {
          impact.transfer = mismatch;
          return hold("CHECK_RECEIVERS");
        }
      }
      if (route.items.some(item=>!named(item.scope))) return hold("RESTORE_CONDITION");
      focus.decisions = route.items.map(item=>({...workerConstraint(item),because:item.because}));
      if (route.impact.preserve) focus.preserve = route.impact.preserve;
      if (route.impact.reuse) focus.reuse = route.impact.reuse;
    }
  }
  if (Buffer.byteLength(JSON.stringify(focus))>4096) return hold("SPLIT_WITHOUT_DROPPING_CONSTRAINTS");
  return {...result,status:"FOCUS",focus};
}

// A lower bound on impact, independent of the graph and registry. Include
// removed edges as well as added ones. Never execute project code here.
export function inspectChange(before,after,targets) {
  need(unique(targets) && targets.every(safe),"RESTORE_TARGETS");
  const names = new Set([...Object.keys(before),...Object.keys(after)]);
  const changed = [...names].filter(f=>before[f]!==after[f]).sort();
  const outside = changed.filter(f=>!targets.includes(f));
  const uses = new Map(), unresolved = new Set();
  for (const files of [before,after]) for (const [file,body] of Object.entries(files)) {
    need(safe(file) && typeof body==="string","INVALID_SOURCE_SNAPSHOT");
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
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
      for (const name of hits) {
        if (!uses.has(name)) uses.set(name,new Set());
        uses.get(name).add(file);
      }
    }
  }
  const touched = new Set(changed.length ? changed : targets);
  for (const name of touched) for (const user of uses.get(name) ?? []) touched.add(user);
  const affected = [...touched].sort();
  const candidate = hash(affected.map(f=>[f,before[f]??null,after[f]??null]));
  return {changed,outside,affected,unresolved:[...unresolved].sort(),candidate};
}
