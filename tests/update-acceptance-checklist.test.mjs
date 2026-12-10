import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { assessUpdateAcceptance, managerRoleBinding, resourceCoverageBinding } from "../scripts/adoption-plan.mjs";
const target = { version: "2.1.18", sourceRevision: "accepted-commit" };
const ids = assessUpdateAcceptance(target).checks.map(r => r.id);
function receipt() {
  const resourceSources = {delivery:["checkout@v1","provider@v2"],workspace:["host@v1"],runtime:["vm@v1"],
    storage:["bucket@v1"],runs:["jobs@v1"],records:["database@v1"]};
  const binding = id => id === "work-hygiene" ? resourceCoverageBinding(resourceSources) : "current-" + id;
  return { schema: "vydykhai.update-acceptance.v1", ...target, stateEvidence: "state/readback", resourceSources,
    currentBindings: Object.fromEntries(ids.map(id => [id, binding(id)])),
    checks: ids.map(id => ({ id, status: "CONFIRMED", binding: binding(id),
      evidence: "native/" + id, owner: "root", ...(id === "work-hygiene" ? {areas:Object.fromEntries(
        Object.entries(resourceSources).map(([area,sources]) => [area,{status:"CHECKED",sources:[...sources],evidence:"listing/"+area}]))} : {}) })) };
}
test("missing evidence leaves all eight obligations unconfirmed", () => {
  const r = assessUpdateAcceptance(target);
  assert.equal(r.status, "INCOMPLETE"); assert.equal(r.unowned.length, 8);
});
test("complete receipt is documentary, not host verification", () => {
  const r = assessUpdateAcceptance(target, receipt());
  assert.equal(r.status, "DOCUMENTED_COMPLETE"); assert.match(r.assurance, /NOT_HOST/);
  assert.equal(r.checks.find(r=>r.id==="manager").roleCoverage,"NOT_REQUESTED");
});
test("LIMITED setup retains continuation with the active owner even with a complete prior export", () => {
  const r=assessUpdateAcceptance({...target,guardLimited:true},receipt());
  assert.equal(r.status,"INCOMPLETE");
  assert.deepEqual(r.checks.filter(row=>row.status!=="CONFIRMED").map(row=>[row.id,row.reason,row.owner]),
    [["continuation","OWNER_HANDOFF_PENDING","active orchestrator"]]);
  assert.match(r.checks.find(row=>row.id==="continuation").next,/--expect-work/);
});

test("resource coverage cannot be waived globally, guessed from Git, or override observed drift", () => {
  const r=receipt(), row=r.checks.find(c=>c.id==="work-hygiene");
  const evaluated=extra=>assessUpdateAcceptance({...target,...extra},r).checks.find(c=>c.id===row.id);
  row.areas.delivery.sources.pop();
  assert.deepEqual(evaluated().coverage.missing,["delivery/provider@v2"]);
  row.areas.delivery.sources.push("provider@v2");
  delete row.areas.records;
  assert.deepEqual(evaluated().coverage.missing,["records"]);
  row.status="NOT_APPLICABLE"; row.reason="No labs";
  assert.equal(evaluated().status,"NOT_CHECKED");
  row.areas.runtime={status:"DRIFT",evidence:"stopped-profile"};
  assert.equal(evaluated().status,"NOT_DONE");
  row.status="CONFIRMED"; row.areas.runtime={status:"NOT_APPLICABLE",reason:"No runtime in this project",evidence:"service-map"};
  row.areas.records={status:"NOT_APPLICABLE",reason:"No application records",evidence:"data-map"};
  assert.equal(evaluated().status,"NOT_CHECKED");
  r.resourceSources.runtime=[];r.resourceSources.records=[];
  assert.equal(evaluated().status,"NOT_CHECKED");
  row.binding=r.currentBindings[row.id]=resourceCoverageBinding(r.resourceSources);
  assert.equal(evaluated().status,"CONFIRMED");
  row.areas.delivery.inventory={checkpoint:{resources:{phase:"run",ids:["output:baseline"]},receiptId:"observed"},
    resources:{receipt:"observed",phase:"run",evidence:"listing",rows:[
      {id:"output:baseline",state:"present",evidence:"registry"},
      {id:"output:extra",state:"present",evidence:"registry"}]}};
  assert.deepEqual(evaluated().coverage.drift,["delivery"]);
  delete row.areas.delivery.inventory;
  row.areas["third-party"]={status:"UNKNOWN",evidence:"access denied"};
  assert.deepEqual(evaluated().coverage.missing,["third-party"]);
  delete row.areas["third-party"];
  assert.equal(evaluated({resourceInventory:{status:"SCOPE_DIFFERS"}}).status,"NOT_DONE");
  assert.equal(evaluated({resourceInventory:{status:"UNKNOWN_STATE"}}).status,"NOT_CHECKED");
  row.areas.workspace={status:"NOT_APPLICABLE",reason:"ignore",evidence:"skip"};
  assert.equal(evaluated().status,"NOT_CHECKED");
});

function roleReceipt() {
  const r=receipt();r.manager="manager";
  const row=r.checks.find(c=>c.id==="manager");
  row.roleObservationRequired=true;
  row.roleObservation={binding:row.binding,manager:r.manager,work:"retained-work",revision:"accepted-revision",
    turn:"manager-turn",worker:"existing-worker",workerTurn:"worker-turn",evidence:"native-turns-and-retained-return",
    coverage:"COMPLETE",result:"APPLIED",applicationEvidence:"owner-state-readback"};
  row.roleObservation.binding=row.binding=r.currentBindings.manager=managerRoleBinding(row.roleObservation);
  return r;
}
test("manager acceptance distinguishes observed application from a dispatch or installed kit", () => {
  const r=roleReceipt(), row=r.checks.find(c=>c.id==="manager");
  assert.equal(assessUpdateAcceptance(target,r).checks.find(c=>c.id==="manager").roleCoverage,"OBSERVED");
  for(const mutate of [o=>o.result="DISPATCHED",o=>o.result="UNKNOWN",o=>o.coverage="PARTIAL",
    o=>delete o.applicationEvidence,o=>delete o.workerTurn,o=>o.worker="manager",o=>o.workerTurn="manager-turn"]) {
    const s=roleReceipt();mutate(s.checks.find(c=>c.id==="manager").roleObservation);
    const out=assessUpdateAcceptance(target,s);
    assert.equal(out.status,"INCOMPLETE");assert.equal(out.checks.find(c=>c.id==="manager").status,"NOT_CHECKED");
  }
  delete row.roleObservation;
  assert.equal(assessUpdateAcceptance(target,r).checks.find(c=>c.id==="manager").status,"NOT_CHECKED");
  row.status="NOT_DONE";
  assert.equal(assessUpdateAcceptance(target,r).checks.find(c=>c.id==="manager").status,"NOT_DONE");
});
test("current contrary role evidence overrides success or waiver without touching memory or independent review", () => {
  for(const coverage of ["COMPLETE","PARTIAL"])for(const claimed of ["CONFIRMED","NOT_APPLICABLE"]) {
    const r=roleReceipt(), row=r.checks.find(c=>c.id==="manager");
    row.status=claimed;row.reason="claimed ready";row.roleObservationRequired=false;
    row.roleObservation.result="ROLE_VIOLATION";row.roleObservation.coverage=coverage;
    const out=assessUpdateAcceptance(target,r);
    assert.equal(out.status,"INCOMPLETE");
    assert.equal(out.checks.find(c=>c.id==="manager").status,"NOT_DONE");
    assert.equal(out.checks.find(c=>c.id==="manager").reason,"OBSERVED_ROLE_VIOLATION");
    for(const id of ["installation","memory","independence"])assert.equal(out.checks.find(c=>c.id===id).status,"CONFIRMED");
  }
});
test("fresh bindings cannot make the same actor or placeholder identities into applied delegation", () => {
  for(const mutate of [o=>o.worker=o.manager,o=>o.workerTurn=o.turn,o=>o.worker=o.manager+" ",
    o=>o.workerTurn=o.turn+" ",o=>o.worker="unknown",o=>o.workerTurn="UNKNOWN",
    o=>o.applicationEvidence="pending",o=>o.evidence="TBD"]) {
    const r=roleReceipt(), row=r.checks.find(c=>c.id==="manager");
    mutate(row.roleObservation);
    row.binding=row.roleObservation.binding=r.currentBindings.manager=managerRoleBinding(row.roleObservation);
    const out=assessUpdateAcceptance(target,r);
    assert.equal(out.status,"INCOMPLETE");
    assert.equal(out.checks.find(c=>c.id==="manager").status,"NOT_CHECKED");
  }
});
test("a correctly bound old observation cannot satisfy the current adoption scope", () => {
  const r=roleReceipt(), row=r.checks.find(c=>c.id==="manager");
  const currentScope={...row.roleObservation,revision:"next-adoption-revision",turn:"current-manager-turn"};
  r.currentBindings.manager=managerRoleBinding(currentScope);
  assert.equal(assessUpdateAcceptance(target,r).checks.find(c=>c.id==="manager").status,"NOT_CHECKED");
});
test("missing or stale manager scope never certifies repair; old turn evidence cannot be reused under a new binding", () => {
  for(const mutate of [r=>r.manager="different-manager",r=>delete r.manager,
    r=>r.checks.find(c=>c.id==="manager").roleObservation.binding="old-turn-binding",
    r=>r.checks.find(c=>c.id==="manager").roleObservationRequired="true",
    r=>delete r.checks.find(c=>c.id==="manager").roleObservation.work,
    r=>r.checks.find(c=>c.id==="manager").roleObservation=null]) {
    const r=roleReceipt();mutate(r);
    assert.equal(assessUpdateAcceptance(target,r).checks.find(c=>c.id==="manager").status,"NOT_CHECKED");
  }
});
test("role binding covers exact manager and worker work/turn identities, independently of JSON field order", () => {
  const original=roleReceipt().checks.find(c=>c.id==="manager").roleObservation;
  assert.equal(managerRoleBinding(original),managerRoleBinding(Object.fromEntries(Object.entries(original).reverse())));
  for(const field of ["manager","work","revision","turn","worker","workerTurn"]) {
    const r=roleReceipt(), o=r.checks.find(c=>c.id==="manager").roleObservation;
    o[field]="different";
    assert.equal(assessUpdateAcceptance(target,r).checks.find(c=>c.id==="manager").status,"NOT_CHECKED",field);
  }
});
test("drift and evidence-free ticks fail closed", () => {
  for (const mutate of [r => r.version = "2.1.17", r => r.sourceRevision = "old",
    r => r.checks[0].binding = "old", r => r.checks[0].evidence = "",
    r => r.checks[0].owner = "", r => r.stateEvidence = ""]) {
    const r = receipt(); mutate(r);
    assert.equal(assessUpdateAcceptance(target, r).status, "INCOMPLETE");
  }
});
test("waivers need reasons and cannot waive installation", () => {
  const r = receipt(); r.checks[0].status = "NOT_APPLICABLE"; r.checks[0].reason = "waive";
  assert.equal(assessUpdateAcceptance(target, r).status, "INCOMPLETE");
  const s = receipt(); s.checks[2].status = "NOT_APPLICABLE";
  assert.equal(assessUpdateAcceptance(target, s).status, "INCOMPLETE");
  s.checks[2].reason = "No other participants in current inventory";
  assert.equal(assessUpdateAcceptance(target, s).status, "DOCUMENTED_COMPLETE");
});
test("duplicates rejected and outstanding obligations remain owned", () => {
  const r = receipt(); r.checks.push(r.checks[0]);
  assert.throws(() => assessUpdateAcceptance(target, r), /Invalid/);
  const s = receipt(); s.checks[5].status = "NOT_DONE"; s.checks[5].next = "Owner delivery checkpoint";
  const out = assessUpdateAcceptance(target, s);
  assert.equal(out.status, "INCOMPLETE"); assert.deepEqual(out.unowned, []);
});
test("known broken integrity overrides a positive receipt; unknown revision cannot pass", () => {
  assert.equal(assessUpdateAcceptance({...target, integrity: false}, receipt()).checks[0].status, "NOT_DONE");
  assert.equal(assessUpdateAcceptance({...target, sourceRevision: "unknown"},
    {...receipt(), sourceRevision: "unknown"}).status, "INCOMPLETE");
});
test("LIMITED update remains pending on offline reads until the owner's matching readback is exported", () => {
  const dir=realpathSync(mkdtempSync(join(tmpdir(),"limited-handoff-")));
  const cli=fileURLToPath(new URL("../scripts/vydykhai.mjs",import.meta.url)),source=fileURLToPath(new URL("..",import.meta.url));
  const session="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",owner="codex://threads/"+session;
  const run=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:"utf8",env:{...process.env,CODEX_THREAD_ID:session}});
  try{
    assert.equal(run("install",dir).status,0);
    const hooks=join(dir,".codex/hooks.json");writeFileSync(hooks,'{"hooks":{"Stop":[]}}');
    const next={schemaVersion:1,id:"wait",work:"A",owner,state:"WAITING",action:"receive review",evidence:"review dispatched",resumeWhen:"verdict"};
    writeFileSync(join(dir,"PROJECT_STATE.md"),["Orchestrator health: HEALTHY | Context: "+owner+" | Profile: selected","Human attention: NONE",
      "## Execution Leases","| Work | State | Owner / context |","| A | WAITING | executor |","## Pending Return Inbox",
      "## Next-Best-Action","```json",JSON.stringify(next),"```","<!-- vydykhai:project-state:end -->"].join("\n"));
    const d=JSON.parse(run("doctor",dir,"--offline","--json").stdout);
    const r={...receipt(),workspace:dir,sourceRevision:d.sourceRevision,version:d.installedVersion};
    const file=join(dir,"receipt.json"),save=()=>writeFileSync(file,JSON.stringify(r));save();
    const git=(...args)=>{
      const p=spawnSync("git",args,{cwd:dir,encoding:"utf8"});assert.equal(p.status,0,p.stderr);return p.stdout.trim();
    };
    git("init");git("add","PROJECT_STATE.md");
    git("-c","user.name=test","-c","user.email=test@example.invalid","commit","-m","prior State");
    const historical=git("rev-parse","HEAD");
    const locator=join(dir,".vydykhai/guard-state-source.json"),lockPath=join(dir,".vydykhai-lock.json");
    const priorLock=readFileSync(lockPath,"utf8");
    writeFileSync(locator,"null");
    assert.match(run("guard-foreground",dir,"--expect-work","A").stderr,/Invalid State binding/);
    assert.notEqual(run("update",dir,"--from",source).status,0);
    assert.equal(readFileSync(lockPath,"utf8"),priorLock);
    writeFileSync(locator,JSON.stringify({generation:session,session,url:"https://github.com/example/project/issues/1"}));
    const unavailable=run("update",dir,"--from",source);
    assert.notEqual(unavailable.status,0);assert.match(unavailable.stderr,/GitHub pre-update work required/);
    assert.equal(readFileSync(lockPath,"utf8"),priorLock);rmSync(locator);
    assert.equal(run("update",dir,"--from",source,"--receipt",file).status,2);
    const checks=()=>["doctor","adoption-plan"].map(command=>run(command,dir,"--offline","--receipt",file,"--json").status);
    assert.deepEqual(checks(),[2,2]);assert.equal(run("guard-foreground",dir,"--expect-work","B").status,2);
    assert.deepEqual(checks(),[2,2]);
    const stateFile=join(dir,"PROJECT_STATE.md"),a=readFileSync(stateFile,"utf8");
    writeFileSync(stateFile,a.replace('| A |','| B |').replace('"work":"A"','"work":"B"'));
    const other=run("guard-foreground",dir,"--expect-work","B");
    assert.equal(other.status,2);assert.equal(JSON.parse(other.stdout).reason,"PRE_UPDATE_WORK_UNCONFIRMED");
    const ordinary=run("guard-foreground",dir);
    assert.equal(ordinary.status,2);assert.equal(JSON.parse(ordinary.stdout).reason,"WORK_MISMATCH");
    const marker=()=>JSON.parse(readFileSync(join(dir,".vydykhai-lock.json"),"utf8")).ownerHandoff;
    const original=marker();
    assert.equal(run("update",dir,"--from",source,"--receipt",file).status,2);
    assert.deepEqual(marker(),original);assert.equal(run("guard-foreground",dir,"--expect-work","B").status,2);
    const lockFile=join(dir,".vydykhai-lock.json"),lock=JSON.parse(readFileSync(lockFile));
    lock.ownerHandoff.before=null;writeFileSync(lockFile,JSON.stringify(lock));
    assert.equal(run("guard-foreground",dir,"--expect-work","B").status,2);
    assert.equal(run("update",dir,"--from",source,"--receipt",file,"--pre-update-commit",historical).status,2);
    assert.equal(marker().id,original.id);assert.deepEqual(marker().before,original.before);
    assert.equal(run("guard-foreground",dir,"--expect-work","B").status,2);
    writeFileSync(stateFile,a);
    const row=r.checks.find(c=>c.id==="continuation");
    row.owner=owner;row.ownerReadback=JSON.parse(run("guard-foreground",dir).stdout);
    assert.equal(row.ownerReadback.expectedWork,"A");
    assert.deepEqual(checks(),[2,2],"read alone is not a recorded owner decision");
    save();assert.deepEqual(checks(),[0,0]);assert.equal(readFileSync(hooks,"utf8"),'{"hooks":{"Stop":[]}}');
    const accepted=row.ownerReadback;row.ownerReadback={...accepted,work:'B',expectedWork:'B'};
    save();assert.deepEqual(checks(),[2,2]);row.ownerReadback=accepted;save();
    writeFileSync(stateFile,a.replace('| A |','| B |').replace('"work":"A"','"work":"B"'));
    const b=run("guard-foreground",dir,"--receipt",file);
    assert.equal(b.status,0,b.stderr);assert.equal(JSON.parse(b.stdout).work,"B");
    assert.equal(JSON.parse(b.stdout).handoffId,undefined);
    writeFileSync(join(dir,".vydykhai/update-acceptance.json"),JSON.stringify(r));
    assert.deepEqual(JSON.parse(run("guard-foreground",dir).stdout),JSON.parse(b.stdout));
    run("update",dir,"--from",source);
    assert.notEqual(marker().id,original.id);
    assert.equal(marker().before.work,"B");
    assert.equal(JSON.parse(run("guard-foreground",dir).stdout).handoffId,marker().id);
    assert.deepEqual(checks(),[2,2],"old readback cannot settle a new LIMITED handoff");
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test("installed doctor and adoption share the checklist without changing integrity exit semantics", () => {
  const dir = mkdtempSync(join(tmpdir(), "acceptance-cli-"));
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs", import.meta.url));
  const run = args => spawnSync(process.execPath, [cli, ...args], {cwd: dir, encoding: "utf8"});
  try {
    const invalid=join(dir,"bad.json"); writeFileSync(invalid,"{");
    for (const [flag,file] of [["--receipt",invalid],["--input",join(dir,"missing")]]) {
      assert.notEqual(run(["install",dir,flag,file]).status,0);
      assert.deepEqual(readdirSync(dir),["bad.json"]);
    }
    const setup=run(["install", dir]);
    assert.equal(setup.status, 0, setup.stderr);
    assert.match(setup.stdout,/Work hygiene: NOT_CHECKED; unverified: delivery, workspace, runtime, storage, runs, records/);
    const ordinary = run(["doctor", dir, "--offline", "--json"]);
    assert.equal(ordinary.status, 0);
    const d = JSON.parse(ordinary.stdout);
    assert.equal(d.ok, true);
    assert.equal(d.updateAcceptance.status, "INCOMPLETE");
    const summary = args => run(["doctor", dir, "--offline", ...args]).stdout.split("\n").find(line => line.startsWith("Integrity:"));
    assert.match(summary([]), /Integrity: OK .*Update acceptance: INCOMPLETE .*resume the existing adoption-plan/);
    const r = {...receipt(), version: d.installedVersion, sourceRevision: d.sourceRevision, workspace: realpathSync(dir)};
    const file = join(dir, "receipt.json"); writeFileSync(file, JSON.stringify(r));
    assert.equal(run(["doctor", dir, "--offline", "--receipt", file, "--json"]).status, 0);
    assert.match(summary(["--receipt", file]), /Integrity: OK .*Update acceptance: DOCUMENTED_COMPLETE \(declared evidence\)\.$/);
    const source=fileURLToPath(new URL("..",import.meta.url));
    writeFileSync(invalid,"{}");
    for(const flag of ["--receipt","--input"]){
      const marker=join(dir,"scripts","adoption-plan.mjs");const installed=readFileSync(marker);
      writeFileSync(marker,"unchanged sentinel");
      const failed=run(["update",dir,"--from",source,flag,invalid]);
      assert.notEqual(failed.status,0);assert.doesNotMatch(failed.stdout,/Updated Vydykhai/);
      assert.equal(readFileSync(marker,"utf8"),"unchanged sentinel");writeFileSync(marker,installed);
    }
    const partialCoverage=structuredClone(r);
    delete partialCoverage.checks.find(c=>c.id==="work-hygiene").areas.storage;
    writeFileSync(file,JSON.stringify(partialCoverage));
    const update=run(["update",dir,"--from",source,"--receipt",file]);
    assert.equal(update.status,2,update.stderr);
    assert.match(update.stdout,/Work hygiene: NOT_CHECKED; unverified: storage/);
    assert.equal(run(["adoption-plan",dir,"--receipt",file,"--json"]).status,2);
    writeFileSync(file,JSON.stringify(r));
    const plan = run(["adoption-plan", dir, "--receipt", file, "--json"]);
    assert.equal(plan.status, 0);
    assert.equal(JSON.parse(plan.stdout).updateAcceptance.status, "DOCUMENTED_COMPLETE");
    r.manager="root";
    const manager=r.checks.find(c=>c.id==="manager");
    manager.roleObservationRequired=true;
    manager.roleObservation={binding:manager.binding,manager:"root",work:"current-work",revision:"current-revision",
      turn:"observed-turn",evidence:"actual duplicate inspection",coverage:"PARTIAL",result:"ROLE_VIOLATION"};
    manager.roleObservation.binding=manager.binding=r.currentBindings.manager=managerRoleBinding(manager.roleObservation);
    writeFileSync(file,JSON.stringify(r));
    const contradicted=run(["doctor",dir,"--offline","--receipt",file,"--json"]);
    assert.equal(contradicted.status,2);assert.equal(JSON.parse(contradicted.stdout).ok,true);
    assert.equal(JSON.parse(contradicted.stdout).updateAcceptance.checks.find(c=>c.id==="manager").status,"NOT_DONE");
    const disputedPlan=run(["adoption-plan",dir,"--receipt",file,"--json"]);
    assert.equal(disputedPlan.status,2);
    assert.equal(JSON.parse(disputedPlan.stdout).updateAcceptance.checks.find(c=>c.id==="manager").roleCoverage,"MISMATCH");
    delete manager.roleObservationRequired;delete manager.roleObservation;
    r.checks[5].status = "NOT_DONE"; writeFileSync(file, JSON.stringify(r));
    const incomplete = run(["doctor", dir, "--offline", "--receipt", file, "--json"]);
    assert.equal(incomplete.status, 2); assert.equal(JSON.parse(incomplete.stdout).ok, true);
    assert.equal(run(["adoption-plan", dir, "--receipt", file, "--json"]).status, 2);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test("operational repair: checkout scope invalidates only local acceptance evidence", () => {
  const scoped = {...target, workspace: "/actual/current"}, r = receipt();
  r.workspace = "/previous/current";
  const out = assessUpdateAcceptance(scoped, r);
  assert.equal(out.status, "INCOMPLETE");
  for (const id of ["installation", "manager", "work-hygiene", "productive-resumption"]) {
    const row = out.checks.find(r => r.id === id);
    assert.equal(row.status, "NOT_CHECKED");
    assert.equal(row.reason, "MISSING_OR_STALE_WORKSPACE");
  }
  assert.equal(out.checks.find(r => r.id === "memory").status, "CONFIRMED");
  r.workspace = scoped.workspace;
  assert.equal(assessUpdateAcceptance(scoped, r).status, "DOCUMENTED_COMPLETE");
});

test("operational repair: absent checkout scope is not a current-workspace readback", () => {
  assert.equal(assessUpdateAcceptance({...target, workspace: "/current"}, receipt()).status, "INCOMPLETE");
  assert.equal(assessUpdateAcceptance(target, receipt()).status, "DOCUMENTED_COMPLETE");
});

test("operational repair: observed worker mismatch overrides documentary participants success", () => {
  for (const status of ["UPDATE_REQUIRED", "REVIEW_REQUIRED", "BLOCKED"]) {
    const out = assessUpdateAcceptance({...target, workerCheck:{status, reason:"actual mismatch"}}, receipt());
    assert.equal(out.status, "INCOMPLETE");
    assert.equal(out.checks.find(r => r.id === "participants").status, "NOT_DONE");
    assert.equal(out.checks.find(r => r.id === "installation").status, "CONFIRMED");
  }
  for (const workerCheck of [null, {}, {status:"LIMITED"}]) {
    const out = assessUpdateAcceptance({...target, workerCheck}, receipt());
    assert.equal(out.checks.find(r => r.id === "participants").status, "NOT_CHECKED");
  }
  assert.equal(assessUpdateAcceptance({...target, workerCheck:{status:"KIT_MATCH"}}, receipt()).status, "DOCUMENTED_COMPLETE");
});

test("operational repair: actual CLI rejects another checkout receipt and accepts current scope", () => {
  const dir = mkdtempSync(join(tmpdir(), "workspace-acceptance-"));
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs", import.meta.url));
  const run = args => spawnSync(process.execPath, [cli, ...args], {cwd:dir, encoding:"utf8"});
  try {
    assert.equal(run(["install", dir]).status, 0);
    const d = JSON.parse(run(["doctor", dir, "--offline", "--json"]).stdout);
    const r = {...receipt(), version:d.installedVersion, sourceRevision:d.sourceRevision, workspace:"/another-checkout"};
    const file = join(dir, "receipt.json"); writeFileSync(file, JSON.stringify(r));
    const stale = run(["doctor", dir, "--offline", "--receipt", file, "--json"]);
    assert.equal(stale.status, 2);
    assert.equal(JSON.parse(stale.stdout).ok, true);
    assert.equal(JSON.parse(stale.stdout).updateAcceptance.checks.find(r=>r.id==="manager").reason, "MISSING_OR_STALE_WORKSPACE");
    assert.equal(run(["adoption-plan", dir, "--receipt", file, "--json"]).status, 2);
    r.workspace = realpathSync(dir); writeFileSync(file, JSON.stringify(r));
    assert.equal(run(["doctor", dir, "--offline", "--receipt", file, "--json"]).status, 0);
    assert.equal(run(["adoption-plan", dir, "--receipt", file, "--json"]).status, 0);
  } finally { rmSync(dir, {recursive:true, force:true}); }
});
