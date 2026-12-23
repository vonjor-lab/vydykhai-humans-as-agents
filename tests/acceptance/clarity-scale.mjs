// Cost of the host projection only. No inference, network, disk traversal or authorisation.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {performance} from "node:perf_hooks";
import {graph,node} from "../adoption-fixture.mjs";
import {validateMemoryGraph} from "../../scripts/vydykhai.mjs";
import {clarity} from "../../scripts/compose.mjs";
const manifest=JSON.parse(readFileSync(new URL("../../vydykhai.json",import.meta.url)));
const code={"rule.mjs":"export const n=1","view.mjs":"import {n} from './rule.mjs';export const v=n"};
const spec={clarity:true,request:"quotation",targets:["rule.mjs"],scope:Object.keys(code)};
let original;
console.log("extraRecords,graphBytes,assignmentBytes,samples,medianHostMs,p95HostMs");
for(const count of [0,100,1000,5000]){
  const memory=graph(Array.from({length:count},(_,i)=>
    node("MEM-OTHER-"+i,"DECISION","ENT-OTHER","Independent inventory condition "+i)));
  assert.deepEqual(validateMemoryGraph(memory,manifest,{inspectionOnly:true}),[]);
  const times=[];
  for(let i=0;i<22;i++){
    const start=performance.now();
    const r=await clarity(spec,code,memory);
    if(i>0) times.push(performance.now()-start);
    assert.equal(r.status,"PREPARED");
    original??=r.assignment;
    assert.equal(r.assignment,original);
    assert.deepEqual(r.impact.affected,["rule.mjs","view.mjs"]);
    assert.equal(r.refs.length,4);
  }
  times.sort((a,b)=>a-b);
  console.log([count,Buffer.byteLength(memory),Buffer.byteLength(original),times.length,
    times[10].toFixed(2),times[19].toFixed(2)].join(","));
}
