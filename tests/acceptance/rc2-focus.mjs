// Judge side only. Supply trusted clean source roots or isolated installed kits.
import {graph,node} from "../adoption-fixture.mjs";
import {spawnSync} from "node:child_process";
import {resolve,join} from "node:path";
import {writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";

const roots=process.argv.slice(2).map(p=>resolve(p));
assert.ok(roots.length>=2 && new Set(roots).size===roots.length,"supply distinct kit paths");
const fee=node("MEM-FEE","DECISION","ENT-QUOTE","Add fee",{"Applies / exceptions":"Express only. Exclude pickup."});
const good=graph([fee]), lost=good.replace("ENT-DOWNSTREAM | consumes | ENT-DATA","ENT-DOWNSTREAM | serves | ENT-GOAL");
const many=id=>graph([fee,...Array.from({length:180},(_,i)=>node("MEM-S"+i,"DECISION",id,"other "+i))]);
const outcome={producer:"ENT-QUOTE",input:"ENT-DATA",consumer:"ENT-DOWNSTREAM",signal:"amount",source:"contract",
  given:"zero",expected:"0",control:"empty",absent:"-"};
const known={outcomes:[outcome]};
const lab=mkdtempSync(join(tmpdir(),"vdhi-rc2-"));
try {
  writeFileSync(join(lab,"rule.ts"),"export const fee=1;");
  for(const [kind,g,opt={}] of [
    ["direct"],["scope",good],["real receiver",good,known],["lost receiver",lost,known],
    ["180 other",many("ENT-OTHER")],["180 nearby",many("ENT-QUOTE")],["large",good.replace("Add fee","Я".repeat(2200))],
    ["unknown",good,{request:"nonmatching"}],["contrary",good,{outcomes:[{...outcome,consumer:"ENT-OTHER"}]}],
    ["protected",graph([node("MEM-READ","POINTER","ENT-QUOTE","Owner required",{
      "Protected pointer (POINTER only)":"owner | vault:fake-reader | staging read | check role | receipt:demo | recheck on return"})])]]){
    if(g)writeFileSync(join(lab,"graph.md"),g);
    const input=JSON.stringify({targets:["rule.ts"],request:"quotation",...(g?{graph:"graph.md"}:{}),...opt});
    const outputs=roots.map(dir=>{
      const p=spawnSync(process.execPath,[join(dir,"scripts/vydykhai.mjs"),"work","--focus"],
        {cwd:lab,input,encoding:"utf8",timeout:20000,env:{HOME:lab,TMPDIR:lab,LANG:"C.UTF-8"}});
      assert.ok([0,2].includes(p.status),kind);
      return p.status+"\n"+p.stdout;
    });
    assert.equal(new Set(outputs).size,1,kind);
    const result=JSON.parse(outputs[0].slice(2));
    assert.equal(result.executionAuthorized,false);
    console.log(kind, result.status, result.reason||Buffer.byteLength(JSON.stringify(result.focus)));
  }
} finally {rmSync(lab,{recursive:true,force:true});}
