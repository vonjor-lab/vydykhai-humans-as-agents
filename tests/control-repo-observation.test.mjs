import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync, spawnSync} from "node:child_process";
import {mkdtemp, realpath, rm, writeFile, symlink, readFile, readdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {observeRepositoryHealth} from "../scripts/control-repo-observation.mjs";
import {observeBranchBase,observeGitResources} from "../scripts/vydykhai.mjs";

function git(cwd, ...args) {
  return execFileSync("git", args, {cwd, encoding: "utf8", timeout: 2000,
    env: {...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid"}}).trim();
}
async function fixture(t, commit = true) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "repo-observation-")));
  t.after(() => rm(root, {recursive: true, force: true}));
  git(root, "init", "-q", "-b", "main");
  if (commit) {
    await writeFile(path.join(root, "tracked.txt"), "original\n");
    git(root, "add", "tracked.txt"); git(root, "commit", "-qm", "initial");
  }
  return root;
}

test("observes actual refs, repeat-stable facts, canonical paths and changed branch inventory", async t => {
  const root = await fixture(t), sha = git(root, "rev-parse", "HEAD");
  git(root, "update-ref", "refs/remotes/origin/main", sha);
  git(root, "remote", "add", "origin", "https://secret:credential@example.invalid/private");
  const index = await readFile(path.join(root, ".git", "index"));
  const first = await observeRepositoryHealth(root), second = await observeRepositoryHealth(root);
  assert.equal(first.status, "OBSERVED"); assert.equal(first.digest, second.digest);
  assert.equal(first.branchCount, 2); assert.equal(first.worktreeCount, 1); assert.equal(first.dirtyCount, 0);
  assert.deepEqual(first.head, {sha, branch: "refs/heads/main", detached: false, unborn: false});
  assert.deepEqual(first.branches, [{name: "refs/heads/main", sha}, {name: "refs/remotes/origin/main", sha}]);
  assert.equal(first.worktrees[0].path, root);
  assert.equal(JSON.stringify(first).includes("credential"), false);
  assert.deepEqual(await readFile(path.join(root, ".git", "index")), index);
  const alias = `${root}-alias`; await symlink(root, alias); t.after(() => rm(alias, {force: true}));
  assert.equal((await observeRepositoryHealth(alias)).digest, first.digest);
  git(root, "branch", "new-branch");
  const changed = await observeRepositoryHealth(root);
  assert.equal(changed.branchCount, 3); assert.notEqual(changed.digest, first.digest);
  assert.ok(Number.isFinite(Date.parse(changed.observedAt)));
});

test("counts unique dirty entries across real linked worktrees, including renames and unusual paths", async t => {
  const root = await fixture(t), linked = `${root}-linked`;
  t.after(() => rm(linked, {recursive: true, force: true}));
  git(root, "worktree", "add", "-q", "-b", "task", linked);
  git(root, "mv", "tracked.txt", "renamed.txt");
  await writeFile(path.join(root, "renamed.txt"), "changed after rename\n");
  await writeFile(path.join(root, "untracked\nfile.txt"), "private file content\n");
  await writeFile(path.join(linked, "tracked.txt"), "unique linked work\n");
  const result = await observeRepositoryHealth(root);
  assert.equal(result.status, "OBSERVED"); assert.equal(result.worktreeCount, 2);
  assert.equal(result.dirtyCount, 3);
  assert.equal(result.worktrees.find(w => w.path === root).dirtyCount, 2);
  assert.deepEqual(result.worktrees.find(w => w.path === root).dirtyPaths.map(r=>r.path).sort(),["renamed.txt","untracked\nfile.txt"].sort());
  assert.ok(result.worktrees.find(w => w.path === root).dirtyPaths.every(r=>Object.keys(r).every(k=>["path","status","previousPath"].includes(k))));
  assert.equal(result.worktrees.find(w => w.path === linked).dirtyCount, 1);
  assert.equal(result.worktrees.find(w => w.path === linked).branch, "refs/heads/task");
  assert.equal(JSON.stringify(result).includes("private file content"), false);
  assert.equal(result.digest, (await observeRepositoryHealth(root)).digest);
});

test("compares local heads to the explicitly selected shared snapshot, not a local base or upstream guess", async t => {
  const root = await fixture(t), initial = git(root, "rev-parse", "HEAD"), linked = `${root}-linked`;
  t.after(() => rm(linked, {recursive: true, force: true}));
  git(root, "branch", "retained");
  git(root, "worktree", "add", "-qb", "checked-out", linked);
  git(root, "checkout", "-q", "--detach");
  git(root, "commit", "--allow-empty", "-qm", "shared change");
  const base = git(root, "rev-parse", "HEAD");
  git(root, "update-ref", "refs/remotes/origin/main", base);
  git(root, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  git(root, "remote", "add", "origin", "invalid://unavailable");
  git(root, "checkout", "-q", "main");
  git(root, "commit", "--allow-empty", "-qm", "different local main change");
  git(root, "branch", "retained-unmerged");
  const index = await readFile(path.join(root, ".git", "index"));
  const refs = git(root, "show-ref");
  const ordinary = await observeBranchBase(root);
  assert.deepEqual(ordinary.refCounts, {localHeads:4, cachedRemoteHeads:1, symbolicRefs:1, liveRemoteHeads:null});
  assert.deepEqual(ordinary.checkoutCounts, {listedAsCheckedOut:2, notListedAsCheckedOut:2});
  assert.equal(ordinary.comparison.reason, "NO_ACCEPTED_BASE");
  const observed = await observeBranchBase(root, "refs/remotes/origin/main");
  assert.deepEqual(observed.acceptedBase, {selector:"refs/remotes/origin/main", sha:base});
  assert.deepEqual(observed.comparison, {status:"COMPARED", reason:null,
    containsBase:0, missingBaseRefs:["refs/heads/checked-out","refs/heads/main","refs/heads/retained","refs/heads/retained-unmerged"],
    localHeads:{merged:2, notMerged:2, mergedNotListedAsCheckedOut:1, notMergedNotListedAsCheckedOut:1}});
  assert.deepEqual(observed.current, {branch:"refs/heads/main", sha:git(root, "rev-parse", "HEAD"),
    status:"DIVERGED", ahead:1, behind:1});
  const merged = await observeBranchBase(linked, base);
  assert.deepEqual(merged.current, {branch:"refs/heads/checked-out", sha:initial, status:"MERGED", ahead:0, behind:1});
  const original = await observeBranchBase(root, initial);
  assert.equal(original.current.status, "AHEAD");
  assert.equal(original.comparison.containsBase, 4);
  assert.deepEqual(original.comparison.missingBaseRefs, []);
  assert.equal(git(root, "show-ref"), refs);
  assert.deepEqual(await readFile(path.join(root, ".git", "index")), index);
});

test("does not infer ancestry for missing bases, shorthand, detached branches or shallow history", async t => {
  const root = await fixture(t), base = git(root, "rev-parse", "HEAD");
  git(root, "tag", "-am", "Accepted", "accepted");
  assert.equal((await observeBranchBase(root, "refs/tags/accepted")).acceptedBase.sha, base);
  assert.equal((await observeBranchBase(root, "refs/heads/missing")).comparison.reason, "ACCEPTED_BASE_UNRESOLVED");
  for (const selector of ["main", "HEAD", base.slice(0, 12), "refs/heads/main~0"]) {
    assert.equal((await observeBranchBase(root, selector)).comparison.reason, "EXACT_ACCEPTED_BASE_REQUIRED");
  }
  git(root, "checkout", "-q", "--detach");
  const detached = await observeBranchBase(root, base);
  assert.equal(detached.comparison.status, "COMPARED");
  assert.equal(detached.current.status, "UNKNOWN");
  assert.equal(detached.current.reason, "DETACHED_HEAD");
  const shallow = `${root}-shallow`;
  t.after(() => rm(shallow, {recursive:true, force:true}));
  git(root, "clone", "-q", "--depth=1", `file://${root}`, shallow);
  const limited = await observeBranchBase(shallow, base);
  assert.equal(limited.comparison.reason, "SHALLOW_HISTORY");
  assert.equal(limited.current.ahead, null);
  assert.equal(limited.refCounts.localHeads, 1);
  const unborn = await fixture(t, false);
  assert.equal((await observeBranchBase(unborn)).current.sha, null);
});

test("checkout drift with unchanged refs never certifies the old current branch", {skip:process.platform==="win32"}, async t => {
  const root = await fixture(t), base = git(root,"rev-parse","HEAD");
  git(root,"checkout","-qb","other"); git(root,"commit","--allow-empty","-qm","ahead"); git(root,"checkout","-q","main");
  const bin = await mkdtemp(path.join(tmpdir(),"base-drift-"));
  t.after(()=>rm(bin,{recursive:true,force:true}));
  const real = execFileSync("which",["git"],{encoding:"utf8"}).trim();
  await writeFile(path.join(bin,"git"), '#!/bin/sh\ncase " $* " in *" rev-list "*) "'+real+'" -c advice.graftFileDeprecated=false checkout -q other 2>/dev/null || exit 1;; esac\nexec "'+real+'" "$@"\n',{mode:0o700});
  const cli = new URL("../scripts/vydykhai.mjs",import.meta.url).href;
  const code = `import {observeBranchBase,observeGitResources} from ${JSON.stringify(cli)}; console.log(JSON.stringify(await observeBranchBase(process.cwd(),process.argv[1])))`;
  const result = JSON.parse(execFileSync(process.execPath,["--input-type=module","-e",code,base],
    {cwd:root,env:{...process.env,PATH:bin+path.delimiter+process.env.PATH},encoding:"utf8"}));
  assert.equal(git(root,"branch","--show-current"),"other");
  assert.equal(result.comparison.reason,"WORKSPACE_CHANGED");
  assert.equal(result.current.status,"UNKNOWN");
  assert.equal(result.checkoutCounts,null);
});

test("doctor CLI keeps branch evidence separate from kit integrity and renders compact output", async t => {
  const root = await fixture(t), base = git(root, "rev-parse", "HEAD");
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs", import.meta.url));
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], {cwd:root, encoding:"utf8", timeout:10000});
  const installed = run("install", root, "--offline");
  assert.equal(installed.status, 0, installed.stderr);
  const ordinary = run("doctor", root, "--offline");
  assert.equal(ordinary.status, 0, ordinary.stderr);
  assert.match(ordinary.stdout, /cached remote-tracking refs, .*live remote not checked/);
  assert.match(ordinary.stdout, /UNKNOWN \(no base selected/);
  const installedCli = path.join(root, "scripts", "vydykhai.mjs");
  const selected = spawnSync(process.execPath, [installedCli, "doctor", "--offline", "--accepted-base", base, "--json"],
    {cwd:root, encoding:"utf8", timeout:10000});
  assert.equal(selected.status, 0, selected.stderr);
  const report = JSON.parse(selected.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.branchBase.current.status, "MERGED");
  assert.equal(report.branchBase.current.ahead, 0);
  assert.equal(report.branchBase.refCounts.liveRemoteHeads, null);
  assert.equal(report.resourceInventory.status, "NOT_OBSERVED");
  assert.ok(BigInt(report.workspaceSpace.availableBytes) >= 0n);
  const lab = await mkdtemp(path.join(root, "lab-"));
  for (const id of ["baseline","retired-run"]) await writeFile(path.join(lab,id), id);
  const input = {checkpoint:{receiptId:"run-1",resources:{phase:"run",ids:["output:baseline","output:expected"]}},
    resources:{receipt:"run-1",phase:"run",evidence:"scoped store listing",
      rows:(await readdir(lab)).map(id => ({id:"output:"+id,state:"present",evidence:"store listing"}))}};
  const file = path.join(root,"inventory.json");
  const inspect = async () => {
    await writeFile(file,JSON.stringify(input));
    const result = run("doctor",root,"--offline","--input",file,"--json");
    assert.equal(result.status,0,result.stderr);
    const value = JSON.parse(result.stdout);
    assert.equal(value.ok,true,"resource advice is independent of kit integrity");
    return value.resourceInventory;
  };
  assert.deepEqual(await inspect(),{status:"SCOPE_DIFFERS",unexpected:["output:retired-run"],unobserved:["output:expected"],unknown:[]});
  assert.equal(await readFile(path.join(lab,"retired-run"),"utf8"),"retired-run");
  input.checkpoint.resources.ids = input.resources.rows.map(r => r.id);
  input.resources.rows.find(r => r.id === "output:retired-run").state = "unknown";
  assert.deepEqual(await inspect(),{status:"UNKNOWN_STATE",unexpected:[],unobserved:[],unknown:["output:retired-run"]});
  input.resources.receipt="stale";
  assert.deepEqual(await inspect(),{status:"NOT_COMPARED"});
  const unknown = run("doctor", root, "--offline", "--accepted-base", "refs/heads/missing", "--json");
  assert.equal(unknown.status, 0, unknown.stderr);
  assert.equal(JSON.parse(unknown.stdout).branchBase.comparison.status, "UNKNOWN");
  assert.notEqual(run("adoption-plan", root, "--accepted-base", base).status, 0);
});

test("handles unborn and detached HEAD without inventing a committed head", async t => {
  const root = await fixture(t, false);
  const unborn = await observeRepositoryHealth(root);
  assert.equal(unborn.status, "OBSERVED"); assert.equal(unborn.branchCount, 0);
  assert.deepEqual(unborn.head, {sha: null, branch: "refs/heads/main", detached: false, unborn: true});
  assert.equal(unborn.worktrees[0].head, null);
  await writeFile(path.join(root, "first.txt"), "first\n");
  git(root, "add", "first.txt"); git(root, "commit", "-qm", "initial");
  git(root, "checkout", "-q", "--detach");
  const detached = await observeRepositoryHealth(root);
  assert.equal(detached.status, "OBSERVED"); assert.equal(detached.head.detached, true);
  assert.equal(detached.head.branch, null); assert.equal(detached.head.unborn, false);
  assert.equal(detached.worktrees[0].detached, true);
});

test("nonrepositories, invalid paths and files are LIMITED with unknown counts", async t => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "not-repository-")));
  t.after(() => rm(root, {recursive: true, force: true}));
  const file = path.join(root, "file"); await writeFile(file, "not a directory");
  for (const workspace of [root, `${root}/missing`, file, "relative", null, ""]) {
    const result = await observeRepositoryHealth(workspace);
    assert.equal(result.status, "LIMITED"); assert.ok(result.reason);
    assert.equal(result.head, null); assert.equal(result.branchCount, null);
    assert.equal(result.worktreeCount, null); assert.equal(result.dirtyCount, null);
    assert.match(result.digest, /^[a-f0-9]{64}$/);
  }
});

test("unavailable registered worktrees produce LIMITED instead of a clean total", async t => {
  const root = await fixture(t), linked = `${root}-missing`;
  git(root, "worktree", "add", "-q", "-b", "missing", linked);
  await rm(linked, {recursive: true, force: true});
  const result = await observeRepositoryHealth(root);
  assert.equal(result.status, "LIMITED"); assert.equal(result.reason, "WORKTREE_UNAVAILABLE");
  assert.equal(result.head.sha, git(root, "rev-parse", "HEAD"));
  assert.equal(result.branchCount, 2);
  assert.equal(result.worktreeCount, 2);
  assert.equal(result.dirtyCount, null); assert.deepEqual(result.worktrees, []);
});

test("over-limit worktree inventory retains verified counts without scanning dirt", async t => {
  const root = await fixture(t), sha = git(root, "rev-parse", "HEAD");
  const paths = await mkdtemp(path.join(tmpdir(), "repo-observation-linked-"));
  t.after(() => rm(paths, {recursive:true,force:true}));
  for (let i = 0; i < 32; i++)
    git(root, "worktree", "add", "-q", "--detach", path.join(paths, String(i)));
  await writeFile(path.join(root, "large.bin"), Buffer.alloc(2*1024*1024+1));
  const result = await observeRepositoryHealth(root);
  assert.equal(result.status, "LIMITED"); assert.equal(result.reason, "WORKTREE_LIMIT");
  assert.equal(result.head.sha, sha); assert.equal(result.branchCount, 1);
  assert.deepEqual(result.branches, [{name:"refs/heads/main",sha}]);
  assert.equal(result.worktreeCount, 33);
  assert.equal(result.dirtyCount, null); assert.deepEqual(result.worktrees, []);
});

test("oversized branch details retain counts within the observation limit", async t => {
  const root = await fixture(t), sha = git(root, "rev-parse", "HEAD");
  const refs = Array.from({length: 5000}, (_, i) => `${sha} refs/heads/branch-${i}-${"x".repeat(29)}\n`);
  await writeFile(path.join(root, ".git", "packed-refs"), refs.join(""));
  const result = await observeRepositoryHealth(root);
  assert.equal(result.status, "LIMITED"); assert.equal(result.reason, "OBSERVATION_LIMIT");
  assert.equal(result.head.sha, sha); assert.equal(result.branchCount, 5001);
  assert.equal(result.worktreeCount, 1); assert.equal(result.dirtyCount, null);
  assert.deepEqual(result.branches, []);
});

test("type changes are dirty and oversized actual ref output is LIMITED", async t => {
  const root = await fixture(t), sha = git(root, "rev-parse", "HEAD");
  await rm(path.join(root, "tracked.txt"));
  await symlink("target", path.join(root, "tracked.txt"));
  const changed = await observeRepositoryHealth(root);
  assert.equal(changed.status, "OBSERVED"); assert.equal(changed.dirtyCount, 1);
  const refs = Array.from({length: 5000}, (_, i) => `${sha} refs/heads/branch-${i}-${"x".repeat(80)}\n`);
  await writeFile(path.join(root, ".git", "packed-refs"), refs.join(""));
  const limited = await observeRepositoryHealth(root);
  assert.equal(limited.status, "LIMITED"); assert.equal(limited.reason, "OUTPUT_LIMIT");
  assert.equal(limited.branchCount, null); assert.equal(limited.dirtyCount, null);
});

test("dirty bytes and staged-only blob changes invalidate evidence without exposing content",async t=>{
  const root=await fixture(t),file=path.join(root,"tracked.txt");
  await writeFile(file,"first");
  const first=await observeRepositoryHealth(root);
  await writeFile(file,"other");
  const second=await observeRepositoryHealth(root);
  assert.equal(first.dirtyCount,second.dirtyCount);assert.notEqual(first.digest,second.digest);
  git(root,"add","tracked.txt");await writeFile(file,"unchanged working bytes");
  const third=await observeRepositoryHealth(root);
  await writeFile(file,"different staged content");git(root,"add","tracked.txt");
  await writeFile(file,"unchanged working bytes");
  const fourth=await observeRepositoryHealth(root);
  assert.equal(third.worktrees[0].dirtyDigest,fourth.worktrees[0].dirtyDigest);
  assert.notEqual(third.worktrees[0].indexDigest,fourth.worktrees[0].indexDigest);
  assert.notEqual(third.digest,fourth.digest);
  assert.equal(JSON.stringify(fourth).includes("unchanged working bytes"),false);
});
test("oversized dirty content is unknown, not stable evidence from only its count",async t=>{
  const root=await fixture(t);
  await writeFile(path.join(root,"large.bin"),Buffer.alloc(2*1024*1024+1));
  const result=await observeRepositoryHealth(root);
  assert.equal(result.status,"LIMITED");assert.equal(result.reason,"DIRTY_BYTE_LIMIT");
  assert.equal(result.dirtyCount,null);
});

import {resourceBaseline,compareResourceInventory,planHygiene} from "../scripts/checkpoint-review.mjs";

test("one owner comparison detects unreported Git, files and provider changes without mutating them", async t=>{
  const root=await fixture(t), base=git(root,"rev-parse","HEAD");
  const list=()=>observeGitResources(root,base);
  const before={...await list(),"runtime:demo":"v1","runtime:bucket":"a"};
  const branch="local-ref:refs/heads/main", output="output:git/tracked.txt";
  const cp={receiptId:"accept",resources:{phase:"handoff",ids:[branch,output],baseline:resourceBaseline(before)}};
  assert.equal(resourceBaseline(Object.fromEntries(Object.entries(before).reverse())),cp.resources.baseline);
  await writeFile(path.join(root,"tracked.txt"),"accepted\n");
  git(root,"commit","-qam","accepted");
  const observation={receipt:"accept",phase:"handoff",evidence:"owner",rows:cp.resources.ids.map(id=>
    ({id,state:"present",evidence:"git",active:true,owner:"task",purpose:"approved",uses:[]})),
    inventory:{before,after:{...before,...await list()}}};
  const check=()=>compareResourceInventory(cp,observation);
  assert.equal(check().status,"MATCHED_IN_SCOPE");
  git(root,"branch","abandoned");
  await writeFile(path.join(root,"trial.js"),"old alternative\n");
  git(root,"add","trial.js");
  git(root,"commit","-qm","stray");
  const linked=path.join(root,"other");
  git(root,"worktree","add","-q","--detach",linked,base);
  await writeFile(path.join(root,"scratch.txt"),"unique\n");
  await writeFile(path.join(root,".git","info","exclude"),"*.log\n");
  await writeFile(path.join(root,"probe.log"),"run\n");
  observation.inventory.after={...await list(),"runtime:demo":"v1","runtime:leak":"running"};
  assert.equal(check().status,"SCOPE_DIFFERS");
  for (const id of ["local-ref:refs/heads/abandoned","worktree:"+linked,"output:git/trial.js","temp:git/scratch.txt",
    "temp:git/probe.log","runtime:leak","runtime:bucket"]) assert.ok(check().unexpected.includes(id),id);
  assert.ok(!check().unexpected.includes("runtime:demo"));
  assert.equal(planHygiene(cp,observation).status,"HELD");
  assert.equal(await readFile(path.join(root,"scratch.txt"),"utf8"),"unique\n");
  assert.equal(git(root,"rev-parse","abandoned"),git(root,"rev-parse","HEAD^"));
  await assert.rejects(observeGitResources(root,"HEAD"));
  await assert.rejects(observeGitResources(linked,"0".repeat(40)));
});
