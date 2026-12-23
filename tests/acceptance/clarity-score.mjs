// Judge-only worksheet for one historical block. No project data, model or
// network access. The independent reviewer verifies the evidence behind pins.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

const arms=["A","B","X","K"],steps=["L","P","H","G"];
const costs=["ms","input","cached","output","commands","humanMs"];
const checks=["behavior","baseline","handoff","independent","coordination","hygiene"];
const hash=x=>typeof x==="string" && /^[a-f0-9]{64}$/.test(x);
const text=x=>typeof x==="string" && !!x.trim();
const blank=keys=>Object.fromEntries(keys.map(k=>[k,null]));
export function template(){
  return {historical:null,blind:null,cli:null,profile:"Sol Low",graph:null,oracle:null,
    versions:{B:null,X:"de3a852e7afe9b8105495ead6fc86d7238c14fc8",K:null},
    tasks:blank(steps),starts:blank(["L","P"]),
    rows:steps.flatMap((step,i)=>arms.map((_,j)=>({arm:arms[(i+j)%arms.length],step,
      session:null,profile:null,parent:null,result:null,isolated:null,log:null,...blank(checks),...blank(costs)})))};
}

export function score(b){
  assert.ok(text(b.cli) && text(b.profile) && typeof b.historical==="boolean" && b.blind===true);
  assert.ok(hash(b.graph) && hash(b.oracle) && steps.every(s=>hash(b.tasks[s])) && ["L","P"].every(s=>hash(b.starts[s])));
  assert.equal(b.versions.X,template().versions.X);
  for(const a of ["B","X","K"]) assert.match(b.versions[a],/^[a-f0-9]{40}$/);
  assert.notEqual(b.versions.K,b.versions.B);
  assert.notEqual(b.versions.K,b.versions.X);
  assert.equal(b.rows.length,steps.length*arms.length);
  const seen=new Set(),results={};
  for(const a of arms){
    const stages={};
    for(const [i,s] of steps.entries()){
      const r=b.rows.find(x=>x.arm===a && x.step===s);
      assert.ok(r,`missing ${a}${s}`);
      const prev=i>=2?stages[steps[i-1]]:null;
      if(prev && !prev.pass){
        // No subsequent work is allowed on a failed handoff.
        assert.deepEqual(r,template().rows.find(x=>x.arm===a && x.step===s));
        stages[s]={pass:false,notRun:true};
        continue;
      }
      assert.equal(r.parent,prev?.result??b.starts[s]);
      assert.ok(hash(r.log) && hash(r.result) && r.isolated===true && r.profile===b.profile);
      assert.ok(text(r.session) && !seen.has(r.session));
      seen.add(r.session);
      for(const field of checks) assert.equal(typeof r[field],"boolean",field);
      for(const field of costs) assert.ok(Number.isSafeInteger(r[field]) && r[field]>=0,field);
      assert.ok(r.input>=r.cached && r.ms>0);
      const failures=checks.filter(k=>!r[k]);
      stages[s]={pass:!failures.length,failures,result:r.result,ms:r.ms,newTokens:r.input-r.cached+r.output,
        total:r.input+r.output,commands:r.commands,humanMs:r.humanMs};
    }
    const group=names=>{
      const rows=names.map(s=>stages[s]);
      const spent=rows.filter(r=>!r.notRun);
      return {pass:rows.every(r=>r.pass),started:spent.length,
        ...Object.fromEntries(["ms","newTokens","total","commands","humanMs"].map(k=>
          [k,spent.reduce((n,r)=>n+r[k],0)]))};
    };
    results[a]={stages,local:group(["L"]),transfer:group(["H","G"]),chain:group(["P","H","G"])};
  }
  const comparisons={};
  for(const arm of ["A","B","X"]){
    comparisons[arm]={};
    for(const scope of ["local","transfer","chain"]){
      const k=results.K[scope],ref=results[arm][scope];
      comparisons[arm][scope]=k.pass && ref.pass ?
        {msDelta:k.ms-ref.ms,newTokensDelta:k.newTokens-ref.newTokens,
          lowerBoth:k.ms<ref.ms && k.newTokens<ref.newTokens}:null;
    }
  }
  return {historical:b.historical,results,comparisons,adoptionAuthorized:false};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [op]=process.argv.slice(2);
  assert.ok(["template","score"].includes(op));
  console.log(JSON.stringify(op==="template"?template():score(JSON.parse(readFileSync(0,"utf8"))),null,2));
}
