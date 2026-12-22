import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {checkPublicRun} from "../scripts/work-focus.mjs";
const cli=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
function fixture(broken=[]) {
  // The downstream symptom is deliberately shorter and reported first.
  const receivers=[["Parser","X","UI"],["SavedRecords","RawRepresentation","Parser"]];
  const contract=receivers.map(([producer,input,c])=>({producer,input,signal:"read",source:"accepted",
    given:"old",control:"empty",expected:{[c]:c==="UI"?"locked":"unknown"},absent:{[c]:"none"}}));
  const observations=receivers.flatMap(([producer,input,consumer],i)=>["old","empty"].map(given=>({
    revision:"r2",producer,input,consumer,signal:"read",given,evidence:"run2",
    actual:given==="empty"?"none":broken.includes(consumer)?"lost":contract[i].expected[consumer]})));
  return {revision:"r2",receivers,contract,observations};
}

test("Next checks the upstream legacy reader before the shorter UI symptom",async()=>{
  for (const broken of [["UI","Parser"],["Parser"],["UI"],[]]) {
    const input=fixture(broken);
    const report=await checkPublicRun(input);
    assert.equal(report.status,broken.length?"DIFFERENCE":"OBSERVED");
    if (broken.length) assert.equal(JSON.parse(report.checks[0].check).consumer,broken.at(-1));
    assert.equal(report.checksRun,4);
    assert.equal(report.productAccepted,false);
    const result=spawnSync(process.execPath,[cli,"work","--check"],{input:JSON.stringify(input),encoding:"utf8"});
    assert.equal(result.status,broken.length?2:0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),report);
  }
});
test("Next refuses stale, incomplete, duplicate, foreign or cyclic observations",async()=>{
  for(const change of [x=>x.receivers.pop(),x=>x.receivers.push(["Parser","X","Export"]),
      x=>x.observations.pop(),x=>x.observations[0].revision="old",x=>x.observations.push(x.observations[1]),
      x=>x.contract[0].source="",x=>x.observations[1].evidence="",
      x=>{x.receivers[1][0]=x.contract[1].producer="UI";for(const o of x.observations.slice(2))o.producer="UI";}]) {
    const input=fixture(["Parser","UI"]);change(input);
    assert.equal((await checkPublicRun(input)).status,"UNVERIFIED");
  }
});
