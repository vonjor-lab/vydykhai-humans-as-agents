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
const source = /\.(?:[cm]?[jt]sx?|json|py)$/i;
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
export function withReferences(brief, references, targets={}) {
  if (!references) return brief;
  const query=termsOf(brief.request ?? brief.purpose);
  // A published identifier is a stronger lead than shared generic words.
  const symbols=new Set();
  for (const body of Object.values(targets)) {
    for (const [,id] of body.matchAll(/\b(?:function|def|class|const|enum|type)\s+([A-Za-z_]\w{5,})/g))
      if (id.includes("_") || /[a-z][A-Z]/.test(id)) symbols.add(id);
  }
  const hits=[];
  let bytes=0;
  for (const [file,text] of Object.entries(references)) {
    need(safe(file) && typeof text==="string","INVALID_PUBLIC_REFERENCE");
    need((bytes+=Buffer.byteLength(text))<=1024*1024,"SPLIT_PUBLIC_REFERENCES");
    let best;
    for (const [i,line] of text.split(/\r?\n/).entries()) {
      if (line.length>256 || !line.trim()) continue;
      const names=line.match(/[A-Za-z_]\w{5,}/g)??[];
      const score=[...termsOf(line)].filter(t=>t.length>=4 && query.has(t)).length +
        (names.some(id=>symbols.has(id)) ? 3 : 0);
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
      if (memory.checks?.length || memory.contracts?.length) {
        const bound=[...memory.checks,...memory.contracts].map(file=>[file,files[file]??references[file]]);
        impact.candidate=hash([impact.candidate,memory.graphSha256,bound]);
      }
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
  // Relative imports and host-wired calls may reveal tests missing from memory.
  const tests=consumers.filter(f=>/(?:^|\/)(?:tests?\/|test_)|[._](?:test|spec)\./i.test(f));
  if (tests.length) impact.tests=tests;
  if (focus.checks && Array.isArray(focus.verify)) {
    focus.verify=focus.verify.filter(file=>!focus.checks.includes(file));
    if (!focus.verify.length) delete focus.verify;
  }
  if (impact.duplicates) focus.reviewDuplicate=impact.duplicates[0];
  const result={executionAuthorized:false,productAccepted:false,impact};
  if (impact.outside.length) return {...result,status:"HELD",reason:"CHECK_OUTSIDE_CHANGES"};
  if (Buffer.byteLength(JSON.stringify(focus))>4096)
    return {...result,status:"HELD",reason:"SPLIT_WITHOUT_DROPPING_CONSTRAINTS"};
  return {...result,status:"FOCUS",focus:withReferences(focus,references,Object.fromEntries(targets.map(f=>[f,files[f]??before[f]])))};
}

// Named calls catch scripts connected by a host rather than an import.
// Keep uncertain matches separate from authority and from the memory graph.
const codeFile=f=>/\.(?:[cm]?[jt]sx?|py)$/.test(f);
const language=f=>f.endsWith(".py")?"py":"js";
function sourceLinks(files,uses,unresolved) {
  const edge=(from,to)=>{
    if (!uses.has(from)) uses.set(from,new Set());
    uses.get(from).add(to);
  };
  const names=new Map();
  for (const [file,body] of Object.entries(files)) {
    need(safe(file) && typeof body==="string","INVALID_SOURCE_SNAPSHOT");
    if (!codeFile(file)) continue;
    const pattern=file.endsWith(".py") ? /^\s*(?:async\s+)?def\s+([a-zA-Z_]\w{5,})\s*\(/gm :
      /\bfunction\s+([a-zA-Z_]\w{5,})\s*\(/g;
    for (const [,id] of body.matchAll(pattern)) {
      const key=language(file)+":"+id;
      if (!names.has(key)) names.set(key,new Set());
      names.get(key).add(file);
    }
    const resolve=candidates=>{
      const hits=[...candidates].filter(name=>Object.hasOwn(files,name));
      if (hits.length!==1) unresolved.add(file);
      for (const name of hits) if (name!==file) edge(name,file);
    };
    if (file.endsWith(".py")) {
      for (const [,module,member] of body.matchAll(/^\s*(?:from\s+([.\w]+)\s+)?import\s+([.\w]+)/gm)) {
        const name=module??member, dots=name.match(/^\.+/)?.[0].length??0;
        const root=dots?path.posix.join(path.posix.dirname(file),"../".repeat(dots-1)):"";
        const base=path.posix.join(root,name.slice(dots).replaceAll(".","/"));
        const paths=[base+".py",base+"/__init__.py"];
        if (module) paths.push(path.posix.join(base,member+".py"));
        resolve(new Set(paths));
      }
      if (/\b(?:__import__|import_module)\s*\(/.test(body)) unresolved.add(file);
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
      resolve(candidates);
    }
  }
  for (const [file,body] of Object.entries(files)) if (codeFile(file)) {
    for (const [_,id] of body.matchAll(/\b([a-zA-Z_]\w{5,})\s*\(/g)) {
      const found=names.get(language(file)+":"+id);
      if (!found || found.has(file)) continue;
      if (found.size===1) edge(found.values().next().value,file);
      else unresolved.add(file);
    }
  }
  return names;
}

export function inspectChange(before,after,targets) {
  need(unique(targets) && targets.every(safe),"RESTORE_TARGETS");
  const names = new Set([...Object.keys(before),...Object.keys(after)]);
  const changed = [...names].filter(f=>before[f]!==after[f]).sort();
  const outside = changed.filter(f=>!targets.includes(f));
  const uses = new Map(), unresolved = new Set();
  const old=sourceLinks(before,uses,unresolved);
  const current=before===after?old:sourceLinks(after,uses,unresolved);
  const touched = new Set(changed.length ? changed : targets);
  for (const name of touched) for (const user of uses.get(name) ?? []) touched.add(user);
  const affected = [...touched].sort();
  const candidate = hash(affected.map(f=>[f,before[f]??null,after[f]??null]));
  const result={changed,outside,affected,unresolved:[...unresolved].sort(),candidate};
  const duplicates=[];
  for (const [key,set] of current) if (set.size>1 && [...set].some(f=>touched.has(f) && !old.get(key)?.has(f)))
    duplicates.push({symbol:key.slice(3),files:[...set].sort()});
  if (duplicates.length) result.duplicates=duplicates;
  return result;
}
