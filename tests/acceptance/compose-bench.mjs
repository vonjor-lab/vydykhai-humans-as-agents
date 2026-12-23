// Judge only. In-process read cost, one validated snapshot. No agent or model.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {compose,openCodeMap} from "../../scripts/compose.mjs";
import {validateMemoryGraph} from "../../scripts/vydykhai.mjs";
import {sha256} from "../../scripts/memory-brief.mjs";
import {memoryHealth} from "../../scripts/memory-review.mjs";
import {composeDraft} from "../../scripts/memory-change.mjs";
import {scenario} from "./compose-lab.mjs";
const root=resolve(process.argv[2]), n=Number(process.argv[3]??40);
assert.ok(Number.isInteger(n) && n>=4 && n%4===0);
const git=(...args)=>execFileSync("git",["-C",root,...args],{encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"),"5773195eca3b73a0b5fbbf0e92c9275bc5741c1b");
assert.equal(git("status","--porcelain"),"");
const load=path=>import(pathToFileURL(resolve(root,"scripts",path)));
const {knowledge}=await load("memory-review.mjs"),{deriveMemoryRoute}=await load("memory-route.mjs");
const manifest=JSON.parse(readFileSync(new URL("../../vydykhai.json",import.meta.url)));
const validate=graph=>validateMemoryGraph(graph,manifest,{inspectionOnly:true});
const env=process.env;
const enc=env.COMPOSE_TOKENIZER?createRequire(import.meta.url)(resolve(env.COMPOSE_TOKENIZER)).getEncoding("o200k_base"):null;
const stats=xs=>{
  const sorted=[...xs].sort((a,b)=>a-b);
  return {median:(sorted[Math.floor((xs.length-1)/2)]+sorted[Math.floor(xs.length/2)])/2,p95:sorted[Math.ceil(xs.length*.95)-1]};
};
const started=performance.now(),map=await openCodeMap(env.VYDYKHAI_SPANNERCG);
const openMs=performance.now()-started;
try {
  const calls=[];
  const dense=scenario(1,1000,true);
  assert.deepEqual(validate(dense.memory),[]);
  assert.equal(memoryHealth(dense.memory).findings[0].reason,"RECALL_PACKET_TOO_LARGE");
  const held=await compose({request:"склад",targets:["label.mjs"],scope:["label.mjs"]},
    {"label.mjs":dense.files["label.mjs"]},dense.memory);
  assert.equal(held.status,"HELD");
  assert.ok(!held.packet);
  console.log(JSON.stringify({singleBranch:1000,retrieval:held.status,reason:held.reason}));
  for(const records of [0,100,1000]){
    const {files,memory,asks}=scenario(1,records);
    const code=Object.fromEntries(Object.entries(files).filter(([f])=>f.endsWith(".mjs")));
    assert.deepEqual(validate(memory),[]);
    const rule=files["history/17.md"];
    const draft=await composeDraft(memory,{graphSha256:sha256(memory),compose:{sources:["history/17.md"]},
      changes:[{source:0,about:"ENT-QUOTE",when:"условия каналов",apply:rule,because:"Согласовано отдельно",verify:"Сравнить пропуск, null, 0 и 7 после открытия."}]},validate,async()=>files,[]);
    assert.equal(draft.status,"DRAFT_ONLY",draft.code);
    const graph=draft.candidate;
    const input={request:asks.H,targets:["channels.mjs"],scope:Object.keys(code)};
    const variants={
      C:()=>knowledge(deriveMemoryRoute(graph,input.request,{impact:true})),
      X0:()=>compose(input,code,graph),
      X:()=>compose(input,code,graph,code,{map}),
      S:()=>map.lookup(code,input.targets)
    };
    if (!records) {
      const t=performance.now(),first=await variants.S();
      assert.ok(first.includes("views.mjs"));
      console.log(JSON.stringify({coldIndexAndFirstLookupMs:openMs+performance.now()-t,node:process.version,n,tokenizer:enc?"o200k_base":null}));
    }
    const names=Object.keys(variants);
    const payload={},timings=Object.fromEntries(names.map(k=>[k,[]]));
    for(let i=-4;i<n;i++) for(let j=0;j<4;j++){
      const k=names[(i+4+j)%4],t=performance.now();
      const out=await variants[k]();
      const ms=performance.now()-t;
      if(k.startsWith("X")){
        assert.equal(out.status,"PREPARED",out.reason);
        assert.ok(out.packet.verify.includes("views.mjs"));
        assert.equal(out.impact.index,k==="X"?"SpannerCG@0.1.19":"OFF");
      }
      const raw=JSON.stringify(out.packet??out);
      if(k!=="S") assert.ok(raw.includes(rule.replaceAll('"','\\"')) && raw.includes("MEM-RETURN") && !raw.includes("MEM-STOCK-"),k);
      if(k==="S") assert.ok(out.includes("views.mjs"));
      if(payload[k]) assert.equal(raw,payload[k]); else payload[k]=raw;
      if(i>=0) timings[k].push(ms);
    }
    for(const k of names) {
      const raw=payload[k];
      const row={records,variant:k,graphBytes:Buffer.byteLength(graph),bytes:Buffer.byteLength(raw),
        tokenEstimate:enc?.encode(raw).length??null,...stats(timings[k]),samplesMs:timings[k]};
      calls.push(row);
      console.log(JSON.stringify(row));
    }
  }
  for(const variant of ["C","X0","X","S"])
    assert.equal(new Set(calls.filter(r=>r.variant===variant).map(r=>r.bytes)).size,1);
} finally { await map.close(); }
