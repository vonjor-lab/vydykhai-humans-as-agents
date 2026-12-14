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

import {inspectChange} from "../scripts/work-focus.mjs";
const sources = {"rule.ts":"export const valid=true", "barrel.ts":"export * from './rule.js'",
  "view.tsx":"import {valid} from './barrel'", "unused.ts":"export const unrelated=true"};
test("A8 follows reexports, removed consumers, new branches and cycles without leaking sibling work",()=>{
  const edited = {...sources,"rule.ts":"export const valid=false"};
  const r = focusWork(input,edited,undefined,sources);
  assert.deepEqual(r.focus.verify,["barrel.ts","view.tsx"]);
  assert.deepEqual(r.impact.changed,["rule.ts"]);
  const other = {...edited,"unused.ts":"changed"};
  assert.equal(focusWork(input,other,undefined,sources).status,"HELD");
  const base = {...sources,"unused.ts":"changed"};
  assert.equal(inspectChange(base,other,input.targets).candidate,r.impact.candidate);
  const next = {...edited,"barrel.ts":"","new.ts":"const x=require('./rule')","x.ts":"import(x)"};
  assert.ok(inspectChange(sources,next,input.targets).affected.includes("view.tsx"));
  assert.deepEqual(inspectChange(sources,next,input.targets).unresolved,["x.ts"]);
  assert.equal(inspectChange(sources,{...edited,"rule.ts":"import './view'"},input.targets).affected.length,3);
  assert.ok(inspectChange(edited,{...edited,"new.ts":"import './rule'"},input.targets).outside.includes("new.ts"));
});
