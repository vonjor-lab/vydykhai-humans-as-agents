// Read-only assistance for ordinary work. The original request stays intact.
// Candidate checks, authority and acceptance belong to the existing owner.
import path from "node:path";
import {lstat,readFile,readdir,realpath} from "node:fs/promises";
import {canonicalJson,sha256} from "./memory-brief.mjs";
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

export function focusWork({request,targets}, files, graph) {
  need(named(request) && unique(targets) && targets.every(f=>Object.hasOwn(files,f)),"RESTORE_REQUEST_AND_TARGETS");
  const focus = {request,targets};
  if (graph!==undefined) {
    const route = deriveMemoryRoute(graph,request,{impact:true});
    if (route.status!=="RECALL_CANDIDATE") {
      focus.gap = route.reason ?? route.gaps?.[0] ?? "CHECK_GRAPH";
    } else {
      focus.decisions = route.items.map(({id,apply,avoid,verify,source,ownerGate,returnWhen})=>
        ({id,apply,avoid,verify,source,ownerGate,returnWhen}));
      focus.preserve = route.impact.preserve;
      focus.reuse = route.impact.reuse;
    }
  }
  return {status:"FOCUS",executionAuthorized:false,productAccepted:false,focus};
}
