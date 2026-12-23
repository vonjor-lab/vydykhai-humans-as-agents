// Host only. One disposable index per serial session, built exclusively from
// the approved snapshot. No shell, project imports, global install or service.
import {createRequire} from "node:module";
import {mkdtemp, mkdir, writeFile, rm, readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, dirname, isAbsolute} from "node:path";
import {canonicalJson,sha256} from "./memory-brief.mjs";
import {focusWork} from "./work-focus.mjs";
import {knowledge,recheck} from "./memory-review.mjs";

const digest=x=>sha256(canonicalJson(x));
const size=x=>Buffer.byteLength(JSON.stringify(x));
const code=name=>/\.(?:[cm]?[jt]sx?|py)$/.test(name);
const check=value=>{if(!value) throw Error("CHECK_CODE_INDEX");};

// The package directory is trusted host configuration, never a project input.
// The graph is advisory. Retain the old lower bound including removed edges.
export async function openCodeMap(directory) {
  check(isAbsolute(directory));
  const pkg=JSON.parse(await readFile(join(directory,"package.json"),"utf8"));
  check(pkg.name==="@google-cloud/spannercg" && pkg.version==="0.1.19");
  const {CodeGraph}=createRequire(import.meta.url)(join(directory,"dist/index.js"));
  const root=await mkdtemp(join(tmpdir(),"vdhi-map-"));
  let db, previous=new Map(), omitted=[], busy=false, failed=false;
  async function close(){
    try { db?.close(); } finally { failed=true; await rm(root,{recursive:true,force:true}); }
  }
  async function lookup(files,targets,locations,gaps) {
    check(!busy && !failed);
    busy=true;
    try {
      const current=new Map();
      for (const [file,body] of Object.entries(files)) {
        if (!code(file)) continue;
        check(!/[\\:\0]/.test(file) && file.split("/").every(p=>p && !p.startsWith(".") && p!=="node_modules"));
        current.set(file,sha256(body));
      }
      check(current.size && targets.every(f=>current.has(f)));
      const delta=[...new Set([...previous.keys(),...current.keys()])].filter(f=>previous.get(f)!==current.get(f));
      if (delta.length) {
        for (const file of delta) {
          const path=join(root,file);
          if (!current.has(file)) await rm(path);
          else {
            await mkdir(dirname(path),{recursive:true});
            await writeFile(path,files[file],{mode:0o600});
          }
        }
        if (!db) {
          db=await CodeGraph.init(root);
          const r=await db.indexAll();
          check(r.success && !r.filesErrored);
        } else await db.sync({paths:delta});
        const indexed=await db.getFiles();
        check(indexed.every(f=>current.get(f.path)===f.contentHash && !f.errors?.length));
        const known=new Set(indexed.map(f=>f.path));
        omitted=[...current.keys()].filter(f=>!known.has(f));
        previous=current;
      }
      // Index discovery may skip vendor/generated files. Preserve the native
      // scan and mark omissions for the owner. Never report a missing root as local.
      check(!omitted.length || gaps && !targets.some(f=>omitted.includes(f)));
      for (const f of omitted) gaps.add(f);
      const seen=new Set(targets);
      for (const file of seen) {
        for (const user of (await db.getFileDependents(file)).sort()) {
          check(current.has(user));
          seen.add(user);
        }
      }
      // Only a reading order. Never truncate the owner verification set.
      if (locations) for (const file of [...seen].slice(0,4)) {
        const first=(await db.getNodesInFile(file)).filter(n=>
          ["function","class","method","variable","constant"].includes(n.kind) &&
          /^[a-zA-Z_$][\w$]{0,63}$/.test(n.name)).sort((a,b)=>a.startLine-b.startLine)[0];
        if (first) locations.push([file,first.startLine,first.name]);
      }
      return [...seen].filter(f=>!targets.includes(f));
    } catch (error) { failed=true; throw error; }
    finally { busy=false; }
  }
  return {lookup,close};
}

// One owner result. Only packet travels to the worker. An optional index may
// add leads, never grant permission, override a hold or remove a receiver.
export async function compose(input,files,graph,before=files,{map,accepted,read}={}) {
  let route;
  const r=focusWork(input,files,graph,before,x=>{route=x;});
  const {impact,focus}=r;
  const hold=reason=>({status:"HELD",reason,impact,executionAuthorized:false,productAccepted:false});
  if (!focus) return r;
  if (!Array.isArray(input.scope) || !input.scope.length || impact.gap) return hold(impact.gap || "CONFIRM_SCOPE");
  if (graph!==undefined && accepted) {
    const facts=await recheck(route,graph,accepted,read);
    if (facts.invalidReview || facts.changed) return hold(facts.changed?"REVIEW_CHANGED_FACT":"RESTORE_ACCEPTED_REVIEW");
    if (facts.reuseFacts) focus.reuseFacts=facts.reuseFacts;
  }
  const {targets,request,...packet}=focus;
  const consumers=impact.affected.filter(f=>!targets.includes(f));
  const extra=new Set(impact.review);
  impact.index="OFF";
  const locations=[];
  if (map) {
    try {
      const found=new Set(),gaps=new Set();
      for (const snapshot of new Set([before,files])) {
        const roots=targets.filter(f=>Object.hasOwn(snapshot,f));
        if (roots.length) for (const f of await map.lookup(snapshot,roots,snapshot===files ? locations : undefined,gaps)) found.add(f);
      }
      for (const f of found) if (!impact.affected.includes(f)) extra.add(f);
      impact.index="SpannerCG@0.1.19";
      impact.indexHits=found.size;
      if (gaps.size) impact.indexOmissions=[...gaps].sort();
      impact.review=[...extra].sort();
    } catch { impact.index="UNAVAILABLE"; }
  }
  impact.snapshot=digest([before,files,graph??null,targets]);
  if (impact.index==="UNAVAILABLE") return hold("CHECK_CODE_INDEX");
  if (impact.unresolved.length || impact.indexOmissions) {
    // The full approved scope may include other branches. Keep uncertainty
    // with the owner and never dispatch a direct task on incomplete evidence.
    if (!consumers.length && !extra.size || targets.some(f=>impact.unresolved.includes(f)))
      return hold("RESOLVE_IMPORTS");
    packet.ownerReview={unresolvedImports:impact.unresolved.length,indexOmissions:impact.indexOmissions?.length??0};
  }
  if (extra.size) packet.review=extra.size>8 ? {count:extra.size,first:[...extra].sort().slice(0,3),see:"owner"} : [...extra].sort();
  if (route) {
    const view=knowledge(route);
    if (view.status!=="RECALL_CANDIDATE") return hold(view.next || "CHECK_RULES");
    if (!packet.decisions) {
      if (view.decisions) packet.decisions=view.decisions;
      else Object.assign(packet,{fields:view.fields,rows:view.rows,details:view.details});
    }
    packet.from=view.roots;
    if (route.impact?.preserve) packet.preserve=route.impact.preserve;
    if (route.impact?.reuse) packet.reuse=route.impact.reuse;
  }
  if (!consumers.length && !extra.size && !Object.keys(packet).length && !graph && input.local===true)
    return {...r,status:"DIRECT",focus:undefined};
  if (!graph && !consumers.length && !extra.size) return hold("CONFIRM_LOCAL_BOUNDARY");
  if (locations.length && size({...packet,read:locations})<=4096) packet.read=locations;
  if (size(packet)>4096) return hold("SPLIT_WITHOUT_DROPPING_CONSTRAINTS");
  return {...r,status:"PREPARED",focus:undefined,packet};
}

export async function prepareCompose(input,files,graph,before,read) {
  let map;
  const directory=process.env.VYDYKHAI_SPANNERCG;
  try {
    const isolated=input.local===true && !graph && !input.contract && !input.outcomes &&
      input.targets?.length===1 && Object.keys(files).length===1 && before===files;
    if (directory && !isolated) {
      try { map=await openCodeMap(directory); }
      catch { return {status:"HELD",reason:"CHECK_CODE_INDEX",executionAuthorized:false,productAccepted:false}; }
    }
    return await compose(input,files,graph,before,{map,accepted:process.env.VYDYKHAI_ACCEPTED_REVIEW,read});
  } finally { await map?.close(); }
}
