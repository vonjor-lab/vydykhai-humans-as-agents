import test from "node:test";
import assert from "node:assert/strict";
import {planHygiene} from "../scripts/checkpoint-review.mjs";

function resources(){
  const digest="1".repeat(64), backup="archive:backup";
  const inventory=["working","master","copy","draft","donor"].map((id,i)=>({id,resource:"output:"+i,digest}));
  const rows=[...inventory.map(i=>i.resource),backup].map(id=>({id,state:"present",owner:"dev",
    purpose:"lab",evidence:"observed",active:false,unique:false,uses:[],digest,rollback:backup}));
  Object.assign(rows[0],{active:true,uses:[rows[4].id]});
  rows[1].original=true;
  rows[3].unique=true;
  Object.assign(rows[5],{restored:digest,independent:true,restoreEvidence:"read back"});
  const checkpoint={receiptId:"cp",resources:{phase:"run",ids:rows.map(r=>r.id)}};
  const observation={receipt:"cp",phase:"run",rows,evidence:"inventory"};
  return {checkpoint,observation,inventory,run:proposal=>planHygiene(checkpoint,observation,inventory,proposal)};
}
test("A9 inventory keeps one set of names, distinguishes originals and verifies a proposed plan",()=>{
  const {inventory,run,observation}=resources();
  inventory.reverse();
  const {focus}=run();
  assert.deepEqual(focus,[{id:"working",next:"KEEP"},{id:"master",next:"KEEP"},
    {id:"copy",next:"REVIEW_RETIREMENT",source:"master"},{id:"draft",next:"PRESERVE_AND_REVIEW"},
    {id:"donor",next:"KEEP"}]);
  assert.equal(run(focus.toReversed()).executionAuthorized,false);
  for(const patch of [{id:"output:2"},{source:"archive:backup"},{next:"DELETE"},{rollback:"extra"}]){
    const altered=structuredClone(focus);
    Object.assign(altered[2],patch);
    assert.equal(run(altered).status,"HELD");
  }
  assert.equal(run(focus.slice(1)).status,"HELD");
  observation.rows[5].restored="stale";
  assert.equal(run(focus).status,"HELD");
  assert.equal(run().focus[2].next,"VERIFY_RESTORE");
});
test("A9 inventory fails closed on ambiguous, absent or stale identities",()=>{
  for (const patch of [i=>i.pop(),i=>i[1].id=i[0].id,i=>i[1].resource=i[0].resource,i=>i[0].digest="old"]){
    const {inventory,run}=resources();
    patch(inventory);
    assert.equal(run().reason,"RESTORE_INVENTORY");
  }
  const {observation:{rows},run}=resources();
  rows[0].original=true;
  assert.equal(run().focus[2].next,"VERIFY_ORIGINAL");
  rows[0].original=rows[1].original=false;
  assert.equal(run().focus[2].next,"VERIFY_ORIGINAL");
});
