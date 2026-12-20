import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const source = (name) => readFile(new URL(`../${name}`, import.meta.url), "utf8");

// Instruction wiring, not proof of native tool enforcement or model compliance.
test("visible chat formatter produces native arguments or refuses before dispatch", () => {
  const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs", import.meta.url));
  const run = packet => spawnSync(process.execPath,[cli,"action-receipt","--visible-chat-args"],{input:JSON.stringify(packet),encoding:"utf8"});
  const target = {type:"projectless"}, prompt = "Deliver the bounded result.";
  const base = {work:"Q-1",role:"EXECUTION",target,prompt,title:"Q-1 [PILOT] — Result",
    spawnProfile:{source:"user choice",model:"gpt-6.2-sol",effort:"low"}};
  for (const [role,model,effort,mode] of [["EXECUTION","gpt-6.2-sol","low",""],["DISCOVERY","gpt-6.2-astra","high"," [DISCOVERY]"]]) {
    const title = "Q-1 [PILOT]" + mode + " — Result";
    const result = run({...base,role,title,spawnProfile:{...base.spawnProfile,model,effort}});
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{target,title,prompt,model,thinking:effort});
    const explicitLocal = run({...base,role,title,spawnProfile:{...base.spawnProfile,model,effort},
      target:{...target,environment:{type:"local"}}});
    assert.equal(explicitLocal.status,0,explicitLocal.stderr);
    assert.equal(explicitLocal.stdout,result.stdout);
  }
  const named = run({...base,target:{...target,directoryName:"review",environment:{type:"local"}}});
  for (const work of ["#42","[#42]","42"]) {
    assert.notEqual(run({...base,work,title:work+" [PRODUCT] — Decide"}).status,0);
    const baseProject = {type:"project",projectId:"saved-project",environment:{type:"local"}};
    const runProject = packet => run({...packet,target:baseProject});
    assert.equal(runProject({...base,work,title:work+" [PRODUCT] — Decide"}).status,0);
    for (const title of [work+" Decide",work+" [ ] — Decide",work+" [PRODUCT] —",work+" [DISCOVERY] — Decide","#142 [PRODUCT] — Decide"])
      assert.notEqual(runProject({...base,work,title}).status,0);
    for (const role of ["DISCOVERY","LAB","MAINT","REVIEW"]) {
      assert.equal(runProject({...base,role,work,title:work+" [PRODUCT] ["+role+"] — Decide"}).status,0);
      assert.notEqual(runProject({...base,work,title:work+" [PRODUCT] ["+role+"] — Decide"}).status,0);
      assert.notEqual(runProject({...base,role,work,title:work+" [PRODUCT] ["+role+"] —"}).status,0);
      assert.notEqual(runProject({...base,work,title:work+" ["+role+"] — Decide"}).status,0);
    }
  }
  assert.equal(run({...base,title:"Q-1 [PILOT] — Document [DISCOVERY] results"}).status,0);
  assert.notEqual(run({...base,title:"Q-1 Decide"}).status,0);
  assert.equal(named.status,0,named.stderr);
  assert.deepEqual(JSON.parse(named.stdout).target,{type:"projectless",directoryName:"review"});
  for (const environment of [{type:"local"},{type:"worktree"},{type:"worktree",startingState:{type:"working-tree"}},
    {type:"worktree",startingState:{type:"branch",branchName:"draft"}},
    {type:"worktree",startingState:{type:"branch",branchName:"draft",onMissing:"create-branch"}}]) {
    const project = {type:"project",projectId:"saved-project",environment};
    const result = run({...base,target:project});
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout).target,project);
  }
  const saved = environment => ({target:{type:"project",projectId:"saved-project",environment}});
  const branch = {type:"branch",branchName:"draft"};
  const failIfMissing = run({...base,...saved({type:"worktree",startingState:{...branch,onMissing:"error"}})});
  assert.equal(failIfMissing.status,0,failIfMissing.stderr);
  assert.deepEqual(JSON.parse(failIfMissing.stdout).target,saved({type:"worktree",startingState:branch}).target);
  for(const delta of [{title:"Q-1 [PILOT] [DISCOVERY] — Compare"},{title:"Q-1 [PILOT]  [DISCOVERY] — Compare"},
    saved({type:"local",startingState:{type:"branch",branchName:"draft"}}),saved({type:"local",model:"wrong"}),
    saved({type:"worktree",startingState:{type:"working-tree",branchName:"draft"}}),
    saved({type:"worktree",startingState:{type:"branch",branchName:"draft",onMissing:"other"}}),
    {spawnProfile:{model:"unset",effort:"low"}},{spawnProfile:{...base.spawnProfile,model:""}},
    {spawnProfile:{...base.spawnProfile,effort:undefined}},{target:{...target,thinking:"low"}},{role:"DISCOVERY"},
    {target:{...target,environment:{type:"worktree"}}},{target:{...target,environment:{type:"local",model:"wrong"}}},
    {target:{...target,projectId:"other",environment:{type:"local"}}},{target:{...target,directoryName:123}}]){
    const result = run({...base,...delta}); assert.notEqual(result.status,0); assert.equal(result.stdout,"");
  }
});

test("startup shares one dispatch record across focused roles without creating a Lab role", async () => {
  const handoff = await source("docs/workflows/task-context-handoff-template.md");
  assert.match(handoff, /including Preparation and Discovery/);
  assert.match(handoff, /Lab is a work mode, not an additional role/);
  assert.match(handoff, /Execution-specific duties below apply only to an execution assignment/);
  assert.match(handoff, /do not fill or synchronize independent copies/);
  assert.match(handoff, /fill here only if this Startup is that authoritative location/);
  assert.doesNotMatch(handoff, /^Role: EXECUTION$/m);
  for (const file of ["docs/workflows/start-work.md", "docs/workflows/context-routing.md"])
    assert.match(await source(file), /same record and revision|single decision\/readback/);
});

test("dispatch selection reaches entrypoint, call parameters and current evidence", async () => {
  const entry = await source(".agents/skills/start-work/SKILL.md");
  assert.match(entry, /At every dispatch or material resume/);
  assert.match(entry, /derive the call parameters from that choice/);
  assert.match(entry, /focused Discovery and Lab/);
  for (const path of ["docs/workflows/events.md", "docs/workflows/start-work.md",
    "docs/workflows/task-context-handoff-template.md"])
    assert.match(await source(path), /context-routing.md#execution-context-at-a-safe-boundary/);
  const route = (await source("docs/workflows/context-routing.md"))
    .split("### Execution Context At A Safe Boundary")[1].split("### Bounded Role Adoption")[0];
  for (const phrase of ["before deriving the native call parameters", "LIMITED/inherited before launch",
    "current assignment revision, worker and launch/resume turn", "requested versus observed",
    "first-request input", "later/max input is a separate measure", "Missing/stale evidence cannot establish application",
    "first-input cost is already spent", "Do not relaunch solely to improve a metric",
    "successors do not inherit it", "not a host fence", "Independent acceptance retains its distinct context"])
    assert.ok(route.includes(phrase), phrase);
  const manifest = JSON.parse(await source("vydykhai.json"));
  const adoption = manifest.adoptionRequirements.filter(x => x.id === "unfinished-workers");
  assert.equal(adoption.length, 1);
  assert.match(adoption[0].action, /supported native call parameters/);
  assert.match(adoption[0].action, /current assignment\/worker\/turn/);
  assert.match(adoption[0].action, /missing or stale proof remains pending/);
});

test("controlled policy is reachable through ordinary managed events, not only maintainer design", async () => {
  for (const file of ["docs/AGENTS_CORE.md", "docs/workflows/events.md", "docs/workflows/framework-orchestrator.md",
    "docs/workflows/start-work.md", "docs/workflows/accept-work.md", "docs/workflows/framework-activation.md"])
    assert.match(await source(file), /independent-control\.md/);
  const policy = await source("docs/workflows/independent-control.md");
  for (const clause of ["owner\nconfirmation is not an independent review", "Acceptance durably enrolls fresh post-accept REVIEW",
    "not repair scope or permission", "chat reply without application leaves control pending", "real worker readback",
    "UNKNOWN effects retain", "without a compulsory whole-project rewrite", "Native tools outside",
    "No activation automatically resumes paused work"])
    assert.ok(policy.includes(clause), clause);
  assert.match(policy, /Opt-in controlled operating contract/);
  assert.match(policy, /cost comparison.*whole-outcome measurement/);
  assert.match(policy, /never remove required evidence to make control cheaper/);
  assert.match(policy, /Default profiles cover the full catalog/);
  assert.match(policy, /PHASED_V1.*requires HEALTH, registered evidence and mandatory preparation/);
  assert.match(policy, /Rules assigned elsewhere are not synthesized PASS or NOT_APPLICABLE/);
});

test("structural route: authorized continuation omits global reread and repeated approval", async () => {
  const core = await source("docs/workflows/events.md");
  const entry = await source(".agents/skills/framework-orchestrator/SKILL.md");
  const shaping = await source("docs/workflows/start-work.md");
  assert.match(core, /Read managed rules once in `AGENTS\.md`, not again in `docs\/AGENTS_CORE\.md`/);
  assert.match(entry, /ordinary current-contract continuation/);
  assert.match(entry, /not a routine prerequisite/);
  assert.match(entry, /each outcome before its first technical command/);
  assert.match(entry, /ready evidence or one bounded fact/);
  assert.match(shaping, /ordinary continuation within that approved contract needs no second approval/);
});

test("structural route: consumer boundary, new boundary and retained meaning remain linked", async () => {
  const entry = await source(".agents/skills/start-work/SKILL.md");
  const route = await source("docs/workflows/start-work.md");
  assert.match(entry, /consumer reads a public contract/);
  assert.match(entry, /new or changed module boundary needs explicit human agreement/);
  assert.match(route, /For each consumed module, read its public contract/);
  assert.match(route, /complete applicable `Memory Brief`/);
});

test("structural route: lost return and unknown outcome retain one delivery owner", async () => {
  const entry = await source(".agents/skills/accept-work/SKILL.md");
  const returnContract = await source("docs/workflows/task-context-handoff-template.md");
  assert.match(entry, /Unknown external outcomes require reconciliation before replay/);
  assert.match(returnContract, /single accepted notification owner/);
  assert.match(returnContract, /never both/);
});

test("structural route: unchanged hot path does not require State reread or write", async () => {
  const entry = await source(".agents/skills/framework-orchestrator/SKILL.md");
  const workflow = await source("docs/workflows/framework-orchestrator.md");
  const hotRead = entry.split("For an ordinary current-contract continuation,")[1].split("For a cold decision,")[0];
  const hotFinish = entry.split("## Finish")[1].split("For a material control decision,")[0];
  assert.match(hotRead, /latest relevant event and its lease/);
  assert.doesNotMatch(hotRead, /snapshot|Project State/);
  assert.match(hotFinish, /leave Project State untouched/);
  assert.match(hotFinish, /direct user question/);
  assert.match(workflow, /For every material State transition render one complete authoritative Candidate/);
});

test("structural route: closed modules have evidence and separate consumer and maintainer views", async () => {
  const contract = await source("docs/workflows/module-contract-template.md");
  assert.match(contract, /A closed module is an accepted, independently connectable capability at a fixed release/);
  assert.match(contract, /Use accepted module boundaries as context boundaries/);
  assert.match(contract, /not a promise of unlimited scale or measured savings without evidence/);
  assert.match(contract, /Project architecture:.*accepted decisions/);
  assert.match(contract, /source decision and retained tests/);
  assert.match(contract, /applicability and known failure cases/);
  assert.match(contract, /Independent connection:.*no producer source tree/);
});

test("structural route: composite acceptance preserves child obligations without recursively loading internals", async () => {
  const contract = await source("docs/workflows/module-contract-template.md");
  assert.match(contract, /name the accepted child releases and prove the combined input-to-output behavior/);
  assert.match(contract, /child constraints, failures, side effects and operational requirements/);
  assert.match(contract, /child public contracts, not their private algorithms/);
  assert.match(contract, /children passing alone does not establish the composite's acceptance/);
  assert.match(contract, /record parent\/child composition where it exists/);
});

test("structural route: completeness and cheap preparation cannot override accepted module context boundaries", async () => {
  const preparation = await source("docs/workflows/context-preparation.md");
  const route = await source("docs/workflows/context-route.md");
  assert.match(preparation, /Stop retrieval at an accepted public boundary, including composites/);
  assert.match(preparation, /Cheap retrieval is not permission to scan every closed module/);
  const completion = route.split("Completion means")[1].split("\n\n")[0];
  assert.match(completion, /implementation is examined only inside the authorized change or evidenced diagnostic boundary/);
  assert.match(completion, /no seven-node or two-hop ceiling for relevant obligations/);
  assert.match(completion, /stops automatic internal-tree expansion/);
});

test("structural route: all roles navigate one map with explicit selected releases", async () => {
  const contract = await source("docs/workflows/module-contract-template.md");
  for (const phrase of ["Link actor outcomes and capabilities to stable module IDs",
    "latest available release from actually selected environment bindings",
    "A diagram projects the same entries", "not a separately maintained truth"])
    assert.ok(contract.includes(phrase), phrase);
  const route = await source("docs/workflows/module-context.md");
  for (const phrase of ["Orchestration binds", "preparation retrieves", "Discovery resolves",
    "execution uses", "acceptance and independent REVIEW", "bounded repair/supplement",
    "Unchanged routes remain reusable", "existing team-sync path"])
    assert.ok(route.includes(phrase), phrase);
});

test("structural route: module identity, release promotion and composite upgrades stay explicit", async () => {
  const cycle = (await source("docs/workflows/module-delivery.md")).replace(/\s+/g, " ");
  for (const phrase of ["one canonical module identity", "existing equivalent",
    "Build once and promote the same immutable release", "Physical copies/caches",
    "Different versions may coexist", "pins resolved child releases",
    "not a silent change", "not the recursive implementation tree",
    "Separate connection acceptance from algorithm-quality acceptance",
    "connection PASS to product-quality PASS", "documented semantics, state and failure behavior"])
    assert.ok(cycle.includes(phrase), phrase);
  const contract = await source("docs/workflows/module-contract-template.md");
  for (const field of ["Graph anchor / canonical module identity:", "Implementation / canonical source:",
    "Owner / release responsibility / decision gate:", "Environment bindings:", "Resolved composition:"])
    assert.ok(contract.includes(field), field);
});

test("shared module cycle is reachable without duplicating it across event entrypoints", async () => {
  for (const file of ["docs/workflows/start-work.md", "docs/workflows/accept-work.md",
    "docs/workflows/context-routing.md", ".agents/skills/start-work/SKILL.md", ".agents/skills/framework-orchestrator/SKILL.md"]) {
    assert.match(await source(file), /module-delivery\.md/);
  }
  const cycle = await source("docs/workflows/module-delivery.md");
  for (const heading of ["One Outcome, One Cycle", "Distinct Sources Of Truth", "Locate Before Editing",
    "Prepare Or Discover", "Prove The Promised Boundary", "Retain And Continue", "Weekly Architecture Review"]) {
    assert.ok(cycle.includes("## " + heading));
  }
  assert.match(cycle, /not necessarily a new task, model call or artifact/);
  assert.match(cycle, /module-context\.md/);
});

test("module cycle preserves autonomy, human authority and outcome ownership", async () => {
  const cycle = await source("docs/workflows/module-delivery.md");
  assert.match(cycle, /orchestrator must raise a boundary decision itself/);
  assert.match(cycle, /detection -> operation selection -> recheck\/alternative -> termination -> observable output/);
  assert.match(cycle, /Do not mandate a dispatcher/);
  assert.match(cycle, /human may change direction/);
  assert.match(cycle, /independent safe work continues/);
  assert.match(cycle, /Return delivery is not product acceptance/);
  assert.match(cycle, /A helper slice cannot close the whole module/);
  assert.match(cycle, /timeout does not prove impossibility/);
  assert.match(cycle, /finite/i);
  assert.match(await source("docs/workflows/module-contract-template.md"), /Control coverage:/);
});

test("connection instructions distinguish supported data from contract changes and qualify the installed route", async () => {
  const cycle = await source("docs/workflows/module-delivery.md");
  for (const phrase of ["data changes, not module or contract changes", "Keep the capability in consume mode",
    "Unsupported inputs require an explicit applicability decision", "actual installed route",
    "retention, selection and reopen", "projections, released dependencies and actual environment", "omitted dependencies",
    "not READY", "Reuse unaffected evidence", "one combined connection diagnosis",
    "competing business contract"]) assert.ok(cycle.includes(phrase), phrase);
  assert.match(await source("docs/workflows/module-contract-template.md"), /one authoritative input schema owner/);
});

test("weekly review retains budget, renewal and continuation without another service", async () => {
  const cycle = await source("docs/workflows/module-delivery.md");
  for (const phrase of ["confirmed weekly allowance renewal", "not seven days", "previous forecast alone",
    "Low remaining capacity", "Urgent safety/contract", "Explicit pauses remain paused",
    "Guard remains liveness-only", "not closed-module source", "A clean result stays quiet",
    "replace the same obligation", "no extra timer", "human's choice"]) assert.ok(cycle.includes(phrase), phrase);
  assert.match(await source("docs/workflows/project-state-template.md"), /Work hygiene:.*quota\/window identity/);
  for (const file of ["docs/workflows/events.md", "docs/workflows/framework-orchestrator.md", "docs/workflows/project-state-template.md"]) {
    assert.match(await source(file), /start-work\.md#weekly-architecture-review/);
  }
});

test("new module route discloses legacy and host limits rather than claiming universal enforcement", async () => {
  const doc = await source("docs/workflows/module-context.md");
  for (const phrase of ["context.package.v2", "LEGACY_UNCHECKED", "not an OS sandbox", "omitted module",
    "safe rebrief", "not a global project stop"]) assert.ok(doc.includes(phrase), phrase);
  for (const file of ["docs/FRAMEWORK.md", "docs/FRAMEWORK_RU.md"]) assert.match(await source(file), /module-delivery\.md/);
});

test("V2 purpose prioritizes contract-based scaling and preserves project health after task completion", async () => {
  const core = await source("docs/AGENTS_CORE.md");
  assert.match(core, /Scale through reusable contract-bound modules/);
  assert.match(core, /project-health obligations beyond task completion/);
  const en = (await source("docs/FRAMEWORK.md")).split("## Purpose")[1].split("## Diagnosis")[0];
  const ru = (await source("docs/FRAMEWORK_RU.md")).split("## Назначение")[1].split("## Диагноз")[0];
  assert.match(en, /composable modules/);
  assert.match(en, /skill can teach use of a module but cannot establish its readiness/);
  assert.match(ru, /публичные контракты входа-выхода/);
  assert.match(ru, /Скилл может обучать использованию модуля, но не доказывает его готовность/);
  for (const text of [en, ru]) assert.match(text, /module-delivery\.md/);
});

test("boundary health closes on consumer evidence, not a new layer or indiscriminate source scan", async () => {
  const cycle = (await source("docs/workflows/module-delivery.md")).replace(/\s+/g, " ");
  for (const phrase of ["boundary-health signals", "authorized maintainer work is not a violation",
    "context size alone proves neither waste nor safety", "subsequent independent public-only connection",
    "preserve unchanged child releases and findings", "Do not launch a packaging campaign",
    "Task DONE ends its retries and temporary follow-up, not active-project Health",
    "project pause/archive is a separate decision", "no extra timer"])
    assert.ok(cycle.includes(phrase), phrase);
});
