// Judge-only disposable fixture. Real ESM resolution, no downloads or real user data.
// A working author checkout can mask a missing shared runtime in the clean copy.
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,realpathSync,symlinkSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath} from "node:url";
const cli=fileURLToPath(new URL("../../scripts/vydykhai.mjs",import.meta.url));
const root=realpathSync(mkdtempSync(join(tmpdir(),"vdhi-delivery-")));
const pkg="vdhi-fixture-runtime-237";
function install(folder,version) {
  const dir=join(folder,"node_modules",pkg);
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,"package.json"),JSON.stringify({name:pkg,version,exports:"./index.mjs"}));
  writeFileSync(join(dir,"index.mjs"),'export const format=x=>x===undefined?"missing":String(x);');
}
const producer="Runtime",consumer="Renderer",input="Entry",signal="resolve";
const contract=[{producer,input,signal,source:"fixture lock 1.0.0",given:"zero",control:"empty",
  expected:{Renderer:"0"},absent:{Renderer:"missing"}}];
try {
  const declared=join(root,"approved");
  install(declared,"1.0.0");
  for (const [mode,expected] of [["shared","OBSERVED"],["declared-link","OBSERVED"],
      ["sibling","undeclared"],["missing","unavailable"],["incompatible","wrong-version"]]) {
    const home=join(root,mode), base=join(home,"platform"), mod=join(base,"renderer");
    mkdirSync(mod,{recursive:true});
    const origin=mode==="declared-link"?declared:base;
    if (mode==="declared-link") symlinkSync(join(declared,"node_modules"),join(base,"node_modules"),"dir");
    else if (mode!=="missing") install(mode==="sibling"?home:base,mode==="incompatible"?"2.0.0":"1.0.0");
    writeFileSync(join(mod,"entry.mjs"),`
      import {readFileSync,realpathSync} from "node:fs";
      import {fileURLToPath} from "node:url";
      import {dirname} from "node:path";
      const url=import.meta.resolve("${pkg}");
      const location=dirname(realpathSync(fileURLToPath(url)));
      const {format}=await import(url);
      const {version}=JSON.parse(readFileSync(new URL("./package.json",url)));
      console.log(JSON.stringify({location,version,zero:format(0),empty:format()}));
    `);
    const args={cwd:base,env:{HOME:home,PATH:process.env.PATH},encoding:"utf8",timeout:10000};
    const run=spawnSync(process.execPath,["renderer/entry.mjs"],args);
    let issue,values;
    if (run.status!==0) {
      assert.match(run.stderr,/ERR_MODULE_NOT_FOUND/);
      issue="unavailable";
    } else {
      values=JSON.parse(run.stdout);
      assert.equal(values.zero,"0");
      if (values.location!==join(origin,"node_modules",pkg)) issue="undeclared";
      else if (values.version!=="1.0.0") issue="wrong-version";
    }
    const observations=["zero","empty"].map(given=>({producer,input,consumer,signal,given,
      revision:mode,actual:issue??values[given],evidence:"fresh node process"}));
    const r=spawnSync(process.execPath,[cli,"work","--check"],{...args,input:JSON.stringify({
      revision:mode,contract,observations,receivers:[[producer,input,consumer]]})});
    assert.equal(r.status,expected==="OBSERVED"?0:2,r.stderr);
    const result=JSON.parse(r.stdout);
    assert.equal(result.checks?.[0]?.actual??result.status,expected);
    assert.equal(result.productAccepted,false);
    console.log(mode,expected);
  }
} finally {rmSync(root,{recursive:true,force:true});}
