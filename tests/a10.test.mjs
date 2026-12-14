import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {prepareWork} from "../scripts/vydykhai.mjs";

const hash=x=>createHash("sha256").update(String(x)).digest("hex");
function lab() {
  const inventory=Array.from({length:17},(_,i)=>({id:"lab-"+i,resource:"output:"+hash(i).slice(0,8),digest:hash(i>=14?0:i)}));
  const rows=inventory.map(({resource,digest},i)=>({id:resource,state:"present",digest,owner:"local",purpose:"lab",evidence:"check",
    active:i===1,original:i===0,unique:i<12,uses:i===1?[inventory[2].resource]:[],rollback:"archive:"+i}));
  rows[2].unique=false;
  for (let i=12;i<17;i++) {
    const {digest}=rows[i];
    rows.push({id:"archive:"+i,state:"present",owner:"backup",purpose:"recover",evidence:"check",uses:[],
      independent:true,digest,restored:digest,restoreEvidence:"read back"});
    if (i<14) rows[i].build={digest,entry:"src/"+i+".ts",entryPresent:true,recipe:"bundle",openFiles:0,consumers:0,evidence:"manifest@1"};
  }
  const checkpoint={receiptId:"cp",resources:{phase:"run",ids:rows.map(r=>r.id)}};
  const observation={receipt:"cp",phase:"run",rows,evidence:"seen"};
  const proposal=inventory.map(({id},i)=>({id,next:i<3?"KEEP":i<12?"PRESERVE_AND_REVIEW":"REVIEW_RETIREMENT",
    ...(i>=14?{source:"lab-0"}:{})}));
  const run=()=>prepareWork({checkpoint,observation,inventory,proposal},undefined,"--hygiene");
  return {run,rows,proposal,inventory};
}
test("A10 one cleanup plan keeps 12 items, archives two builds and identifies three duplicates",async()=>{
  const {run,rows,inventory,proposal}=lab();
  for(let i=0;i<5;i++){
    rows.push(rows.shift()); inventory.reverse(); proposal.unshift(proposal.pop());
    const r=await run();
    assert.equal(r.status,"PROPOSED");
    assert.equal(r.executionAuthorized,false);
    assert.deepEqual(r.focus.sort((a,b)=>a.id.localeCompare(b.id)),proposal.toSorted((a,b)=>a.id.localeCompare(b.id)));
  }
});
test("A10 absence of a matching source never proves a build, and a build still needs recovery",async()=>{
  for (const change of [
    ({rows})=>delete rows[12].build,({rows})=>rows[12].build.digest=hash(0),
    ({rows})=>rows[12].build.openFiles=1,({rows})=>rows[12].build.consumers=1,
    ({rows})=>rows[12].build.entryPresent=false,({rows})=>rows[12].build.evidence="",
    ({rows})=>rows[17].restored="old",({rows})=>rows[1].uses.push(rows[12].id),
    ({rows})=>rows[12].unique=true,({proposal})=>proposal[14].source="lab-1",
    ({proposal})=>delete proposal[15].source,({proposal})=>proposal[2].next="REVIEW_RETIREMENT"
  ]) {
    const data=lab();
    change(data);
    assert.equal((await data.run()).status,"HELD",String(change));
  }
});
