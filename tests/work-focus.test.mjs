import test from "node:test";
import assert from "node:assert/strict";
import {fileURLToPath} from "node:url";
import {mkdtemp,writeFile,rm,symlink} from "node:fs/promises";
import path from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {focusWork,readScope} from "../scripts/work-focus.mjs";

const request = "Keep the user's choice. Preserve other views.";
const input = {request,targets:["rule.ts"]};
test("A8 installed work preserves the exact request, needs no preparer and reads only approved sources",async t=>{
  const dir = await mkdtemp(path.join(tmpdir(),"ordinary-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url));
  const run = (file,args,data)=> {
    const r = spawnSync(process.execPath,[file,...args],{cwd:dir,input:JSON.stringify(data),encoding:"utf8"});
    assert.equal(r.status,0,r.stderr);
    return r.stdout;
  };
  run(cli,["install",dir]);
  await writeFile(path.join(dir,"rule.ts"),"const privateText = 99");
  const raw = run("scripts/vydykhai.mjs",["work","--focus"],input);
  assert.equal(JSON.parse(raw).focus.request,request);
  assert.equal(JSON.parse(raw).productAccepted,false);
  assert.ok(!raw.includes("privateText"));
  await symlink("rule.ts",path.join(dir,"alias.ts"));
  await assert.rejects(readScope(["alias.ts"],dir),/INDIRECT/);
  await assert.rejects(readScope(["../outside"],dir),/SCOPE/);
  assert.throws(()=>focusWork(input,{}),/TARGETS/);
});
