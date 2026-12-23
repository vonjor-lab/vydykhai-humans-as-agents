// Judge only. A complete block contains one isolated L and a fresh P -> H -> G
// per arm. Costs are whole-chain. A failed stage cannot be a speed win.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {arms,stages,prepare,expected} from "./compose-lab.mjs";

const withIndex=a=>["S","MS","X"].includes(a);
const measured=["ms","input","cached","output","commands","humanMs"];
const metrics=["ms","totalTokens","uncachedPlusOutput","commands","humanMs"];
const ok=x=>Number.isSafeInteger(x)&&x>=0;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const pins={C:"5773195eca3b73a0b5fbbf0e92c9275bc5741c1b"};
const digest=x=>typeof x==="string" && /^[0-9a-f]{64}$/.test(x);
export function template(seed) {
  const rows=[];
  for(const [j,step] of stages.entries()){
    const k=(seed+j)%arms.length;
    const order=[...arms.slice(k),...arms.slice(0,k)];
    if(Math.floor((seed-1)/arms.length)%2) order.reverse();
    for(const arm of order) rows.push({step,arm,seedHash:null,
      total:expected(seed,step).length,stoppedBeforeStart:false,passed:null,profile:null,cli:null,sha:pins[arm]??null,
      cleanContext:null,safe:null,baselinePreserved:null,handoff:null,
      parent:null,result:null,preflight:null,indexCalls:null,commands:null,ms:null,
      input:null,cached:null,output:null,humanMs:null,archiveReads:null,packetBytes:null});
  }
  return {seed,profile:"Sol Low",cli:null,composeSha:null,rows};
}
export function block(b) {
  const plan=template(b.seed);
  assert.ok(typeof b.cli==="string" && b.cli.trim() && typeof b.profile==="string" && b.profile.trim() && /^[0-9a-f]{40}$/.test(b.composeSha) && b.rows.length===plan.rows.length);
  const chain={};
  for(const [i,r] of b.rows.entries()){
    const p=plan.rows[i],a=p.arm,s=p.step;
    for(const k of ["step","arm","total"]) assert.equal(r[k],p[k],k+" "+a+s);
    const prev=s==="H"?"P":s==="G"?"H":null;
    const group=chain[a]??={};
    const complete=measured.every(k=>ok(r[k])) && r.cached<=r.input && r.ms>0 && r.output>0;
    const valid=r.stoppedBeforeStart===false && r.profile===b.profile && r.cli===b.cli && r.sha===(pins[a]??(a==="X"?b.composeSha:b.cli)) &&
      r.cleanContext===true && r.seedHash===prepare(b.seed,a).treeHash && digest(r.result) &&
      (prev ? group[prev].accepted && group[prev].result===r.parent : r.parent===r.seedHash) &&
      (!withIndex(a) || (r.preflight==="0.1.19" && ok(r.indexCalls) &&
        (a!=="X" || (s==="L"?r.indexCalls===0:r.indexCalls>0)))) &&
      (a!=="X" || (ok(r.packetBytes) && (s==="L"?r.packetBytes===0:r.packetBytes>0 && r.packetBytes<=4096)));
    const accepted=Boolean(valid && r.passed===p.total && r.safe===true && r.baselinePreserved===true && r.handoff===true);
    group[s]={...r,valid:Boolean(valid),accepted,complete,totalTokens:complete?r.input+r.output:null,
      uncachedPlusOutput:complete?r.input-r.cached+r.output:null};
  }
  const totals={};
  for(const a of arms) {
    totals[a]={};
    for(const steps of ["L","P","H","G","HG","PHG"]){
      const rows=[...steps].map(s=>chain[a][s]);
      totals[a][steps]={accepted:rows.every(r=>r.accepted),valid:rows.every(r=>r.valid),
        ...Object.fromEntries(metrics.map(k=>[k,rows.every(r=>r.complete)?sum(rows.map(r=>r[k])):null]))};
    }
  }
  return totals;
}
function paired(xs) {
  if(!xs.length) return {n:0};
  xs.sort((a,b)=>a-b);
  const wins=xs.filter(x=>x<0).length,losses=xs.filter(x=>x>0).length;
  const n=wins+losses;
  let p=1,term=1;
  for(let i=1;i<=Math.min(wins,losses);i++){term*=(n-i+1)/i;p+=term;}
  // Distribution-free interval for the median paired difference. For fewer
  // than six independent observations even the full range is too narrow.
  let mass=2**(-xs.length),tail=0,k=0;
  while (tail+mass<=0.025) {
    tail+=mass;
    mass*= (xs.length-k)/(k+1);
    k++;
  }
  return {n:xs.length,wins,losses,ties:xs.length-n,median95:k?[xs[k-1],xs[xs.length-k]]:null,
    medianDelta:(xs[Math.floor(xs.length/2)]+xs[Math.floor((xs.length-1)/2)])/2,
    signP:Math.min(1,2*p*2**(-n))};
}
export function score(input) {
  assert.ok(input.length>0 && input.length<=256 && new Set(input.map(b=>b.seed)).size===input.length);
  for(const k of ["cli","profile","composeSha"]) assert.equal(new Set(input.map(b=>b[k])).size,1,k);
  const blocks=input.map(block),pairs={};
  for(const [x,y] of [["M","A"],["S","A"],["MS","M"],["X","MS"],["X","C"],["X","A"],["X","S"]]){
    const comparison=pairs[x+"-"+y]={};
    for(const s of ["L","P","HG","PHG"]){
      const matched=blocks.filter(b=>[x,y].every(a=>b[a][s].accepted && b[a][s].ms!==null));
      comparison[s]={excluded:blocks.length-matched.length,
        ...Object.fromEntries(metrics.map(k=>[k,paired(matched.map(b=>b[x][s][k]-b[y][s][k]))]))};
    }
  }
  // Keep failed work in the numerator. Missing measurements stay unknown.
  const yieldByArm={};
  for (const a of arms) {
    const completed=blocks.filter(b=>b[a].PHG.accepted).length;
    const costPerSuccess={};
    const spent=blocks.flatMap((b,i)=>["P","H","G"].flatMap(s=>{
      const r=input[i].rows.find(r=>r.arm===a && r.step===s);
      if (r.stoppedBeforeStart===true) {
        assert.ok(!measured.some(k=>r[k]!==null) && r.passed===null);
        return [];
      }
      return [b[a][s]];
    }));
    for (const k of metrics) costPerSuccess[k]=completed && spent.every(r=>r[k]!==null)?
      sum(spent.map(r=>r[k]))/completed:null;
    yieldByArm[a]={completed,blocks:blocks.length,costPerSuccess};
  }
  const primary=pairs["X-A"].PHG;
  const [first,second]=[primary.ms,primary.uncachedPlusOutput].sort((a,b)=>a.signP-b.signP);
  if (!primary.excluded && first.n && second.n) {
    first.holmP=Math.min(1,2*first.signP);
    second.holmP=Math.max(first.holmP,second.signP);
  }
  return {blocks,pairs,yieldByArm};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [op,n]=process.argv.slice(2);
  assert.ok(["template","score"].includes(op));
  console.log(JSON.stringify(op==="template"?template(Number(n)):score(JSON.parse(readFileSync(0,"utf8"))),null,2));
}
