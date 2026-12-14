// Read-only assistance for ordinary work. The original request stays intact.
// Candidate checks, authority and acceptance belong to the existing owner.
import path from "node:path";
import {lstat,readFile,readdir,realpath} from "node:fs/promises";
import {canonicalJson,sha256} from "./memory-brief.mjs";
import {reviewMemory,termsOf} from "./memory-route.mjs";

const named = x=>typeof x==="string" && x.trim().length>0;
const unique = xs=>Array.isArray(xs) && xs.length && xs.every(named) && new Set(xs).size===xs.length;
const need = (condition,code)=>{ if (!condition) throw Error(code); };
const hash = data=>sha256(canonicalJson(data));
const source = /\.(?:[cm]?[jt]sx?|json)$/i;
const safe = file=>named(file) && !/[\\:\0]/.test(file) &&
  file.split("/").every(p=>p && p!=="." && p!==".." && p!==".git" && p!=="node_modules");

export async function readScope(scope, directory=process.cwd(), filesOnly=false) {
  need(unique(scope),"SPECIFY_APPROVED_SOURCE_PATHS");
  const root = await realpath(directory), files = new Map();
  let bytes = 0;
  async function visit(name,explicit) {
    need(safe(name),"INVALID_SCOPE");
    const file = path.join(root,name), stat = await lstat(file);
    need(!stat.isSymbolicLink() && await realpath(file)===file,"REVIEW_INDIRECT_SOURCE");
    if (stat.isDirectory()) {
      need(!filesOnly,"NAME_PUBLIC_FILES");
      for (const child of (await readdir(file)).sort()) {
        if (child===".git" || child==="node_modules") continue;
        await visit(name+"/"+child,false);
      }
    } else if (explicit || source.test(name)) {
      if (files.has(name)) return;
      need(stat.isFile() && (bytes+=stat.size)<=(filesOnly ? 1 : 64)*1024*1024 && files.size<10000,"SPLIT_SOURCE_SCOPE");
      files.set(name,new TextDecoder("utf8",{fatal:true}).decode(await readFile(file)));
    }
  }
  for (const name of scope) await visit(name,true);
  return Object.fromEntries(files);
}

// Short verbatim leads from owner-selected public sources. No generated rules,
// implicit filesystem search or model call. Keep the whole request and checks.
export function withReferences(brief, references) {
  if (!references) return brief;
  const query=termsOf(brief.request ?? brief.purpose);
  const hits=[];
  let bytes=0;
  for (const [file,text] of Object.entries(references)) {
    need(safe(file) && typeof text==="string","INVALID_PUBLIC_REFERENCE");
    need((bytes+=Buffer.byteLength(text))<=1024*1024,"SPLIT_PUBLIC_REFERENCES");
    let best;
    for (const [i,line] of text.split(/\r?\n/).entries()) {
      if (line.length>256 || !line.trim()) continue;
      const score=[...termsOf(line)].filter(t=>t.length>=4 && query.has(t)).length;
      if (score>=2 && (!best || score>best.score)) best={score,ref:{file,line:i+1,text:line.trim()}};
      else if (best?.score===score && best.ref.text!==line.trim()) best.tied=true;
    }
    if (best && !best.tied) hits.push(best);
  }
  const leads=[];
  for (const {ref} of hits.sort((a,b)=>b.score-a.score)) {
    if (leads.some(r=>r.text===ref.text) || (brief.request ?? brief.purpose).includes(ref.text)) continue;
    const next=[...leads,ref];
    if (Buffer.byteLength(JSON.stringify(next))<=768 &&
        Buffer.byteLength(JSON.stringify({...brief,references:next}))<=4096) leads.push(ref);
    if (leads.length===3) break;
  }
  return leads.length ? {...brief,references:leads} : brief;
}

export function focusWork({request,targets,entry}, files, graph, before=files, references) {
  need(named(request) && unique(targets) && targets.every(f=>Object.hasOwn(files,f) || Object.hasOwn(before,f)),"RESTORE_REQUEST_AND_TARGETS");
  const impact = inspectChange(before,files,targets);
  const focus = {request,targets:[...targets]};
  const consumers = impact.affected.filter(f=>!targets.includes(f));
  if (consumers.length) focus.verify = consumers.length>8 ? {count:consumers.length,see:"owner"} : consumers;
  if (impact.unresolved.length) focus.unknown = impact.unresolved.length;
  if (graph!==undefined) {
    const available={targets,files:new Set([...Object.keys(files),...Object.keys(references??{})])};
    const {route,memory}=reviewMemory(graph,request,impact,available,entry);
    if (memory) {
      impact.memory=memory;
      if (memory.checks?.length) focus.checks=memory.checks;
      if (memory.contracts?.length) focus.contracts=memory.contracts;
    }
    if (route.status!=="RECALL_CANDIDATE") {
      impact.gap = route.reason ?? route.gaps?.[0] ?? route.code ?? "CHECK_GRAPH";
      focus.gap=impact.gap;
    } else {
      focus.decisions = route.items.map(({id,apply,because,avoid,verify,scope,source,ownerGate,returnWhen,protectedPointer})=>
        ({id,apply,because,avoid,verify,scope,source,ownerGate,returnWhen,protectedPointer}));
      if (route.impact.preserve) impact.preserve=route.impact.preserve;
      focus.reuse = route.impact.reuse;
    }
  }
  const result={executionAuthorized:false,productAccepted:false,impact};
  if (impact.outside.length) return {...result,status:"HELD",reason:"CHECK_OUTSIDE_CHANGES"};
  if (Buffer.byteLength(JSON.stringify(focus))>4096)
    return {...result,status:"HELD",reason:"SPLIT_WITHOUT_DROPPING_CONSTRAINTS"};
  return {...result,status:"FOCUS",focus:withReferences(focus,references)};
}

// A lower bound on impact, independent of the graph and registry. Include
// removed edges as well as added ones. Never execute project code here.
export function inspectChange(before,after,targets) {
  need(unique(targets) && targets.every(safe),"RESTORE_TARGETS");
  const names = new Set([...Object.keys(before),...Object.keys(after)]);
  const changed = [...names].filter(f=>before[f]!==after[f]).sort();
  const outside = changed.filter(f=>!targets.includes(f));
  const uses = new Map(), unresolved = new Set();
  for (const files of before===after ? [before] : [before,after]) for (const [file,body] of Object.entries(files)) {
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
