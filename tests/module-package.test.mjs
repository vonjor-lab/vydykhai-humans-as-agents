import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {verifyModulePackage} from "../scripts/module-package.mjs";
import {sha256} from "../scripts/memory-brief.mjs";

const dependency="export default 4";
const ref={path:"releases/b.mjs",sha256:sha256(dependency)};
const moduleAccess={schema:"context.module-access.v1",modules:[
  {id:"a",intent:"create",contractFiles:["a/public.md"],privatePaths:["a"],release:null},
  {id:"b",intent:"consume",contractFiles:["b.md"],privatePaths:["b"],release:{artifact:ref,
    connection:{path:"proof",sha256:"f".repeat(64)}}}
]};
const build="a/build.mjs";
const files={[build]:"import b from 'b';import fs from 'node:fs';process.stdout.write('export default '+(b+Number(fs.readFileSync('n'))))","a/n":"3"};
const consumer="import n from './release.mjs'; if(n!==7) throw Error()";
const run=extra=>verifyModulePackage({moduleAccess,files,build,consumer,releases:{b:dependency},...extra});
test("packaging rejects scattered sources, caches and swapped releases before launch",async()=>{
  for (const path of ["b/private","a/../old","a/node_modules/b/index.js"])
    await assert.rejects(run({files:{...files,[path]:""}}),/MODULE/);
  await assert.rejects(run({releases:{b:"export default 3"}}),/RELEASE_CHANGED/);
});
test("clean build and independent consumer receive different files and only pinned dependencies",
  {skip:process.platform!=="linux" || !existsSync("/usr/bin/bwrap")},async()=>{
    assert.equal((await run()).artifact,sha256("export default 7"));
    await assert.rejects(run({files:{...files,[build]:"import fs from 'node:fs';fs.readFileSync('../check.mjs')"}}),/BUILD_FAILED/);
    await assert.rejects(run({files:{...files,[build]:"const name='../old';await import(name)"}}),/BUILD_FAILED/);
    await assert.rejects(run({files:{...files,[build]:"console.log('invalid javascript')"},consumer:"// empty"}),/CONSUMER_FAILED/);
    await assert.rejects(run({consumer:"import './src/build.mjs'"}),/CONSUMER_FAILED/);
    await assert.rejects(run({consumer:"import 'b/public.mjs'"}),/CONSUMER_FAILED/);
    await assert.rejects(run({files:{...files,"a/n":"4"}}),/CONSUMER_FAILED/);
  });
