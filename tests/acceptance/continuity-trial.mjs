// Judge only. Exercise the installed path, including cold processes, without a model.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
import {graph,node} from "../adoption-fixture.mjs";

const cwd=mkdtempSync(join(tmpdir(),"vdhi-continuity-"));
const kit="scripts/vydykhai.mjs";
const script=fileURLToPath(new URL("../../"+kit,import.meta.url));
function run(args,input,code=0) {
  const r=spawnSync(process.execPath,args,{cwd,encoding:"utf8",timeout:30000,
    env:{HOME:cwd,TMPDIR:cwd,LANG:"C.UTF-8"},input:input && JSON.stringify(input)});
  assert.equal(r.status,code,r.stderr+" "+r.stdout.slice(0,200));
  if (args[0]===kit) return JSON.parse(r.stdout);
}
try {
  run([script,"install",cwd]);
  const map=(name,code)=>run([kit,"memory-recall","--map","--graph",name,
    "--request","Выгрузите для новой площадки","--target","public/quote.md"],null,code);
  const sizes=new Set();
  for (const repeat of [1,10,100]) {
    const original=graph(Array.from({length:repeat},(_,i)=>
      node("MEM-ARCHIVE-"+i,"DECISION","ENT-OTHER","other "+i)));
    writeFileSync(join(cwd,"history.md"),original);
    const before=map("history.md");
    const facts=["send zero","omit field"];
    for (const [i,apply] of facts.entries()) {
      const file="draft-"+repeat+"-"+i+".md";
      const change={about:"quotation",when:"partner export",apply,because:"accepted contract clause",
        verify:"compare saved zero and absent value",source:["rejected proposal","clause-17"]};
      const start=performance.now();
      const draft=run([kit,"memory-recall","--audit","--graph","history.md","--candidate",file],
        {graphSha256:before.graphSha256,changes:[change]});
      assert.equal(draft.status,"DRAFT_ONLY");
      const written=performance.now();
      const after=map(file);
      const read=performance.now();
      const matches=after.decisions.filter(n=>n.id===draft.ids[0]);
      assert.equal(matches.length,1);
      assert.equal(matches[0].apply,apply);
      assert.equal(matches[0].verify,change.verify);
      assert.equal(after.graphSha256,draft.candidateSha256);
      assert.ok(!JSON.stringify(after).includes(facts[1-i]));
      assert.equal(readFileSync(join(cwd,"history.md"),"utf8"),original);
      const bytes=Buffer.byteLength(JSON.stringify(after));
      assert.ok(bytes<=4096);
      if (!i) sizes.add(bytes);
      console.log(JSON.stringify({repeat,variant:i,graphBytes:Buffer.byteLength(original),
        packetBytes:bytes,writeMs:Math.round(written-start),readMs:Math.round(read-written)}));
    }
  }
  assert.equal(sizes.size,1);
  console.log("Both rules recovered in fresh processes. Model use and adoption remain unverified.");
} finally {rmSync(cwd,{recursive:true,force:true});}
