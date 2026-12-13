import test from "node:test";
import { assignment } from "./assignment-fixture.mjs";
import assert from "node:assert/strict";
import { mkdtemp, cp, readFile, writeFile, rm, readdir, mkdir } from "node:fs/promises";
import { tmpdir, hostname } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { once } from "node:events";
import { acquirePreparationLock, recoverPreparationLock } from "../scripts/context-prepare.mjs";
import { runContextTransition } from "../scripts/context-run.mjs";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { nativeActionCommand, hookEventKey } from "../scripts/context-hook.mjs";
import { classifyGuard, createReturnRoute, evaluateProductionContinuation, readProductionContinuation,
  validateDurableOutbox } from "../scripts/vydykhai.mjs";

const repository = fileURLToPath(new URL("../", import.meta.url));
async function alignedPackage(w, boundaryChange = false, gap = "Independent example N1 rejects the current case-sensitive duplicate comparison.") {
  const pkg = await w.json("package-modular.json"); pkg.schema = "context.package.v3";
  const statements = {
    goal: "Deliver reusable bundles to independent consumers, retaining accepted behavior.",
    invariant: "Public boundaries preserve ownership, permissions and versioned output.",
    gap,
    acceptance: "Verify retained B1/B2 and independent N1 through the public consumer entry."
  };
  await w.put("architecture.md", Object.values(statements).join("\n") + "\n");
  for (const [id, quote] of Object.entries(statements)) pkg.navigation.references.push({ id, quote,
    path: "architecture.md", purpose: id, appliesTo: "task" });
  pkg.alignment = { goalRef: "goal", invariantRefs: ["invariant"], acceptanceRef: "acceptance",
    decisions: [{ moduleId: "buildBundle", boundaryChange, gapRef: "gap", existingRef: "public-contract",
      rationale: "Correct the identified public behavior within the accepted module; no second runtime." }], review: null };
  return pkg;
}

async function reviewPackage(w, pkg, decision = "fit", reviewer = "independent-reviewer") {
  await w.put("package.json", pkg);
  const pending = w.plan(); assert.equal(pending.code, "ALIGNMENT_REVIEW_REQUIRED", JSON.stringify(pending));
  const report = { schema: "context.alignment-review.v1", basisSha256: pending.reviewBasis.basisSha256,
    reviewer, decision, reason: decision === "fit" ? "The scoped boundary change is necessary for the stated consumer obligation." :
      "Existing public mechanisms meet the requested connection; the proposed general protocol has no demonstrated gap." };
  await w.put("alignment-review.json", report);
  pkg.alignment.review = { path: "alignment-review.json", sha256: createHash("sha256").update(await readFile(path.join(w.root, "alignment-review.json"))).digest("hex") };
  await w.put("package.json", pkg); return pkg;
}
async function productPackage(w, boundaryChange = false) {
  const pkg = await alignedPackage(w,boundaryChange);
  pkg.navigation.product = {goalRef:"goal",outcomeRef:"acceptance",planRef:"gap",capabilityRefs:["public-contract"],
    modules:[{id:"buildBundle",owner:"module-owner",ownerContext:"external-module-chat",ownerRef:"public-contract",
      contractRef:"public-contract",route:"assist",authorityRef:"invariant",reason:"Scoped help under retained producer ownership.",
      state:{needed:{status:"YES",referenceId:"goal"},implemented:{status:"YES",referenceId:"public-contract"},
        verified:{status:"UNKNOWN",referenceId:null},available:{status:"NO",referenceId:"gap"}}}]};
  return pkg;
}

test("product route binds owner view, worker readback and actual command acceptance", async t => {
  const w=await workspace(t),pkg=await productPackage(w);
  await w.put("package.json",pkg);
  const plan=w.plan(); assert.equal(plan.status,"PLAN_READY",JSON.stringify(plan));
  assert.deepEqual(plan.ownerView.navigation.product,pkg.navigation.product);
  assert.equal(plan.ownerView.productCoverage,"SOURCE_BOUND_NOT_SEMANTIC_ACCEPTANCE");
  assert.equal(w.confirm().status,"PREPARED");await w.acknowledge();
  const delivered=w.prepare("read","--worker",pkg.task.worker);
  assert.deepEqual(delivered.navigation.product,pkg.navigation.product);
  assert.equal(delivered.productCoverage,plan.ownerView.productCoverage);
  await w.put("candidate.mjs",(await readFile(path.join(w.root,"candidate.mjs"),"utf8")).replace("const key = entry.id;","const key = entry.id.toLowerCase();"));
  const action=w.run("resume");assert.equal(action.status,"ACTION_COMPLETED",JSON.stringify(action));
  assert.equal(action.coverageBasis.product,plan.ownerView.productCoverage);
  assert.equal(w.run("accept").status,"VERIFIED");
});

test("product baseline contract stays pinned while its owned Candidate contract changes",async t=>{
  const w=await workspace(t),pkg=await productPackage(w),contract=await readFile(path.join(w.root,"module-contract.md"),"utf8");
  await w.put("accepted-contract.md",contract);
  pkg.navigation.references.find(r=>r.id==="public-contract").path="accepted-contract.md";
  pkg.navigation.references.push({id:"candidate-contract",path:"module-contract.md",quote:"Public entry: buildBundle(input).",purpose:"Editable owned contract",appliesTo:"task"});
  pkg.module.contractFiles.push("accepted-contract.md");pkg.moduleAccess.modules[0].contractFiles.push("accepted-contract.md");
  pkg.task.candidateFiles.push("module-contract.md");
  await w.put("package.json",pkg);await w.ready();
  await w.put("module-contract.md",contract+"\nDuplicate comparison now ignores case; output spelling remains unchanged.\n");
  await w.put("candidate.mjs",(await readFile(path.join(w.root,"candidate.mjs"),"utf8")).replace("const key = entry.id;","const key = entry.id.toLowerCase();"));
  assert.equal(w.run("resume").status,"ACTION_COMPLETED");
  assert.equal(w.run("accept").status,"VERIFIED");
  await w.put("accepted-contract.md",contract+"\nChanged accepted baseline.\n");
  assert.equal(w.run("preflight").code,"PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
});

test("published 2.1.32 approved supplement survives current confirm read and ack",async t=>{
  const w=await workspace(t),old=path.join(w.root,"published");await mkdir(old);
  const archive=spawnSync("git",["archive","69ad43f52f1a5746fddcf1a425e261abe514e507"],{cwd:repository,maxBuffer:32*1024*1024});
  if(archive.status!==0)return t.skip("Published 2.1.32 Git object unavailable; no fetch performed");
  assert.equal(spawnSync("tar",["-x","-C",old],{input:archive.stdout}).status,0);
  const oldPrepare=(mode,output,...args)=>{
    const r=spawnSync(process.execPath,[path.join(old,"scripts/vydykhai.mjs"),"context-prepare",mode,"--output",output,...args],{cwd:w.root,encoding:"utf8"});
    assert.equal(r.status,0,r.stdout+r.stderr);return JSON.parse(r.stdout);
  };
  assert.equal(oldPrepare("plan","prepared","--input","package-modular.json").status,"PLAN_READY");
  assert.equal(oldPrepare("confirm","prepared","--owner","module-owner","--decision","approved").status,"PREPARED");
  const pin=async name=>({path:name,sha256:createHash("sha256").update(await readFile(path.join(w.root,name))).digest("hex")});
  const pkg=await w.json("package-modular.json");
  pkg.navigation.assignment={...pkg.navigation.assignment,requestId:"continued",phase:"supplement",previous:{plan:await pin("prepared/plan.json"),approval:await pin("prepared/approval.json")}};
  await w.put("supplement.json",pkg);
  assert.equal(oldPrepare("plan","next","--input","supplement.json").status,"PLAN_READY");
  assert.equal(oldPrepare("confirm","next","--owner","module-owner","--decision","approved").status,"PREPARED");
  const current=(mode,...args)=>w.cli("context-prepare",mode,"--output","next",...args);
  assert.equal(current("confirm","--owner","module-owner","--decision","approved").status,"PREPARED");
  assert.equal(current("read","--worker","bundle-worker").status,"DELIVERED");
  await w.put("continued-readback.txt","Retain accepted behavior and the deferred CSV decision; correct duplicate comparison only.");
  assert.equal(current("ack","--worker","bundle-worker","--evidence","continued-readback.txt").status,"ACKNOWLEDGED");
  assert.equal(w.cli("context-run","--input","next/preflight.json").status,"READY");
});

test("product route refuses lost ownership before any action and makes legacy coverage explicit", async t => {
  const w=await workspace(t),pkg=await productPackage(w);
  pkg.navigation.product.modules[0].route="owner";
  await w.put("package.json",pkg);
  assert.equal(w.plan().code,"PRODUCT_OWNER_MISMATCH");
  await assert.rejects(readFile(path.join(w.root,"actions.log")),{code:"ENOENT"});
  delete pkg.navigation.product;await w.put("package.json",pkg);
  assert.equal(w.plan().ownerView.productCoverage,"LEGACY_UNCHECKED");
});

test("product decisions cannot reuse an independent review bound to earlier routing", async t => {
  const w=await workspace(t),pkg=await productPackage(w,true);
  await reviewPackage(w,pkg);
  pkg.navigation.product.modules[0].reason="A changed ownership proposal.";
  await w.put("package.json",pkg);
  assert.equal(w.plan().code,"ALIGNMENT_REVIEW_INVALID");
  await assert.rejects(readFile(path.join(w.root,"actions.log")),{code:"ENOENT"});
});

test("product ownership evidence changing after delivery blocks execution without replay", async t => {
  const w=await workspace(t),pkg=await productPackage(w);
  await w.put("package.json",pkg);await w.ready();
  await w.put("architecture.md","The assignment and plan have changed.\n");
  assert.equal(w.run("resume").code,"PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
  await assert.rejects(readFile(path.join(w.root,"actions.log")),{code:"ENOENT"});
});

test("fresh plans require product alignment; only explicit legacy preparation stays unchecked", async t => {
  const w=await workspace(t);
  assert.equal(w.cli("context-prepare","plan","--input","package.json","--output","modern").code,"PRODUCT_NAVIGATION_REQUIRED");
  const pkg=await productPackage(w);await w.put("package.json",pkg);
  assert.equal(w.cli("context-prepare","plan","--input","package.json","--output","modern").status,"PLAN_READY");
  pkg.schema="context.package.v2";delete pkg.alignment;await w.put("package.json",pkg);
  assert.equal(w.plan().code,"PRODUCT_ALIGNMENT_REQUIRED");
});

test("product ownership cannot be sourced from mutable implementation", async t => {
  const w=await workspace(t),pkg=await productPackage(w);
  pkg.navigation.product.modules[0].ownerRef="owned-code";await w.put("package.json",pkg);
  assert.equal(w.plan().code,"PRODUCT_SOURCE_MUTABLE");
});

for (const [label,mutate] of [
  ["preparer",p=>p.navigation.preparedBy="replacement-preparer"],
  ["constraint",p=>p.navigation.constraints[0].text="Changed task restriction."],
  ["gap",p=>p.navigation.gaps.push({text:"New unresolved qualification",critical:false})],
]) test(`product review invalidates changed ${label}`,async t=>{
  const w=await workspace(t),pkg=await productPackage(w,true);await reviewPackage(w,pkg);
  mutate(pkg);await w.put("package.json",pkg);
  assert.equal(w.plan().code,"ALIGNMENT_REVIEW_INVALID");
});

test("product review excludes an unrelated task citation",async t=>{
  const w=await workspace(t),pkg=await productPackage(w,true);await reviewPackage(w,pkg);
  await w.put("unrelated.md","Optional historical observation.\n");
  pkg.navigation.references.push({id:"unrelated",path:"unrelated.md",quote:"Optional historical observation.",purpose:"background",appliesTo:"task"});
  await w.put("package.json",pkg);assert.equal(w.plan().status,"PLAN_READY");
});

test("product command admission rechecks sources after dispatch authorization",async t=>{
  const w=await workspace(t),pkg=await productPackage(w);await w.put("package.json",pkg);await w.ready();
  const request=await w.json("prepared/resume.json");
  const result=await runContextTransition(request,{dispatch:async (_binding,invoke)=>{
    await w.put("architecture.md","Changed after initial package check.\n");
    return invoke();
  }});
  assert.equal(result.status,"BLOCKED",JSON.stringify(result));
  assert.equal(result.code,"PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
  assert.equal(result.stats.commands,0);
  await assert.rejects(readFile(path.join(w.root,"actions.log")),{code:"ENOENT"});
});

test("documented product example follows the default route without compatibility bypass",async t=>{
  const w=await workspace(t);
  await w.put("package.json",await w.json("package-product.json"));
  const plan=w.cli("context-prepare","plan","--input","package.json","--output","prepared");
  assert.equal(plan.status,"PLAN_READY",JSON.stringify(plan));
  assert.equal(plan.ownerView.productCoverage,"SOURCE_BOUND_NOT_SEMANTIC_ACCEPTANCE");
  assert.equal(w.confirm().status,"PREPARED");await w.acknowledge();
  assert.equal(w.run("preflight").status,"READY");
});
async function workspace(t, selectors = false, installed = false) {
  const root = await mkdtemp(path.join(tmpdir(), "context-preparation-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(path.join(repository, "examples/context-preparation"), root, { recursive: true });
  if (installed) {
    const result = spawnSync(process.execPath, [path.join(repository, "scripts/vydykhai.mjs"), "install", root], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  }
  const json = async name => JSON.parse(await readFile(path.join(root, name), "utf8"));
  const put = (name, value) => writeFile(path.join(root, name), typeof value === "string" ? value : JSON.stringify(value));
  if (selectors) {
    const pkg = await json("package.json");
    pkg.sharedArtifacts = [{ path: "shared.md", startMarker: "<!-- bundle:start -->", endMarker: "<!-- bundle:end -->" }];
    await put("package.json", pkg);
  }
  const cli = (...args) => {
    const result = spawnSync(process.execPath, [path.join(installed ? root : repository, "scripts/vydykhai.mjs"), ...args], { cwd: root, encoding: "utf8" });
    assert.equal(result.signal, null, result.stderr);
    assert.ok(result.stdout.trim(), result.stderr);
    return JSON.parse(result.stdout);
  };
  const prepare = (mode, ...args) => cli("context-prepare", mode, ...(mode === "plan" ? ["--compatibility","legacy"] : []), "--output", "prepared", ...args);
  const run = name => cli("context-run", "--input", `prepared/${name}.json`);
  const plan = () => prepare("plan", "--input", "package.json");
  const confirm = () => prepare("confirm", "--owner", "module-owner", "--decision", "approved");
  const acknowledge = async () => {
    const delivery = prepare("read", "--worker", "bundle-worker");
    assert.equal(delivery.status, "DELIVERED", JSON.stringify(delivery));
    assert.match(delivery.context, /buildBundle/);
    assert.match(delivery.context, /DUPLICATE_ID/);
    assert.match(delivery.context, /case-insensitively/);
    assert.match(delivery.context, /CSV/);
    await put("worker-evidence.txt", "Read buildBundle boundary: retain schema, label normalization, order and count; preserve duplicate rejection; implement case-insensitive comparison without changing spelling; leave CSV deferred for module-owner decision.");
    assert.equal(prepare("ack", "--worker", "bundle-worker", "--evidence", "worker-evidence.txt").status, "ACKNOWLEDGED");
  };
  const ready = async () => { assert.equal(plan().status, "PLAN_READY"); assert.equal(confirm().status, "PREPARED"); await acknowledge(); };
  return { root, json, put, cli, prepare, run, plan, confirm, acknowledge, ready };
}

test("owner plan view retains meaning and provenance without raw acquisition or automatic approval", async t => {
  const w = await workspace(t);
  const pkg = await alignedPackage(w);
  const history = await w.json("sources.json");
  history.events.push({id:"S5",authorKind:"human",body:"No additional change."},
    {id:"S0",authorKind:"human",body:"Compare identifiers case-sensitively."});
  pkg.classifications.push({sourceId:"bundle-history",eventId:"S5",eventDisposition:"no_change",
    assertions:[],reason:"Acknowledgment only."},
    {sourceId:"bundle-history",eventId:"S0",eventDisposition:"assertions",
      assertions:[{...pkg.classifications[3].assertions[0],id:"S0:1",
        quote:"Compare identifiers case-sensitively.",disposition:"superseded",supersededBy:"S4:1",
        reason:"The later explicit correction replaces comparison only."}],
      reason:"Retain supersession history."});
  await w.put("sources.json",history);
  await w.put("package.json", pkg);
  const result = w.plan();
  assert.equal(result.status, "PLAN_READY");
  const view = result.ownerView;
  assert.equal(view.task.id, pkg.task.id);
  assert.equal(view.publicBoundary, pkg.module.publicBoundary);
  assert.match(view.meaning, /CSV/);
  assert.match(view.meaning, /case-insensitively/);
  assert.deepEqual(view.alignment, pkg.alignment);
  assert.deepEqual(view.moduleAccess, pkg.moduleAccess);
  assert.ok(view.navigation.references.some(r => r.id === "invariant"));
  assert.equal(view.coverage, "DECLARED_SOURCES_ONLY_NOT_SEMANTIC_ACCEPTANCE");
  assert.equal(Object.hasOwn(view, "classifications"), false);
  assert.equal(Object.hasOwn(view, "semanticPackage"), false);
  assert.equal(Object.hasOwn(view.task, "action"), false);
  assert.deepEqual(view.sources, (await w.json("prepared/plan.json")).inputFiles);
  assert.match(view.planSha256, /^[a-f0-9]{64}$/);
  assert.equal(view.planSha256, createHash("sha256").update(await readFile(path.join(w.root,"prepared/plan.json"))).digest("hex"));
  assert.equal(view.dispositions.find(d=>d.eventId==="S5").eventDisposition,"no_change");
  const prior=view.dispositions.find(d=>d.eventId==="S0");
  assert.equal(prior.path,"sources.json");
  assert.equal(prior.assertions[0].disposition,"superseded");
  assert.equal(prior.assertions[0].supersededBy,"S4:1");
  assert.equal(prior.assertions[0].sourceRange.start,0);
  assert.equal(prior.assertions[0].sourceRange.end,Buffer.byteLength(history.events.at(-1).body));
  assert.match(prior.assertions[0].sourceRange.sha256,/^[a-f0-9]{64}$/);
  assert.equal((await readdir(path.join(w.root, "prepared"))).includes("approval.json"), false);
  const confirmed=w.confirm();
  assert.equal(confirmed.status,"PREPARED",JSON.stringify(confirmed));
  assert.equal((await w.json("prepared/approval.json")).planSha256,view.planSha256);
  await w.put("architecture.md", "changed accepted rules");
  assert.equal(w.confirm().status, "BLOCKED");
});

test("preparation recovery refuses live owners and missing reconciliation", async t => {
  const w = await workspace(t); assert.equal(w.plan().status, "PLAN_READY");
  const release = await acquirePreparationLock(path.join(w.root, "prepared"));
  try {
    assert.equal(w.plan().code, "PREPARATION_LOCK_HELD");
    assert.equal(w.prepare("recover", "--owner", "module-owner", "--decision", "unknown").code,
      "PREPARATION_RECOVERY_RECONCILIATION_REQUIRED");
    assert.equal(w.prepare("recover", "--owner", "module-owner", "--decision", "reconciled").code,
      "PREPARATION_LOCK_HELD");
  } finally { await release(); }
  assert.equal(w.plan().status, "PLAN_READY");
});

test("preparation recovery archives a killed owner's lock without replay or package mutation", async t => {
  const w = await workspace(t, false, true); assert.equal(w.plan().status, "PLAN_READY");
  const plan = await readFile(path.join(w.root, "prepared/plan.json"));
  const module = new URL("../scripts/context-prepare.mjs", import.meta.url).href;
  const child = spawn(process.execPath, ["--input-type=module", "-e",
    `import {acquirePreparationLock} from ${JSON.stringify(module)}; await acquirePreparationLock(${JSON.stringify(path.join(w.root,"prepared"))}); console.log('locked'); setInterval(()=>{},1000);`], {stdio:["ignore","pipe","pipe"]});
  t.after(() => { if (child.exitCode === null) child.kill("SIGKILL"); });
  await once(child.stdout, "data"); const exit = once(child, "exit"); child.kill("SIGKILL"); await exit;
  const result = w.prepare("recover", "--owner", "module-owner", "--decision", "reconciled");
  assert.equal(result.status, "LOCK_RECOVERED", JSON.stringify(result));
  assert.equal(result.commands, 0); assert.equal(result.replay, false);
  assert.equal(JSON.parse(await readFile(path.join(result.archive, "owner.json"))).pid, child.pid);
  assert.deepEqual(await readFile(path.join(w.root,"prepared/plan.json")), plan);
  assert.equal(w.plan().status, "PLAN_READY");
  assert.equal(w.prepare("recover", "--owner", "module-owner", "--decision", "reconciled").code,
    "PREPARATION_LOCK_UNKNOWN");
});

test("preparation recovery retains legacy ownerless locks as unknown", async t => {
  const w = await workspace(t); assert.equal(w.plan().status, "PLAN_READY");
  await mkdir(path.join(w.root,"prepared/.prepare-lock"));
  assert.equal(w.prepare("recover", "--owner", "module-owner", "--decision", "reconciled").code,
    "PREPARATION_LOCK_UNKNOWN");
  assert.ok((await readdir(path.join(w.root,"prepared"))).includes(".prepare-lock"));
});

test("preparation recovery refuses foreign or corrupt owner records without altering them", async t => {
  const w = await workspace(t); assert.equal(w.plan().status, "PLAN_READY");
  const lock = path.join(w.root,"prepared/.prepare-lock"); await mkdir(lock);
  for (const value of [JSON.stringify({pid:process.pid, host:hostname()+"-foreign", token:"foreign"}), "not-json"]) {
    await writeFile(path.join(lock,"owner.json"), value);
    assert.equal(w.prepare("recover", "--owner", "module-owner", "--decision", "reconciled").code,
      "PREPARATION_LOCK_UNKNOWN");
    assert.equal(await readFile(path.join(lock,"owner.json"),"utf8"), value);
    assert.deepEqual(await readdir(lock), ["owner.json"]);
  }
});

test("delayed recovery cannot put a stale reservation in a replacement owner's lock", async t => {
  const w = await workspace(t); assert.equal(w.plan().status, "PLAN_READY");
  const dir = path.join(w.root, "prepared"), lock = path.join(dir, ".prepare-lock");
  await mkdir(lock);
  const prior = {pid:2147483647, host:hostname(), token:randomUUID()};
  const replacement = {pid:process.pid, host:hostname(), token:randomUUID()};
  await writeFile(path.join(lock, "owner.json"), JSON.stringify(prior));
  let interleaved = false;
  t.mock.method(process, "kill", (pid, signal) => {
    assert.equal(pid, prior.pid); assert.equal(signal, 0);
    if (!interleaved) {
      interleaved = true;
      // A completes after B inspected the old owner, then C acquires its own lock.
      writeFileSync(path.join(w.root, `.prepared.prepare-recovery-${prior.token}.json`), "A reserved");
      renameSync(lock, path.join(w.root, "archived-by-A"));
      mkdirSync(lock); writeFileSync(path.join(lock, "owner.json"), JSON.stringify(replacement));
    }
    throw Object.assign(new Error("dead"), {code:"ESRCH"});
  });
  await assert.rejects(recoverPreparationLock(dir, "owner-B", "reconciled"), /PREPARATION_RECOVERY_HELD/);
  assert.deepEqual(await readdir(lock), ["owner.json"]);
  assert.deepEqual(JSON.parse(await readFile(path.join(lock, "owner.json"))), replacement);
});

test("navigation handoff pins contracts, filters role-local rules and permits Candidate work", async t => {
  const w = await workspace(t), pkg = await w.json("package.json");
  await w.put("navigation-contract.md", "Preserve accepted output.\nPreparation is read-only.\n");
  pkg.module.contractFiles = ["navigation-contract.md"];
  pkg.navigation = { taskId: pkg.task.id, worker: pkg.task.worker, preparedBy: "preparer", outcome: "Preserve output and fix duplicate comparison",
    assignment: { owner: pkg.owner, requestId: "initial", question: "Find relevant contracts and code", phase: "initial", previous: null },
    references: [{ id: "contract", path: "navigation-contract.md", startLine: 1, endLine: 1, quote: "Preserve accepted output.", purpose: "Retained behavior", appliesTo: "task" },
      { id: "code", path: "candidate.mjs", startLine: 1, endLine: 1, quote: "export function buildBundle(input)", purpose: "Implementation boundary", appliesTo: "task" }],
    constraints: [{ text: "Preserve accepted output.", appliesTo: "task", referenceIds: ["contract"] },
      { text: "Preparation is read-only.", appliesTo: "preparation", referenceIds: ["contract"] }], gaps: [] };
  await w.put("package.json", pkg);
  assert.equal(w.plan().status, "PLAN_READY"); assert.equal(w.confirm().status, "PREPARED");
  const delivery = w.prepare("read", "--worker", pkg.task.worker);
  assert.equal(delivery.navigation.constraints.length, 1);
  assert.match(delivery.navigationSha256, /^[0-9a-f]{64}$/);
  await w.acknowledge();
  await w.put("candidate.mjs", (await readFile(path.join(w.root, "candidate.mjs"), "utf8")).replace("const key = entry.id;", "const key = entry.id.toLowerCase();"));
  assert.equal(w.run("resume").status, "ACTION_COMPLETED");
  assert.equal(w.run("accept").status, "VERIFIED");
  await w.put("navigation-contract.md", "Changed critical contract.\n");
  assert.equal(w.run("preflight").code, "PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
});

test("aligned ordinary repair preserves deferred meaning and completes without a new review", async t => {
  const w = await workspace(t), pkg = await alignedPackage(w);
  await w.put("package.json", pkg); await w.ready();
  const delivered = w.prepare("read", "--worker", pkg.task.worker);
  assert.equal(delivered.alignment.coverage, "UNCHANGED_BOUNDARIES_DECLARED");
  assert.equal(delivered.alignment.basis, undefined, "do not duplicate source quotations and module declarations in the handoff");
  assert.match(delivered.context, /CSV/); assert.match(delivered.context, /module-owner/);
  assert.match(delivered.context, /returns to scope/);
  await w.put("candidate.mjs", (await readFile(path.join(w.root, "candidate.mjs"), "utf8")).replace("const key = entry.id;", "const key = entry.id.toLowerCase();"));
  const action = w.run("resume"); assert.equal(action.status, "ACTION_COMPLETED", JSON.stringify(action));
  assert.equal(action.coverageBasis.alignment, "UNCHANGED_BOUNDARIES_DECLARED");
  assert.equal(w.run("accept").status, "VERIFIED");
});

test("unnecessary expansion is rejected before commands, not legitimized by successful helper tests", async t => {
  const w = await workspace(t), pkg = await alignedPackage(w, true);
  await reviewPackage(w, pkg, "change-required");
  assert.equal(w.plan().code, "ALIGNMENT_REVISION_REQUIRED");
  await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
});

test("an evidenced boundary change proceeds with a distinct pinned review and stale evidence blocks resume", async t => {
  const w = await workspace(t), pkg = await alignedPackage(w, true);
  await reviewPackage(w, pkg); await w.ready();
  const delivery = w.prepare("read", "--worker", pkg.task.worker);
  assert.equal(delivery.alignment.coverage, "REVIEW_BOUND");
  assert.equal(w.run("preflight").status, "READY");
  assert.equal(w.run("preflight").status, "READY");
  await w.put("architecture.md", "A changed goal and ownership boundary.\n");
  assert.equal(w.run("resume").code, "PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
  await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
});

test("alignment rejects missing vertical facts, self-review and unexplained module work", async t => {
  const w = await workspace(t);
  for (const mutate of [p => { p.alignment.goalRef = "missing"; },
    p => { p.alignment.decisions[0].gapRef = null; }, p => { p.alignment.acceptanceRef = "owned-code"; },
    p => { p.alignment.decisions = []; }]) {
    const pkg = await alignedPackage(w); mutate(pkg); await w.put("package.json", pkg);
    assert.equal(w.plan().status, "BLOCKED");
  }
  const pkg = await alignedPackage(w, true); await reviewPackage(w, pkg, "fit", pkg.owner);
  assert.equal(w.plan().code, "ALIGNMENT_REVIEW_NOT_INDEPENDENT");
});

test("navigation cannot replace source meaning or silently omit required module contracts", async t => {
  const w = await workspace(t), pkg = await w.json("package.json");
  pkg.module.contractFiles = ["contract.md"];
  pkg.navigation = { taskId: pkg.task.id, worker: pkg.task.worker, preparedBy: "preparer", outcome: "Scoped correction",
    assignment: { owner: pkg.owner, requestId: "initial", question: "Find relevant contracts and code", phase: "initial", previous: null },
    references: [{ id: "code", path: "candidate.mjs", startLine: 1, endLine: 1, quote: "export function", purpose: "Code found", appliesTo: "task" }],
    constraints: [], gaps: [] };
  await w.put("package.json", pkg);
  assert.equal(w.plan().code, "NAVIGATION_CONTRACT_UNREAD");
});

test("consumer connects a fixed release without a producer source tree or implementation in the handoff", async t => {
  const w = await workspace(t), pkg = await w.json("package.json");
  const aligned = await alignedPackage(w, true, "The current consumer does not invoke the accepted bundle release.");
  // Synthetic distributed artifact: no producer repository or maintainer docs are supplied.
  const release = `// PRIVATE_IMPLEMENTATION_NOT_FOR_HANDOFF
export function buildBundle(input) {
  const entries = input.map(e => ({ id: e.id, label: e.label.trim() }));
  const seen = new Set();
  for (const e of entries) { const key = e.id.toLowerCase(); if (seen.has(key)) throw new Error('DUPLICATE_ID'); seen.add(key); }
  entries.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return { schema: 'bundle/v1', entries, count: entries.length };
}\n`;
  await w.put("bundle-release.mjs", release);
  const contract = "Public bundle/v1 contract: buildBundle accepts id/label entries, trims labels, preserves id spelling, sorts by id, returns schema/entries/count, and rejects case-insensitive duplicate ids with DUPLICATE_ID. No state, provider calls or hidden configuration. Connect bundle-release.mjs unchanged.\n";
  await w.put("public-contract.md", contract);
  await w.put("connection-proof.md", "Fixture release accepted for the declared bundle/v1 examples; not a claim of universal input coverage.\n");
  const pin = async name => ({ path: name, sha256: createHash("sha256").update(await readFile(path.join(w.root, name))).digest("hex") });
  pkg.schema = "context.package.v3";
  pkg.moduleAccess = { schema: "context.module-access.v1", modules: [
    { id: "buildBundle", intent: "create", contractFiles: ["public-contract.md"], privatePaths: ["candidate.mjs"], release: null },
    { id: "releasedBundle", intent: "consume", contractFiles: ["public-contract.md"], privatePaths: ["producer"],
      release: { artifact: await pin("bundle-release.mjs"), connection: await pin("connection-proof.md") } }
  ] };
  pkg.module.contractFiles = ["public-contract.md"];
  pkg.dependencies = [{ id: "accepted-producer-release", path: "bundle-release.mjs", scope: pkg.task.scope },
    { id: "accepted-connection", path: "connection-proof.md", scope: pkg.task.scope }];
  pkg.navigation = { taskId: pkg.task.id, worker: pkg.task.worker, preparedBy: "preparer", outcome: "Connect the accepted release without producer changes",
    assignment: { owner: pkg.owner, requestId: "consume", question: "Find public connection instructions only; do not inspect producer internals", phase: "initial", previous: null },
    references: [{ id: "public-contract", path: "public-contract.md", quote: contract.trim(), purpose: "Consumer interface", appliesTo: "task" }],
    constraints: [{ text: "Consume the fixed release; internal development is out of scope.", appliesTo: "task", referenceIds: ["public-contract"] }], gaps: [] };
  pkg.navigation.references.push(...aligned.navigation.references.filter(r => r.path === "architecture.md"));
  pkg.alignment = aligned.alignment;
  pkg.alignment.decisions[0].rationale = "Add only the consumer connection; the fixed producer already provides the required behavior.";
  pkg.alignment.decisions.push({ moduleId: "releasedBundle", boundaryChange: false, gapRef: null,
    existingRef: "public-contract", rationale: "The accepted release is sufficient and stays unchanged." });
  // Reject leakage even when the preparer labels it as its own read-only context.
  for (const forbidden of ["producer/internal.mjs", "bundle-release.mjs"]) {
    const attack = structuredClone(pkg);
    attack.navigation.references.push({ id: "leak", path: forbidden, quote: "PRIVATE", purpose: "Cheap search", appliesTo: "preparation" });
    await w.put("attack.json", attack);
    const blocked = w.cli("context-prepare", "plan", "--compatibility", "legacy", "--input", "attack.json", "--output", "rejected");
    assert.equal(blocked.code, "CONSUMED_MODULE_CONTEXT_FORBIDDEN");
    await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
  }
  await reviewPackage(w, pkg);
  assert.equal(w.plan().status, "PLAN_READY"); assert.equal(w.confirm().status, "PREPARED");
  const delivery = w.prepare("read", "--worker", pkg.task.worker);
  assert.equal(delivery.status, "DELIVERED");
  assert.doesNotMatch(JSON.stringify(delivery), /PRIVATE_IMPLEMENTATION|const seen|toLowerCase/);
  assert.deepEqual(delivery.moduleAccess, pkg.moduleAccess);
  assert.match(delivery.moduleAccessSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual([...new Set(delivery.navigation.references.map(r => r.path))], ["public-contract.md", "architecture.md"]);
  await w.put("worker-evidence.txt", "Read public contract and applicable obligations. Consumer connects the fixed release; no producer edits, private imports or CSV expansion.");
  assert.equal(w.prepare("ack", "--worker", pkg.task.worker, "--evidence", "worker-evidence.txt").status, "ACKNOWLEDGED");
  await w.put("candidate.mjs", "export { buildBundle } from './bundle-release.mjs';\n");
  const resumed = w.run("resume"), accepted = w.run("accept");
  assert.equal(resumed.status, "ACTION_COMPLETED");
  assert.equal(accepted.status, "VERIFIED");
  assert.equal(accepted.coverageBasis.moduleAccess, "DECLARED_BOUNDARIES");
  assert.equal(accepted.coverageBasis.alignment, "REVIEW_BOUND");
  assert.equal(accepted.receipt.productAcceptance, "NOT_ESTABLISHED");
  assert.equal(await readFile(path.join(w.root, "bundle-release.mjs"), "utf8"), release);
  const supplement = structuredClone(pkg);
  supplement.schema = "context.package.v1";
  delete supplement.moduleAccess;
  delete supplement.alignment;
  supplement.navigation.assignment = { owner: pkg.owner, requestId: "downgrade", question: "Additional fact", phase: "supplement",
    previous: { plan: await pin("prepared/plan.json"), approval: await pin("prepared/approval.json") } };
  await w.put("downgrade.json", supplement);
  assert.equal(w.cli("context-prepare", "plan", "--compatibility", "legacy", "--input", "downgrade.json", "--output", "downgrade").code, "MODULE_ACCESS_REBRIEF_REQUIRED");
  assert.equal(w.run("preflight").status, "READY", "a rejected supplement leaves the approved task usable");
  // Arbitrary native actions are not sandboxed; detect a changed release after
  // the action and freeze replay instead of reporting a completed transition.
  await w.put("action.mjs", "import { appendFileSync } from 'node:fs'; appendFileSync('bundle-release.mjs', '// unauthorized tuning\\n');\n");
  const mutated = w.run("resume");
  assert.equal(mutated.code, "MODULE_RELEASE_CHANGED");
  assert.equal(mutated.actionOutcome, "OUTCOME_UNKNOWN");
  assert.equal(mutated.replayRequiresReconciliation, true);
  assert.equal(w.run("preflight").code, "PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
});

test("legacy packets remain executable but cannot report declared module boundaries", async t => {
  const w = await workspace(t); await w.ready();
  const result = w.run("preflight");
  assert.equal(result.status, "READY");
  assert.equal(result.coverageBasis.moduleAccess, "LEGACY_UNCHECKED");
});

test("the shipped modular example reaches retained/new verification on its owned change", async t => {
  const w = await workspace(t);
  await w.put("package.json", await w.json("package-modular.json"));
  await w.ready();
  const candidate = (await readFile(path.join(w.root, "candidate.mjs"), "utf8"))
    .replace("const key = entry.id;", "const key = entry.id.toLowerCase();");
  await w.put("candidate.mjs", candidate);
  assert.equal(w.run("resume").status, "ACTION_COMPLETED");
  const result = w.run("accept");
  assert.equal(result.status, "VERIFIED", JSON.stringify(result));
  assert.equal(result.coverageBasis.moduleAccess, "DECLARED_BOUNDARIES");
  assert.equal(result.receipt.productAcceptance, "NOT_ESTABLISHED");
});

test("reviewed new module completes with no fabricated history and an observed new case", async t => {
  const w = await workspace(t), pkg = await alignedPackage(w, true);
  pkg.moduleAccess.modules[0].intent = "create";
  pkg.module.retainedExampleIds = [];
  await reviewPackage(w, pkg); await w.ready();
  await w.put("candidate.mjs", (await readFile(path.join(w.root, "candidate.mjs"), "utf8"))
    .replace("const key = entry.id;", "const key = entry.id.toLowerCase();"));
  assert.equal(w.run("resume").status, "ACTION_COMPLETED");
  const accepted = w.run("accept");
  assert.equal(accepted.status, "VERIFIED", JSON.stringify(accepted));
  assert.deepEqual(accepted.receipt.observations, [{ id: "N1", observed: { error: "DUPLICATE_ID" } }]);
  assert.deepEqual((await w.json("prepared/module.json")).retainedExampleIds, []);
});

test("unsupported empty history and unbound cases fail before planning or confirmation artifacts", async t => {
  for (const mode of ["legacy", "change", "unrelated-create", "empty-new", "malformed-access", "missing-example", "missing-source"]) {
    const w = await workspace(t), pkg = await w.json(mode === "legacy" ? "package.json" : "package-modular.json");
    pkg.module.retainedExampleIds = [];
    if (mode === "unrelated-create") pkg.moduleAccess.modules.push({ id: "other", intent: "create",
      contractFiles: [...pkg.module.contractFiles], privatePaths: ["other"], release: null });
    if (!["legacy", "change", "unrelated-create"].includes(mode)) pkg.moduleAccess.modules[0].intent = "create";
    if (mode === "empty-new") pkg.module.newExampleIds = [];
    if (mode === "malformed-access") pkg.moduleAccess.modules[0].release = {};
    if (mode === "missing-example") pkg.module.newExampleIds = ["ABSENT"];
    if (mode === "missing-source") {
      const oracle = await w.json("oracle.json");
      oracle.examples.find(e => e.id === "N1").sourceAssertionRefs = ["ABSENT"];
      await w.put("oracle.json", oracle);
    }
    await w.put("package.json", pkg);
    const result = w.plan();
    const code = mode === "malformed-access" ? "MODULE_ACCESS_INVALID" : mode === "missing-example" ? "REQUIRED_EXAMPLE_MISSING" :
      mode === "missing-source" ? "VERIFICATION_SOURCE_MISSING" : "MODULE_EXAMPLES_INVALID";
    assert.equal(result.code, code, JSON.stringify({ mode, result }));
    assert.deepEqual(await readdir(path.join(w.root, "prepared")), []);
    await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
  }
});

test("quote-only handoff is portable across workspaces and excludes the preparer's question", async t => {
  const first = await workspace(t), second = await workspace(t);
  const deliveries = [];
  for (const w of [first, second]) {
    const pkg = await w.json("package.json");
    await w.put("contract.md", "Heading\nKeep accepted output.\n");
    pkg.module.contractFiles = ["contract.md"];
    pkg.navigation = { taskId: pkg.task.id, worker: pkg.task.worker, preparedBy: "preparer", outcome: "Preserve output",
      assignment: { owner: pkg.owner, requestId: "initial", question: "Read-only research: do not implement.", phase: "initial", previous: null },
      references: [{ id: "contract", path: "contract.md", quote: "Keep accepted output.", purpose: "Invariant", appliesTo: "task" }],
      constraints: [], gaps: [] };
    await w.put("package.json", pkg); await w.ready();
    const nav = w.prepare("read", "--worker", pkg.task.worker).navigation;
    assert.equal(nav.references[0].startLine, 2);
    assert.equal(nav.references[0].endLine, 2);
    assert.doesNotMatch(JSON.stringify(nav), /Read-only research|do not implement/);
    deliveries.push(nav);
  }
  assert.notEqual(first.root, second.root);
  assert.deepEqual(deliveries[0], deliveries[1], "no preparer-local absolute path or generated Markdown link");
});

test("nonportable preparer paths block before delivery or action", async t => {
  const w = await workspace(t), pkg = await w.json("package.json");
  for (const sourcePath of [path.join(w.root, "candidate.mjs"), "../candidate.mjs"]) {
    pkg.module.contractFiles = [sourcePath];
    pkg.navigation = { taskId: pkg.task.id, worker: pkg.task.worker, preparedBy: "preparer", outcome: "Scoped correction",
      assignment: { owner: pkg.owner, requestId: "initial", question: "Find relevant sources", phase: "initial", previous: null },
      references: [{ id: "code", path: sourcePath, startLine: 1, endLine: 1, quote: "export function", purpose: "Boundary", appliesTo: "task" }],
      constraints: [], gaps: [] };
    await w.put("package.json", pkg);
    assert.equal(w.plan().code, "PACKAGE_PATH_INVALID");
  }
  await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
});

test("owner supplement retains progress and worker while retiring the old supported action route", async t => {
  const w = await workspace(t); await w.ready();
  const candidate = (await readFile(path.join(w.root, "candidate.mjs"), "utf8"))
    .replace("const key = entry.id;", "const key = entry.id.toLowerCase();");
  await w.put("candidate.mjs", candidate);
  await w.put("consult.txt", "Need the owner-confirmed return boundary; retain current Candidate and task.");
  await w.put("supplement.md", "Retain the current fix and the existing action boundary.\n");
  const pin = async name => ({ path: name, sha256: createHash("sha256").update(await readFile(path.join(w.root, name))).digest("hex") });
  const pkg = await w.json("package.json");
  pkg.module.contractFiles = ["supplement.md"];
  pkg.navigation = { taskId: pkg.task.id, worker: pkg.task.worker, preparedBy: "preparer", outcome: "Complete the same correction",
    assignment: { owner: pkg.owner, requestId: "consult-1", question: "Resolve consult.txt without changing the task", phase: "supplement",
      previous: { plan: await pin("prepared/plan.json"), approval: await pin("prepared/approval.json") } },
    references: [{ id: "contract", path: "supplement.md", startLine: 1, endLine: 1,
      quote: "Retain the current fix", purpose: "Owner-confirmed boundary", appliesTo: "task" }], constraints: [], gaps: [] };
  await w.put("supplement.json", pkg);
  const next = (mode, ...args) => w.cli("context-prepare", mode, "--output", "next", ...args);
  assert.equal(next("plan", "--input", "supplement.json", "--compatibility", "legacy").status, "PLAN_READY");
  assert.equal(next("confirm", "--owner", "foreign", "--decision", "approved").status, "BLOCKED");
  assert.equal(w.run("preflight").status, "READY", "an unapproved supplement cannot retire the accepted route");
  assert.equal(next("confirm", "--owner", pkg.owner, "--decision", "approved").status, "PREPARED");
  assert.equal(next("confirm", "--owner", pkg.owner, "--decision", "approved").status, "PREPARED", "same exact confirmation is idempotent");
  assert.equal(w.run("resume").code, "PACKAGE_SUPERSEDED");
  assert.equal(next("read", "--worker", pkg.task.worker).status, "DELIVERED");
  await w.put("next-readback.txt", "Same correction, same worker, current Candidate retained; supplementary boundary checked.");
  assert.equal(next("ack", "--worker", pkg.task.worker, "--evidence", "next-readback.txt").status, "ACKNOWLEDGED");
  assert.equal(w.cli("context-run", "--input", "next/resume.json").status, "ACTION_COMPLETED");
  assert.equal(w.cli("context-run", "--input", "next/accept.json").status, "VERIFIED");
  assert.equal(await readFile(path.join(w.root, "candidate.mjs"), "utf8"), candidate);
  assert.equal(await readFile(path.join(w.root, "actions.log"), "utf8"), "called\n");
  assert.equal((await w.json("next/plan.json")).semanticPackage.task.worker, pkg.task.worker);
  assert.equal(w.cli("context-prepare", "plan", "--compatibility", "legacy", "--input", "supplement.json", "--output", "sibling").code, "PREPARATION_PARENT_SUPERSEDED");
  const marker = await w.json("prepared/plan.json.superseded.json");
  marker.successorPlan.sha256 = "0".repeat(64); await w.put("prepared/plan.json.superseded.json", marker);
  assert.equal(w.cli("context-run", "--input", "next/resume.json").code, "PREPARATION_PARENT_SUPERSEDED");
});

test("ordinary package reaches action and acceptance after the worker changes Candidate", async t => {
  const w = await workspace(t);
  assert.equal(w.plan().status, "PLAN_READY");
  assert.equal(w.prepare("confirm", "--owner", "foreign", "--decision", "approved").code, "PACKAGE_APPROVAL_REQUIRED");
  assert.equal(w.confirm().status, "PREPARED");
  assert.equal(w.run("awaiting-worker").status, "BLOCKED");
  await w.acknowledge();
  const taskBeforeRepair = await readFile(path.join(w.root, "prepared/task.json"), "utf8");
  const failedCheck = w.run("accept");
  assert.equal(failedCheck.status, "BLOCKED", "a check verdict is not the task's stop decision");
  assert.equal(failedCheck.code, "BEHAVIOR_MISMATCH", "unfixed Candidate must fail N1");
  assert.equal(failedCheck.stats.verificationCommands, 1);
  assert.equal(failedCheck.stats.dependentCommands, 0);
  assert.equal(failedCheck.actionOutcome, "OUTCOME_UNKNOWN", "the verifier ran; its failure cannot certify absent side effects");
  assert.equal(failedCheck.replayRequiresReconciliation, true);
  await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
  assert.equal(failedCheck.returnSync, undefined, "a failed local check is not a terminal task return");
  const before = await readFile(path.join(w.root, "candidate.mjs"), "utf8");
  await w.put("candidate.mjs", before.replace("const key = entry.id;", "const key = entry.id.toLowerCase();"));
  assert.ok(!(await w.json("prepared/plan.json")).inputFiles.some(r => r.path === "candidate.mjs"));
  const preflight = w.run("preflight");
  assert.equal(preflight.status, "READY", JSON.stringify(preflight));
  const resumed = w.run("resume");
  assert.equal(resumed.status, "ACTION_COMPLETED", JSON.stringify(resumed));
  assert.equal(await readFile(path.join(w.root, "actions.log"), "utf8"), "called\n");
  const accepted = w.run("accept");
  assert.equal(accepted.status, "VERIFIED", JSON.stringify(accepted));
  assert.equal(await readFile(path.join(w.root, "prepared/task.json"), "utf8"), taskBeforeRepair,
    "local corrective work retains the same accepted task and authority");
  assert.equal(w.plan().status, "PLAN_READY", "Candidate edits must not stale preparation");
});

test("unrelated shared section changes preserve preparation and worker delivery", async t => {
  const w = await workspace(t, true); await w.ready();
  const body = await readFile(path.join(w.root, "shared.md"), "utf8");
  await w.put("shared.md", body.replace("Unrelated module has", "A changed unrelated module has"));
  assert.equal(w.run("preflight").status, "READY");
  assert.equal(w.prepare("read", "--worker", "bundle-worker").status, "DELIVERED");
});

test("selected shared section changes block prepared task", async t => {
  const w = await workspace(t, true); await w.ready();
  await w.put("shared.md", (await readFile(path.join(w.root, "shared.md"), "utf8")).replace("Accepted boundary:", "Changed boundary:"));
  assert.equal(w.run("preflight").code, "PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
  assert.equal(w.prepare("read", "--worker", "bundle-worker").code, "PACKAGE_PLAN_STALE");
});

test("installed caller rejects stale contract and missing shared readback without losing retained work", async t => {
  const w = await workspace(t, false, true), pkg = await w.json("package-modular.json");
  pkg.sharedArtifacts = [{ path: "shared.md", startMarker: "<!-- bundle:start -->", endMarker: "<!-- bundle:end -->" }];
  await w.put("package.json", pkg);
  await w.ready();
  const kit = w.cli("adoption-plan", "--json");
  assert.equal(kit.activeUse, "UNPROVEN_BY_INSTALLER");
  const candidate = (await readFile(path.join(w.root, "candidate.mjs"), "utf8"))
    .replace("const key = entry.id;", "const key = entry.id.toLowerCase();");
  await w.put("candidate.mjs", candidate);
  assert.equal(w.run("accept").status, "VERIFIED");
  const task = await readFile(path.join(w.root, "prepared/task.json"), "utf8");
  const contract = await readFile(path.join(w.root, "module-contract.md"), "utf8");
  const shared = await readFile(path.join(w.root, "shared.md"), "utf8");

  await w.put("module-contract.md", contract + "\nA later accepted public revision is now selected.\n");
  for (const operation of ["preflight", "resume", "accept"]) {
    const result = w.run(operation);
    assert.equal(result.code, "PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
    assert.equal(result.stats.commands, 0);
  }
  assert.equal(w.cli("adoption-plan", "--json").target.bundleSha256, kit.target.bundleSha256);
  await w.put("module-contract.md", contract);

  await rm(path.join(w.root, "shared.md"));
  const missing = w.run("preflight");
  assert.notEqual(missing.status, "READY");
  assert.equal(missing.stats.commands, 0);
  // Exact fixture bytes are an available immutable recovery source, not inferred loss.
  await w.put("shared.md", shared.replace("Unrelated module has", "A changed unrelated module has"));
  for (let retry = 0; retry < 2; retry++) assert.equal(w.run("preflight").status, "READY");
  assert.equal(await readFile(path.join(w.root, "candidate.mjs"), "utf8"), candidate);
  assert.equal(await readFile(path.join(w.root, "prepared/task.json"), "utf8"), task);
  await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
});

test("multiple selected sections in one file retain each root binding", async t => {
  const w = await workspace(t, true), pkg = await w.json("package.json");
  pkg.sharedArtifacts.push({ path: "shared.md", startMarker: "<!-- unrelated:start -->", endMarker: "<!-- unrelated:end -->" });
  await w.put("package.json", pkg); await w.ready();
  assert.equal((await w.json("prepared/plan.json")).inputFiles.filter(r => r.path === "shared.md").length, 2);
  await w.put("shared.md", (await readFile(path.join(w.root, "shared.md"), "utf8")).replace("Accepted boundary:", "Changed boundary:"));
  assert.equal(w.run("preflight").code, "PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
});

test("source changes stale confirmation and root approval blocks later use", async t => {
  const w = await workspace(t); await w.ready();
  await w.put("sources.json", (await readFile(path.join(w.root, "sources.json"), "utf8")) + "\n");
  assert.equal(w.confirm().code, "PACKAGE_PLAN_STALE");
  assert.equal(w.run("preflight").code, "PACKAGE_INPUT_OR_ARTIFACT_CHANGED");
});

test("coverage, explicit approval and distinct worker delivery remain mandatory", async t => {
  const w = await workspace(t), pkg = await w.json("package.json");
  pkg.classifications.pop(); await w.put("package.json", pkg);
  assert.equal(w.plan().status, "BLOCKED");
  await cp(path.join(repository, "examples/context-preparation/package.json"), path.join(w.root, "package.json"));
  assert.equal(w.plan().status, "PLAN_READY");
  assert.equal(w.prepare("confirm").status, "BLOCKED");
  assert.equal(w.confirm().status, "PREPARED");
  await w.put("worker-evidence.txt", "read");
  assert.equal(w.prepare("ack", "--worker", "bundle-worker", "--evidence", "worker-evidence.txt").status, "BLOCKED");
  assert.equal(w.prepare("read", "--worker", "foreign").code, "PACKAGE_WORKER_MISMATCH");
});

test("valid packets for the same worker cannot cross pending requests", async t => {
  const w = await workspace(t); await w.ready();
  assert.equal(w.cli("context-prepare", "plan", "--compatibility", "legacy", "--input", "package.json", "--output", "second").status, "PLAN_READY");
  assert.equal(w.cli("context-prepare", "confirm", "--output", "second", "--owner", "module-owner", "--decision", "approved").status, "PREPARED");
  await w.put("prepared/awaiting-worker.json", await w.json("second/awaiting-worker.json"));
  assert.equal(w.prepare("read", "--worker", "bundle-worker").code, "PACKAGE_REQUEST_MISMATCH");
  assert.equal(w.prepare("ack", "--worker", "bundle-worker", "--evidence", "worker-evidence.txt").code, "PACKAGE_REQUEST_MISMATCH");
});

test("generated hook transport requires actual source mapping and retains it on repeated ack", async t => {
  const w = await workspace(t); await w.ready();
  const task = await w.json("prepared/task.json");
  const root = task.workspace, command = nativeActionCommand({ ...task.action, cwd: root });
  const prompt = { cwd: root, session_id: "synthetic-session", turn_id: "turn-1", transcript_path: null,
    hook_event_name: "UserPromptSubmit", prompt: (await w.json("sources.json")).events[0].body };
  const callback = event => {
    const result = spawnSync(process.execPath, [path.join(repository, "scripts/context-hook.mjs"), "--workspace", root,
      "--command", command, "--state", "prepared/hook-state.json", "--metadata", "prepared/hook-metadata"],
    { cwd: root, input: JSON.stringify(event), encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr); return result.stdout ? JSON.parse(result.stdout) : null;
  };
  const tool = { ...prompt, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, tool_use_id: "action-1" };
  assert.equal(callback(prompt), null);
  assert.equal(callback(tool).hookSpecificOutput.permissionDecision, "deny");
  const eventPath = `prepared/hook-metadata/event-${hookEventKey(prompt)}.json`;
  assert.equal(w.prepare("bind", "--owner", "module-owner", "--event", eventPath).status, "BOUND");
  await w.acknowledge();
  assert.equal((await w.json("prepared/hook-state.json")).eventBindings.length, 1);
  assert.equal(callback(tool), null);
  await assert.rejects(readFile(path.join(root, "actions.log")), { code: "ENOENT" });
  const next = { ...prompt, turn_id: "turn-2", prompt: "A different source body needing review." };
  callback(next);
  assert.equal(w.prepare("bind", "--owner", "module-owner", "--event", `prepared/hook-metadata/event-${hookEventKey(next)}.json`).code, "HOOK_SOURCE_BODY_MISMATCH");
  assert.equal(callback({ ...tool, turn_id: "turn-2", tool_use_id: "action-2" }).hookSpecificOutput.permissionDecision, "deny");
});

test("the ordinary prepared path rejects owner approval revoked during passing verification", async t => {
  const w = await workspace(t);
  const verifier = await readFile(path.join(w.root, "verify.mjs"), "utf8");
  await w.put("verify.mjs", verifier + `
import { writeFileSync } from "node:fs";
const approval = JSON.parse(readFileSync("prepared/approval.json", "utf8"));
approval.decision = "revoked";
writeFileSync("prepared/approval.json", JSON.stringify(approval));
`);
  await w.ready();
  await w.put("candidate.mjs", (await readFile(path.join(w.root, "candidate.mjs"), "utf8"))
    .replace("const key = entry.id;", "const key = entry.id.toLowerCase();"));
  const accepted = w.run("accept");
  assert.equal(accepted.status, "BLOCKED", JSON.stringify(accepted));
  assert.equal(accepted.code, "PACKAGE_APPROVAL_MISMATCH");
  assert.equal(accepted.stats.verificationCommands, 1);
  assert.equal(accepted.receipt, undefined); assert.equal(accepted.returnSync, undefined);
  assert.equal(w.run("resume").code, "PACKAGE_APPROVAL_MISMATCH");
  await assert.rejects(readFile(path.join(w.root, "actions.log")), { code: "ENOENT" });
});

test("supersession during verification cannot accept the stale package", async t => {
  const w = await workspace(t);
  const verifier = await readFile(path.join(w.root, "verify.mjs"), "utf8");
  await w.put("verify.mjs", verifier + `
import { writeFileSync } from "node:fs";
writeFileSync("prepared/plan.json.superseded.json", "{}");
`);
  await w.ready();
  await w.put("candidate.mjs", (await readFile(path.join(w.root, "candidate.mjs"), "utf8"))
    .replace("const key = entry.id;", "const key = entry.id.toLowerCase();"));
  const result = w.run("accept");
  assert.equal(result.status, "BLOCKED");
  assert.equal(result.code, "PACKAGE_SUPERSEDED");
  assert.equal(result.receipt, undefined);
  assert.equal(result.returnSync, undefined);
});

test("prepared experiment, human detour, retained regression and lost wake close through the existing cycle", async t => {
  const w = await workspace(t, true), initial = await w.json("package.json");
  await w.put("contract.md", "Preserve buildBundle and the accepted JSON consumer.\n");
  initial.module.contractFiles = ["contract.md"];
  initial.navigation = { taskId: initial.task.id, worker: initial.task.worker, preparedBy: "preparer", outcome: "Scoped bundle experiment",
    assignment: { owner: initial.owner, requestId: "lab-source-selection", question: "Retrieve only; do not implement.", phase: "initial", previous: null },
    references: [{ id: "contract", path: "contract.md", quote: "Preserve buildBundle and the accepted JSON consumer.", purpose: "Protected baseline", appliesTo: "task" }],
    constraints: [], gaps: [] };
  await w.put("package.json", initial); await w.ready();
  const original = await readFile(path.join(w.root, "candidate.mjs"), "utf8");
  const intended = original.replace("const key = entry.id;", "const key = entry.id.toLowerCase();");
  await w.put("candidate.mjs", intended.replace("entry.label.trim()", "entry.label"));
  assert.equal(w.run("accept").code, "BEHAVIOR_MISMATCH", "new behavior cannot erase retained behavior");
  await w.put("candidate.mjs", intended);

  const now = Date.parse("2026-01-01T12:00:00Z");
  const state = (status, evidence, resumeWhen = null) => `Orchestrator health: HEALTHY | Context: manager | Profile: maximum
Project Guard: ACTIVE | Incident: none
Human attention: NONE
## Execution Leases
| Work | State | Owner / context |
| --- | --- | --- |
| bundle-change | ${status} | bundle-worker |
## Pending Return Inbox
## Next-Best-Action
\`\`\`json
${JSON.stringify({ schemaVersion: 1, id: "BUNDLE-NEXT", work: "bundle-change", action: "Verify the agreed bundle increment",
    owner: "bundle-worker", state: status, evidence, ...(resumeWhen ? { resumeWhen } : {}) })}
\`\`\`
<!-- vydykhai:project-state:end -->`;
  const guard = (content, ownerStatus, issues = []) => {
    const activity = { schemaVersion: 1, continuationKey: readProductionContinuation(content).key,
      observedAt: new Date(now).toISOString(), orchestrator: { context: "manager", status: "IDLE", evidence: "native-manager" },
      owner: { context: "bundle-worker", status: ownerStatus, evidence: "native-worker" },
      wait: { status: "PENDING", evidence: "human-decision" } };
    const continuation = evaluateProductionContinuation(content, activity, { now });
    const all = [...continuation.issues, ...issues];
    return classifyGuard({ ok: all.length === 0, stateIssues: all, graphIssues: [], continuation }, content);
  };
  const sources = await w.json("sources.json"), pkg = await w.json("package.json");
  const direct = "I am directing this lab now. Ask me before any change of direction or transfer into the product.";
  sources.events.push({ id: "S5", authorKind: "human", body: direct });
  await w.put("sources.json", sources);
  assert.equal(w.run("resume").status, "BLOCKED");
  const waiting = state("WAITING", "human-S5", "The human returns coordination or requests a bounded intervention");
  assert.equal(guard(waiting, "IDLE").action, "NOOP");
  assert.equal(evaluateProductionContinuation(waiting, null, { now }).coverage, "LIMITED");

  // Explicit fixture decisions model the human and owner; the checker does not infer their meaning.
  const returned = "Return coordination for the same narrow bundle fix and its verification. Product integration still requires my decision.";
  sources.events.push({ id: "S6", authorKind: "human", body: returned });
  await w.put("sources.json", sources);
  for (const [eventId, quote, disposition, supersededBy] of [
    ["S5", direct, "superseded", "S6:1"], ["S6", returned, "current_constraint", null],
  ]) pkg.classifications.push({ sourceId: "bundle-history", eventId, eventDisposition: "assertions",
    reason: "Explicit source-backed handoff decision for the same bounded experiment.",
    assertions: [{ id: `${eventId}:1`, quote, disposition, scope: ["bundle"], targetRef: "module:buildBundle",
      reason: "Preserve direct human control and the separate integration decision.", supersededBy, ownerGate: null, trigger: null }] });
  await w.put("package.json", pkg);
  const prepare = (mode, ...args) => w.cli("context-prepare", mode, ...(mode === "plan" ? ["--compatibility","legacy"] : []), "--output", "reviewed", ...args);
  assert.equal(prepare("plan", "--input", "package.json").status, "PLAN_READY");
  assert.equal(prepare("confirm", "--owner", "module-owner", "--decision", "approved").status, "PREPARED");
  const delivery = prepare("read", "--worker", "bundle-worker");
  assert.match(delivery.context, /Product integration still requires my decision/);
  assert.match(delivery.context, /CSV/);
  await w.put("worker-evidence.txt", "Retain buildBundle and its JSON consumer; implement only the accepted comparison fix. Keep CSV deferred. Coordination returned for verification only; product integration is still a human decision.");
  assert.equal(prepare("ack", "--worker", "bundle-worker", "--evidence", "worker-evidence.txt").status, "ACKNOWLEDGED");
  const run = op => w.cli("context-run", "--input", `reviewed/${op}.json`);
  assert.equal(run("resume").status, "ACTION_COMPLETED");
  const working = state("WORKING", "actual-action");
  assert.equal(guard(working, "ACTIVE").action, "NOOP");
  assert.equal(guard(working, "IDLE").action, "WAKE", "missing native return cannot close the lease");
  assert.equal(run("preflight").status, "READY", "reconcile without rerunning the dependent action");
  const accepted = run("accept");
  assert.equal(accepted.status, "VERIFIED", JSON.stringify(accepted));
  assert.equal(accepted.receipt.productAcceptance, "NOT_ESTABLISHED");
  assert.deepEqual(accepted.receipt.observations.map(x => x.id), ["B1", "B2", "N1"]);
  await w.put("outbox.md", accepted.returnSync);
  const outbox = validateDurableOutbox(await readFile(path.join(w.root, "outbox.md"), "utf8"));
  assert.equal(outbox.pendingReturnIds.length, 1);
  assert.equal(outbox.returnCount, 1);
  assert.equal(outbox.returns[0].fields.Status, "CHECKPOINT_READY", "readiness is delivered before human acceptance");
  assert.equal(outbox.returns[0].fields["Return lifecycle"], "WRITTEN", "local acceptance has no native delivery evidence");
  assert.equal(guard(working, "IDLE", outbox.issues).action, "WAKE");
  const route = createReturnRoute({ returnReceiptId: outbox.pendingReturnIds[0], consumer: "manager",
    routedNextAction: "Preserve the lab result and await the human integration decision", evidence: "exact-verification-receipt" });
  await w.put("outbox.md", accepted.returnSync + "\n" + route);
  const routedContent = await readFile(path.join(w.root, "outbox.md"), "utf8");
  assert.ok(routedContent.startsWith(accepted.returnSync + "\n"), "routing preserves the task's producer bytes");
  const routed = validateDurableOutbox(routedContent);
  assert.deepEqual(routed.pendingReturnIds, []);
  assert.equal(routed.returnCount, 1, "the manager does not manufacture a second producer");
  assert.equal(routed.routeCount, 1);
  assert.equal(routed.returns[0].fields.Status, "CHECKPOINT_READY", "routing cannot promote readiness to acceptance");
  assert.equal(guard(state("WAITING", "human-integration", "Human decides whether to integrate"), "IDLE").action, "NOOP");
  assert.equal(await readFile(path.join(w.root, "actions.log"), "utf8"), "called\n");
  assert.equal(await readFile(path.join(w.root, "candidate.mjs"), "utf8"), intended);
});

test("return authority cites the actual source event, not another page or stale instruction", async t => {
  const w = await workspace(t), pkg = await w.json("package.json"), sources = await w.json("sources.json");
  const permission = "Return the bounded result and evidence to manager in this project. No raw documents, secrets, external services or runtime changes.";
  pkg.classifications.push({ sourceId: "bundle-history", eventId: "S5", eventDisposition: "assertions",
    reason: "Current scoped return instruction, not general disclosure or action permission.",
    assertions: [{ id: "S5:1", quote: permission, disposition: "current_constraint", scope: ["bundle"],
      targetRef: "module:buildBundle", reason: "Preserve the named recipient and disclosure limits.",
      supersededBy: null, ownerGate: null, trigger: null }] });
  await w.put("package.json", pkg);
  assert.equal(w.plan().code, "PACKAGE_UNKNOWN_SOURCE", "a successful read of other messages is not the requested event");
  sources.events.push({ id: "S5", authorKind: "human", body: "Only prepare a local comparison; no return instruction supplied here." });
  await w.put("sources.json", sources);
  assert.equal(w.plan().code, "PACKAGE_QUOTE_AMBIGUOUS_OR_MISSING", "the right event id with different content is not authority");
  sources.events.at(-1).body = permission;
  await w.put("sources.json", sources);
  await w.ready();
  const delivery = w.prepare("read", "--worker", "bundle-worker");
  assert.ok(delivery.context.includes(permission), "the worker receives the exact scoped instruction");
  // The fixture models reviewed source provenance. It does not authenticate a
  // real user, grant host permissions or run a native messaging tool.
});

test("installed worker brief resolves task evidence, checks its response and preserves independent acceptance", async t => {
  const w = await workspace(t,false,true);
  const pkg = await w.json("package-product.json");
  const plan = w.cli("context-prepare","plan","--input","package-product.json","--output","prepared");
  assert.equal(plan.status,"PLAN_READY");
  assert.equal(w.confirm().status,"PREPARED");
  const brief = (worker="bundle-worker") => w.prepare("brief","--worker",worker);
  assert.equal(brief("other").code,"PACKAGE_WORKER_MISMATCH");
  const card = brief();
  assert.equal(card.status,"DELIVERED", JSON.stringify(card));
  assert.equal(card.executionAuthorized,false);
  assert.deepEqual(card.candidateFiles,pkg.task.candidateFiles);
  assert.equal(card.modules[0].facts.verified,"UNKNOWN");
  assert.equal(card.modules[0].route,"assist");
  assert.equal(card.modules[0].contact,"module-work");
  assert.equal(card.sources.find(s=>s.for.includes("acceptance")).text,
    pkg.navigation.references.find(r=>r.id===pkg.alignment.acceptanceRef).quote);
  assert.equal(card.obligations,plan.ownerView.meaning);
  assert.match(card.obligations,/CSV/);
  assert.doesNotMatch(JSON.stringify(card),/Locate the approved boundary/);
  assert.deepEqual(card.verification.added,["N1"]);
  assert.equal(w.prepare("read","--worker","bundle-worker").code,"PACKAGE_OUTPUT_COLLISION");
  const file=card.next.file, ack=()=>w.cli(...card.next.args), response=await w.json(file);
  assert.equal(ack().code,"WORKER_RESPONSE_INCOMPLETE");
  const complete = {...response, implications:{
    "ITEM-0":"Retain sorted entries, labels and count at buildBundle.",
    "ITEM-1":"Do not mark the enclosing workspace experiment accepted.",
    "ITEM-2":"Reject duplicates with DUPLICATE_ID even for distinct labels.",
    "ITEM-3":"Keep CSV deferred to the module owner.",
    "ITEM-4":"Fold only comparison keys and report the correction before dependent work."
  },verify:"Check B1, B2 and N1 from the public entry."};
  await w.put(file,{...complete,binding:"stale"});
  assert.equal(ack().code,"WORKER_RESPONSE_SCOPE");
  await w.put(file,{...complete,implications:{"ITEM-0":"yes"}});
  assert.equal(ack().code,"WORKER_RESPONSE_SCOPE");
  await w.put(file,{...complete,verify:"ACK"});
  assert.equal(ack().code,"WORKER_RESPONSE_INCOMPLETE");
  await assert.rejects(readFile(path.join(w.root,"prepared/resume.json")),{code:"ENOENT"});
  await w.put(file,complete);
  assert.deepEqual(brief(),card);
  assert.deepEqual(await w.json(file),complete);
  const done=ack();
  assert.equal(done.status,"ACKNOWLEDGED",JSON.stringify(done));
  const ready=w.cli(...done.next.args);
  assert.equal(ready.status,"READY",JSON.stringify(ready));
  assert.equal(ready.coverageBasis.readback,"STRUCTURAL_READBACK_ONLY");
  await assert.rejects(readFile(path.join(w.root,"actions.log")),{code:"ENOENT"});
  const req = await w.json(done.resume);
  const d = {boundary:"task-disposition",work:card.task,owner:card.worker,revision:req.task.sha256,
    candidate:"candidate",plan:"plan",authority:"authority",ledger:"ledger",action:"execute",
    pause:"CLEARED",effects:"RECONCILED",maxAttempts:2,maxEscalations:0,attempts:[],
    budget:{unit:"steps",limit:3,spent:0,reserved:0,next:1,reviewReserve:1},
    next:{hypothesis:"correct duplicate test",check:"N1",reason:"contract",escalated:false},
    review:{required:false,triggers:[],basis:"local implementation only"}};
  d.assignment=assignment(d);
  d.routing={boundary:"work-routing",work:d.work,revision:d.revision,actor:d.owner,orchestrator:"manager",
    purpose:"correct comparison",source:"brief",expectedOutput:"bundle",operation:"implement",evidenceNeed:"ready"};
  const services={orchestrator:"manager",dispositionRequired:true,readTaskDisposition:async()=>d,readWorkRouting:async()=>d.routing};
  const held=await runContextTransition(req,services);
  assert.equal(held.code,"TASK_DISPOSITION_HELD");
  assert.equal(held.stats.commands,0);
  d.assignment.obligations.push({id:"N1",state:"READY",owner:d.owner,evidence:"scope"});
  assert.equal((await runContextTransition(await w.json(done.preflight),services)).status,"READY");
  const binding={request:"bundle",scope:null,graphSha256:"f".repeat(64)};
  d.assignment.impact=binding;
  d.assignment.outcomes=[{producer:"ENT-BUNDLE",input:"ENT-KEY",consumer:"ENT-JSON",
    source:"contract section 2",signal:"key.id",given:"id A",expected:"A",control:"missing id",absent:"reject missing identifiers"}];
  d.assignment.obligations[0].covers=["ENT-BUNDLE","ENT-KEY","ENT-JSON"];
  const route={status:"RECALL_CANDIDATE",anchors:[],routes:[
    {from:"ENT-BUNDLE",relation:"produces",to:"ENT-KEY"},{from:"ENT-JSON",relation:"consumes",to:"ENT-KEY"}
  ],items:[],graphSha256:binding.graphSha256,
    impact:{binding,required:["ENT-BUNDLE","ENT-KEY","ENT-JSON"],check:"preserve order"}};
  route.readback={work:d.work,revision:d.revision,candidate:d.candidate,authority:d.authority,request:"bundle",
    contract:[{producer:"ENT-BUNDLE",input:"ENT-KEY",source:"contract section 2",signal:"key.id",
      given:"id A",control:"missing id",expected:{"ENT-JSON":"A"},absent:{"ENT-JSON":"reject missing identifiers"}}]};
  const enrolled={...services,readTaskImpact:async()=>route};
  assert.equal((await runContextTransition(await w.json(done.preflight),enrolled)).status,"READY");
  route.impact.required.push("ENT-CONSUMER");
  const incomplete=await runContextTransition(req,enrolled);
  assert.equal(incomplete.code,"TASK_DISPOSITION_HELD");
  assert.equal(incomplete.stats.commands,0);
  assert.equal((await runContextTransition(req,services)).code,"TASK_DISPOSITION_HELD");
  delete d.assignment.impact;
  d.assignment.outcomes=[];
  delete d.assignment.obligations[0].covers;
  d.routing.operation="verify";
  const wrong=await runContextTransition(req,services);
  assert.equal(wrong.code,"WORKER_OPERATION_MISMATCH");
  assert.equal(wrong.stats.commands,0);
  await assert.rejects(readFile(path.join(w.root,"actions.log")),{code:"ENOENT"});
  await w.put(file,{...complete,verify:"changed after acknowledgement"});
  assert.equal(w.run("resume").code,"ARTIFACT_HASH_MISMATCH");
  await w.put(file,complete);
  assert.equal(w.run("accept").code,"BEHAVIOR_MISMATCH");
  await w.put("candidate.mjs",(await readFile(path.join(w.root,"candidate.mjs"),"utf8"))
    .replace("const key = entry.id;","const key = entry.id.toLowerCase();"));
  assert.equal(w.run("resume").status,"ACTION_COMPLETED");
  assert.equal(await readFile(path.join(w.root,"actions.log"),"utf8"),"called\n");
  const verified=w.run("accept");
  assert.equal(verified.status,"VERIFIED",JSON.stringify(verified));
  assert.equal(verified.receipt.productAcceptance,"NOT_ESTABLISHED");
  await w.put("product-plan.md","new decision");
  assert.equal(w.run("resume").status,"BLOCKED");
  assert.equal(await readFile(path.join(w.root,"actions.log"),"utf8"),"called\n");
});

test("installed work accepts plain text, runs once and requires current action evidence for external verification", async t => {
  const w = await workspace(t,false,true);
  assert.equal(w.cli("context-prepare","plan","--output","prepared","--input","package-product.json").status,"PLAN_READY");
  assert.equal(w.confirm().status,"PREPARED");
  const card = w.cli("work","--output","prepared","--worker","bundle-worker");
  assert.equal(card.status,"DELIVERED",JSON.stringify(card));
  assert.equal(card.obligations.length,5);
  assert.match(JSON.stringify(card.obligations),/CSV/);
  const cli=path.join(w.root,"scripts/vydykhai.mjs");
  const reply=(lines,args=card.next.args)=>{
    const p=spawnSync(process.execPath,[cli,...args],{cwd:w.root,encoding:"utf8",input:lines});
    assert.ok(p.stdout,p.stderr);
    return JSON.parse(p.stdout);
  };
  const lines=["Keep order and normalized labels.","Leave parent open.","Reject duplicate keys.",
    "Defer CSV to its owner.","Fold comparison only.","Check mixed-case rejection and retained spelling."].join("\n");
  assert.equal(reply("yes").code,"WORKER_RESPONSE_LINE_COUNT");
  assert.equal(reply(lines,[...card.next.args.slice(0,-1),"f".repeat(64)]).code,"WORKER_RESPONSE_SCOPE");
  const ready=reply(lines);
  assert.equal(ready.status,"READY",JSON.stringify(ready));
  assert.equal(ready.acknowledgment,"ACCEPTED");
  assert.equal(ready.next.args,undefined);
  assert.equal(ready.executionAuthorized,false);
  assert.deepEqual(reply("").next,ready.next);
  assert.equal(reply(lines.replace("order","ordering")).code,"PACKAGE_OUTPUT_COLLISION");
  const fixed=(await readFile(path.join(w.root,"candidate.mjs"),"utf8")).replace(
    "const key = entry.id;","const key = entry.id.toLowerCase();");
  await w.put("candidate.mjs",fixed);
  assert.deepEqual(w.cli("work","--output","prepared","--worker","bundle-worker"),ready);
  assert.equal(w.cli("work","--output","prepared","--worker","other").code,"PACKAGE_WORKER_MISMATCH");
  assert.equal(w.run("accept").code,"ACTION_COMPLETION_UNCONFIRMED");
  assert.deepEqual(reply(lines),ready);
  assert.deepEqual(reply(""),ready);
  assert.equal(reply("",[...card.next.args.slice(0,-1),"f".repeat(64)]).code,"WORKER_RESPONSE_SCOPE");
  // A stale A3 command and even an explicit local flag cannot grant a launch.
  assert.equal(w.run("resume").code,"TASK_DISPOSITION_UNAVAILABLE");
  const req=await w.json("prepared/resume.json");
  const {work,owner,revision,candidate,commandSha256}=w.run("preflight").actionSubject;
  const d={boundary:"task-disposition",work,owner,revision,candidate,plan:"plan",authority:"owner-approved-command",
    ledger:"ledger",action:"execute",pause:"CLEARED",effects:"RECONCILED",maxAttempts:2,maxEscalations:0,attempts:[],
    budget:{unit:"steps",limit:3,spent:0,reserved:0,next:1,reviewReserve:1},
    next:{commandSha256,hypothesis:"check comparison",check:"N1",reason:"contract",escalated:false},
    review:{required:false,triggers:[],basis:"local implementation only"}};
  d.assignment=assignment(d);
  d.assignment.obligations.push({id:"N1",state:"READY",owner,evidence:"scope"});
  d.routing={boundary:"work-routing",work,revision,actor:owner,orchestrator:"manager",
    purpose:"correct comparison",source:"brief",expectedOutput:"bundle",operation:"implement",evidenceNeed:"ready"};
  const host={orchestrator:"manager",readTaskDisposition:async()=>d,readWorkRouting:async()=>d.routing};
  const held=async (services,code)=>{
    const r=await runContextTransition(req,services);
    assert.equal(r.code,code,JSON.stringify(r));
    assert.equal(r.stats.commands,0);
    await assert.rejects(readFile(path.join(w.root,"prepared/execution.json")),{code:"ENOENT"});
  };
  await held({...host,readTaskDisposition:async()=>({...d,pause:"ACTIVE"})},"TASK_DISPOSITION_HELD");
  await held({...host,readTaskDisposition:async()=>({...d,next:{...d.next,commandSha256:null}})},"ACTION_GRANT_MISMATCH");
  await held({...host,readTaskDisposition:async()=>({...d,candidate:"stale"})},"ACTION_GRANT_MISMATCH");
  const {outcomes,...missingScope}=d.assignment;
  await held({...host,readTaskDisposition:async()=>({...d,assignment:missingScope})},"ACTION_SCOPE_UNCONFIRMED");
  await held({...host,readTaskDisposition:async()=>({...d,assignment:{...d.assignment,outcomes:undefined}})},"TASK_DISPOSITION_HELD");
  let revoked=false;
  await held({...host,readTaskDisposition:async()=>revoked?{...d,pause:"ACTIVE"}:d,
    dispatch:async(_binding,invoke)=>{revoked=true;return invoke();}},"TASK_DISPOSITION_HELD");
  assert.equal(revoked,true);
  // Two independent host processes consume the same authorized assignment.
  const race=async()=>{
    const proc=spawn(process.execPath,["--input-type=module","-e",`
      import {runContextFile} from "./scripts/context-run.mjs";
      const d=JSON.parse(process.argv[1]);
      console.log(JSON.stringify(await runContextFile("prepared/resume.json",{
        orchestrator:"manager",readTaskDisposition:async()=>d,readWorkRouting:async()=>d.routing})));
    `,JSON.stringify(d)],{cwd:w.root});
    let body="";
    proc.stdout.on("data",chunk=>{body+=chunk;});
    await once(proc,"close");
    return JSON.parse(body);
  };
  const results=await Promise.all([race(),race()]);
  assert.deepEqual(results.map(r=>r.code??r.status).sort(),["ACTION_ALREADY_CLAIMED_RECONCILE","ACTION_COMPLETED"]);
  assert.equal(w.run("accept").status,"VERIFIED");
  assert.equal((await runContextTransition(req,host)).replayRequiresReconciliation,true);
  assert.equal(w.cli("work","--output","prepared","--worker","bundle-worker").code,"ACTION_ALREADY_CLAIMED_RECONCILE");
  await w.put("candidate.mjs",fixed+"\n");
  assert.equal(w.run("accept").code,"ACTION_COMPLETION_MISMATCH");
  await w.put("candidate.mjs",fixed);
  await w.put("prepared/execution.json","");
  assert.equal(w.run("accept").code,"ACTION_COMPLETION_UNCONFIRMED");
  assert.equal((await runContextTransition(req,host)).code,"ACTION_ALREADY_CLAIMED_RECONCILE");
  assert.equal(await readFile(path.join(w.root,"actions.log"),"utf8"),"called\n");
});

test("A5 confirmed Return resumes in the installed host without a second worker or action",async t=>{
  const w=await workspace(t,false,true);
  assert.equal(w.cli("context-prepare","plan","--output","prepared","--input","package-product.json").status,"PLAN_READY");
  assert.equal(w.confirm().status,"PREPARED");
  const card=w.cli("work","--output","prepared","--worker","bundle-worker");
  const lines=["Keep order and normalized labels.","Leave parent open.","Reject duplicate keys.",
    "Defer CSV to its owner.","Fold comparison only.","Check mixed-case rejection and retained spelling."].join("\n");
  const response=spawnSync(process.execPath,["scripts/vydykhai.mjs",...card.next.args],
    {cwd:w.root,encoding:"utf8",input:lines});
  assert.equal(JSON.parse(response.stdout).status,"READY");
  const fixed=(await readFile(path.join(w.root,"candidate.mjs"),"utf8")).replace(
    "const key = entry.id;","const key = entry.id.toLowerCase();");
  await w.put("candidate.mjs",fixed);
  const req=await w.json("prepared/resume.json");
  const {work,owner,revision,candidate,commandSha256}=w.run("preflight").actionSubject;
  const authority="original-approval";
  // A test fixture stands in for the owner's retained, independently accepted Return.
  const returned={work,owner,revision,candidate,commandSha256,authority,readback:req.readback.sha256,
    effect:"PENDING",status:"CONFIRMED"};
  const d={boundary:"task-disposition",work,owner,revision,candidate,authority,plan:"plan",ledger:"ledger",
    action:"execute",pause:"CLEARED",effects:"RECONCILED",maxAttempts:2,maxEscalations:0,attempts:[],
    budget:{unit:"steps",limit:3,spent:0,reserved:0,next:1,reviewReserve:1},
    next:{commandSha256,hypothesis:"check comparison",check:"N1",reason:"contract",escalated:false},
    review:{required:false,triggers:[],basis:"local implementation only"}};
  d.assignment=assignment(d);
  d.assignment.obligations.push({id:"N1",state:"READY",owner,evidence:"scope"});
  d.routing={boundary:"work-routing",work,revision,actor:owner,orchestrator:"manager",
    purpose:"correct comparison",source:"brief",expectedOutput:"bundle",operation:"implement",evidenceNeed:"ready"};
  const {runContextFile}=await import(path.join(w.root,"scripts/context-run.mjs"));
  const file=path.join(w.root,"prepared/resume.json");
  const host={orchestrator:"manager",confirmedReturnRequired:true,readTaskDisposition:async()=>d,
    readWorkRouting:async()=>d.routing};
  const expectHold=async(code,changes={})=>{
    const result=await runContextFile(file,{...host,...changes});
    assert.equal(result.code,code,JSON.stringify(result));
    assert.equal(result.stats.commands,0);
  };
  await expectHold("RETURN_UNCONFIRMED");
  for (const k of Object.keys(returned)) {
    d.returned={...returned,[k]:"wrong"};
    await expectHold("RETURN_UNCONFIRMED");
  }
  d.returned={...returned,effect:"COMPLETED"};
  await expectHold("ACTION_ALREADY_CLAIMED_RECONCILE");
  d.returned=returned;
  d.pause="ACTIVE";
  await expectHold("TASK_DISPOSITION_HELD");
  d.pause="CLEARED";
  d.effects="UNKNOWN";
  await expectHold("TASK_DISPOSITION_HELD");
  d.effects="RECONCILED";
  await expectHold("RETURN_UNCONFIRMED",{dispatch:async(_,invoke)=>{delete d.returned; return invoke();}});
  d.returned=returned;
  await assert.rejects(readFile(path.join(w.root,"actions.log")),{code:"ENOENT"});
  const results=await Promise.all([runContextFile(file,host),runContextFile(file,host)]);
  assert.equal(results.reduce((n,r)=>n+r.stats.commands,0),1);
  assert.ok(results.some(r=>r.status==="ACTION_COMPLETED" && !r.reused));
  for (const r of results) assert.ok(r.status==="ACTION_COMPLETED" || r.code==="ACTION_ALREADY_CLAIMED_RECONCILE");
  d.returned={...returned,effect:"COMPLETED"};
  const replay=await runContextFile(file,host);
  assert.equal(replay.reused,true,JSON.stringify(replay));
  assert.equal(replay.stats.commands,0);
  assert.equal(w.run("accept").status,"VERIFIED");
  await w.put("candidate.mjs",fixed+"\n");
  await expectHold("ACTION_GRANT_MISMATCH");
  await w.put("candidate.mjs",fixed);
  await w.put("prepared/execution.json","");
  d.returned=returned;
  await expectHold("ACTION_ALREADY_CLAIMED_RECONCILE");
  assert.equal(await readFile(path.join(w.root,"actions.log"),"utf8"),"called\n");
});
