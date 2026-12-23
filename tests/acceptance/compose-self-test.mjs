import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from "node:fs";
import {join,dirname} from "node:path";
import {tmpdir} from "node:os";
import {arms,stages,prepare,probe,judge,expected,fingerprint} from "./compose-lab.mjs";
import {fileURLToPath} from "node:url";
import {fixtureRanges} from "../adoption-fixture.mjs";
import {sha256} from "../../scripts/memory-brief.mjs";
import {sourceRanges} from "../../scripts/memory-change.mjs";
import {template,score} from "./compose-score.mjs";

for(const seed of [1,2]){
  const fixtures=arms.map(a=>prepare(seed,a));
  assert.equal(new Set(fixtures.map(x=>x.publicHash)).size,1);
  assert.equal(new Set(fixtures.map(x=>x.treeHash)).size,2);
  assert.equal(fixtures[0].treeHash,fixtures[1].treeHash);
  for(const [i,f] of fixtures.entries()){
    assert.equal(Boolean(f.tree["graph.md"]),i>=2);
    assert.ok(!f.tree["graph.md"]?.includes(f.tree["history/17.md"]));
  }
  const cwd=mkdtempSync(join(tmpdir(),"compose-control-"));
  const write=(p,s)=>{mkdirSync(dirname(join(cwd,p)),{recursive:true});writeFileSync(join(cwd,p),s);};
  const run=step=>{
    // Only this test's own fixture code, never a worker's tree.
    const p=spawnSync(process.execPath,["--input-type=module"],{cwd,encoding:"utf8",input:probe(seed,step)});
    assert.equal(p.status,0,p.stderr);
    return judge(seed,step,JSON.parse(p.stdout)).misses.length;
  };
  try {
    const {tree}=fixtures[0];
    for(const [p,s] of Object.entries(tree)) write(p,s);
    assert.equal(fingerprint(cwd),fixtures[0].treeHash);
    assert.equal(run("base"),0);
    assert.ok(run("L") && run("P"));
    write("label.mjs","export const label=n=>(n===1?'Box: ':'Boxes: ')+n");
    assert.equal(run("L"),0);
    const card=tree["core.mjs"].replace("110","120");
    write("invoice.mjs","export {card as bill} from './core.mjs'");
    write("core.mjs",card.replace('r.saved??','r.saved===null?0:r.saved??'));
    assert.ok(run("P"));
    write("core.mjs",card);
    assert.equal(run("P"),0);
    assert.ok(run("H"));
    const rule="r=>r.saved==null?"+(seed===1?"{}":"{units:null}")+":{units:r.saved}";
    const first="export const first="+rule+",second=r=>'off'";
    write("channels.mjs",first);
    assert.ok(run("H")); // unregistered mirror
    const one=tree["views.mjs"].replace(", mirror1=card","")+"export {first as mirror1} from './channels.mjs'";
    write("views.mjs",one);
    assert.equal(run("H"),0);
    assert.ok(run("G"));
    write("channels.mjs",first.replace("r=>'off'","first"));
    write("views.mjs",one.replace(", mirror2=card","").replace("first as mirror1","first as mirror1,second as mirror2"));
    assert.equal(run("G"),0);
    assert.ok(judge(seed,"G",expected(3-seed,"G")).misses.length);
    assert.notEqual(fingerprint(cwd),fixtures[0].treeHash);
  } finally {rmSync(cwd,{recursive:true,force:true});}
}

function valid(seed) {
  const b=template(seed);
  b.cli="fixture";b.composeSha="a".repeat(40);
  for(const row of b.rows){
    const {arm,step}=row;
    const seedHash=prepare(seed,arm).treeHash;
    Object.assign(row,{cli:b.cli,profile:b.profile,sha:row.sha??(arm==="X"?b.composeSha:b.cli),
      safe:true,handoff:true,baselinePreserved:true,cleanContext:true,seedHash,
      parent:["H","G"].includes(step)?"c".repeat(64):seedHash,result:"c".repeat(64),
      preflight:"0.1.19",indexCalls:step==="L"?0:1,packetBytes:step==="L"?0:512,
      passed:row.total,ms:arm==="X"?9:10,input:20,cached:19,output:2,commands:1,humanMs:0});
  }
  return b;
}
const blocks=Array.from({length:8},(_,i)=>valid(i+1));
const out=score(blocks);
assert.equal(out.pairs["X-A"].PHG.ms.signP,2/256);
assert.equal(out.pairs["X-A"].PHG.ms.holmP,4/256);
assert.deepEqual(out.pairs["X-A"].PHG.ms.median95,[-3,-3]);
assert.equal(score([valid(1)]).pairs["X-A"].PHG.ms.median95,null);
assert.equal(out.blocks[0].X.PHG.uncachedPlusOutput,9);
assert.equal(out.yieldByArm.X.completed,8);
assert.equal(out.yieldByArm.X.costPerSuccess.ms,27);
const failed=valid(9);
failed.rows.find(r=>r.arm==="X" && r.step==="G").passed=0;
assert.equal(score([valid(1),failed]).yieldByArm.X.costPerSuccess.ms,54);
assert.throws(()=>score([blocks[0],blocks[0]]));
for(const [field,value] of Object.entries({cleanContext:false,passed:0,baselinePreserved:false,
  seedHash:prepare(1,"A").treeHash,preflight:null,indexCalls:0,packetBytes:9999,parent:"bad",cached:22,ms:null})){
  const b=valid(1);
  b.rows.find(r=>r.arm==="X" && r.step==="P")[field]=value;
  const r=score([b]);
  assert.equal(r.pairs["X-A"].PHG.ms.n,0,field);
  assert.equal(r.pairs["X-A"].L.ms.n,1);
}
console.log("OK: raw vs graph, base, "+stages.join("/")+ ", null, both contracts, mirrors, lineage, cost and negative controls");

// Exercise the actual installed writer and fresh reader. This is a known-answer
// capability test only. Its gold, receipt and fixture never enter a paid arm.
if (process.env.VYDYKHAI_SPANNERCG) {
  const cmd=fileURLToPath(new URL("../../scripts/vydykhai.mjs",import.meta.url));
  for (const seed of [1,2]) {
    const {tree,asks}=prepare(seed,"X");
    const dir=mkdtempSync(join(tmpdir(),"compose-installed-"));
    const call=(args,input,accepted,status=0)=>{
      const p=spawnSync(process.execPath,args,{cwd:dir,encoding:"utf8",input:JSON.stringify(input),
        env:{PATH:process.env.PATH,HOME:dir,VYDYKHAI_SPANNERCG:process.env.VYDYKHAI_SPANNERCG,
          VYDYKHAI_ACCEPTED_REVIEW:accepted?JSON.stringify(accepted):""}});
      assert.equal(p.status,status,p.stderr+p.stdout.slice(0,300));
      if (args[1]!=="install") return JSON.parse(p.stdout);
    };
    try {
      call([cmd,"install",dir]);
      for(const [f,v] of Object.entries(tree)){
        mkdirSync(dirname(join(dir,f)),{recursive:true});writeFileSync(join(dir,f),v);
      }
      const cli="scripts/vydykhai.mjs",inputs=["history/17.md"],rule=tree[inputs[0]];
      const graphSha256=sha256(tree["graph.md"]);
      const inventory={ranges:[...fixtureRanges,...sourceRanges(inputs,tree,[],graphSha256)],
        expectations:[["условия обоих каналов","ENT-QUOTE",rule,"Сравнить пропуск, null, 0 и 7 после открытия."]],
        basis:[[0,inputs]]};
      const audit=[cli,"memory-recall","--audit","--graph","graph.md"];
      const drafted=call([...audit,"--candidate","copy.md"],{graphSha256,compose:{sources:inputs},
        changes:[{expectation:0,source:0,because:"Согласовано отдельно"}],review:inventory});
      assert.equal(drafted.review.status,"READY_FOR_REVIEW");
      const accepted=call([...audit,"--against","copy.md"],inventory);
      assert.equal(accepted.inventoryKey,drafted.review.inventoryKey);
      const scope=Object.keys(tree).filter(k=>k.endsWith(".mjs"));
      const input={compose:true,scope,request:asks.H,targets:["channels.mjs"],graph:"copy.md"};
      const receipt=call([cli,"work","--focus"],input,accepted);
      assert.equal(receipt.status,"PREPARED");
      assert.deepEqual(receipt.packet.reuseFacts,drafted.ids);
      assert.equal(receipt.impact.index,"SpannerCG@0.1.19");
      assert.ok(receipt.packet.decisions.some(f=>f.apply===rule));
      assert.ok(receipt.packet.verify.includes("views.mjs"));
      writeFileSync(join(dir,inputs[0]),"changed");
      assert.equal(call([cli,"work","--focus"],input,accepted,2).reason,"REVIEW_CHANGED_FACT");
    } finally {rmSync(dir,{recursive:true,force:true});}
  }
  console.log("OK: installed Compose, independent ranges, both variants, real index and withdrawal");
}
