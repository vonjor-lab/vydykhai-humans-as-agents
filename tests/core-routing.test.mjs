import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = name => readFile(new URL(`../${name}`, import.meta.url), "utf8");
const core = await source("docs/AGENTS_CORE.md");
const manifest = JSON.parse(await source("vydykhai.json"));
const managed = file => manifest.managedPaths.some(root => file === root || file.startsWith(root + "/"));

const routes = await source("docs/workflows/events.md");

// Bound both discovery and a fallback host reading the full event index.
test("one installed entry reaches the event rules without forcing a second read", async () => {
  assert.ok(managed("docs/workflows/events.md"));
  assert.match(core, /Only for the matching event use `docs\/workflows\/events.md`/);
  assert.ok(Buffer.byteLength(core) <= 2048);
  const skills = ["project-launch","start-work","framework-orchestrator","accept-work","daily-alignment"];
  let bytes = Buffer.byteLength(core);
  for (const name of skills) {
    const skill = await source(".agents/skills/"+name+"/SKILL.md");
    const description = skill.match(/^description: (.+)$/m)[1];
    bytes += Buffer.byteLength(description);
    assert.ok((core+routes).includes("$"+name));
  }
  assert.ok(bytes <= 2700);
  assert.ok(bytes + Buffer.byteLength(routes) < 6000);
  for (const event of ["Dispatch or material resume","Return","Delivery","Failure","Gap or cleanup","Review","Rotation","Update","Renewal"]) {
    assert.ok(routes.includes("**"+event+"**"));
    assert.ok(core.toLowerCase().includes(event.split(" ")[0].toLowerCase()),event);
  }
  assert.match(routes, /not a routine prerequisite/);
  assert.match(routes, /ordinary continuation reuses current evidence/);
});

test("core procedures and anchors resolve inside the installed kit", async () => {
  const references = [...new Set([...(core+"\n"+routes).matchAll(/`(docs\/[^\s`]+\.md(?:#[a-z-]+)?)`/g)].map(match => match[1]))];
  assert.ok(references.length > 0, "core must route to installed procedures");
  for (const reference of references) {
    const [file, anchor] = reference.split("#");
    assert.ok(managed(file), reference + " is not installed");
    const text = await source(file);
    if (anchor) {
      const headings = [...text.matchAll(/^#{1,6} (.+)$/gm)]
        .map(match => match[1].toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-"));
      assert.ok(headings.includes(anchor), reference + " has no target heading");
    }
  }
});

test("smaller core retains authority, accepted work, module isolation and honest proof", () => {
  for (const rule of [
    /Within host permissions follow the latest explicit human decision, approved brief\/DOD, verified project evidence, plan, then inference/,
    /Human control persists until returned/, /Pauses, denials, secrets and approval limits stand/,
    /Ask only for an unresolved decision/, /Accepted Baseline, Candidate and next action/,
    /One root per module/, /Agree new or changed boundaries with the human/, /only fixed public releases/,
    /trace changed and removed links both ways/, /prior success under its original conditions and refusals/,
    /Check the exact result and registrations independently/, /Preserve unknown or shared work/,
    /Respect manual model and effort/, /Restore both after one temporary turn/, /--prepare-send/,
    /Keep independent review and protected gates/,
  ]) assert.match(core, rule);
  for (const rule of [/finite tests do not prove all inputs/, /owner and return condition/,
    /transition cost from repeated use/, /Native tools need separate confinement/, /public boundaries during preparation/])
    assert.match(routes, rule);
});

test("continuation and Return preserve ownership", () => {
  assert.match(core,/Continue approved work directly/);
  assert.match(core,/Repeat plans, retrieval, approval or State updates only on material change/);
  assert.match(core,/Never replay uncertain effects/);
  for (const rule of [
    /failed internal test or acknowledgment is not completion/,
    /single accepted notification owner, never parallel Guard delivery/,
    /does not rewrite producer evidence/,
    /uncertain external outcome is `OUTCOME_UNKNOWN`/,
    /reconcile exact durable\/provider evidence before replay/,
    /unchanged waits create no model call or user message/,
  ]) assert.match(routes, rule);
});

test("cold events retain due maintenance, actual adoption and quiet limited-observation handling", () => {
  assert.match(core,/first active use after 24 hours/);
  for (const rule of [
    /every unfinished worker at safe boundaries/,
    /paused work without resuming it/,
    /active orchestrator's own clean cwd/,
    /All code mapped and modular architecture confirmed are separate YES\/NO decisions/,
    /Each NO retains an owned proposal\/plan and concrete safe checkpoint/,
    /Partial mapping is not full coverage/,
    /after confirmed allowance renewal within the agreed budget/,
    /checkpoint-review-without-runtime-observation/,
    /Compaction alone is not automatic rotation/,
  ]) assert.match(routes, rule);
});

test("transition plan survives maintainer handoff but is not installed as runtime context", async () => {
  const file = "docs/FRAMEWORK_TRANSITION_PLAN.md";
  assert.match(await source("AGENTS.md"), /docs\/FRAMEWORK_TRANSITION_PLAN\.md/);
  assert.equal(managed(file), false);
  assert.doesNotMatch(core, /FRAMEWORK_TRANSITION_PLAN/);
  const plan = await source(file);
  for (const section of ["Outcome", "Accepted Baseline And Limits", "Preserve", "Next Decision And Exit",
    "Remaining Obligations", "Evidence Navigation", "Current Checkpoint"]) assert.ok(plan.includes("## " + section), section);
  assert.match(plan, /installed file or subtask PASS cannot close the parent outcome/);
  assert.match(plan, /actual project's safe boundary/);
  assert.match(plan, /whole-chain\s+accounting/);
  assert.match(plan, /missing values remain UNKNOWN/);
  assert.match(plan, /FRAMEWORK_TRANSITION_HISTORY\.md/);
  const history = await source("docs/FRAMEWORK_TRANSITION_HISTORY.md");
  for (const section of ["Outcome And Rationale", "Decisions To Preserve", "Stages And Exit Gates",
    "Evidence Plan", "Current Checkpoint", "Release Decision"]) assert.ok(history.includes("## " + section), section);
});

test("local fact inspection is execution; a real supplement keeps owner and access boundaries", async () => {
  const routing = await source("docs/workflows/context-routing.md");
  const handoff = await source("docs/workflows/task-context-handoff-template.md");
  const cycle = await source("docs/workflows/module-delivery.md");
  assert.match(routing, /Inspecting already authorized sources and edit\/test paths is local execution/);
  assert.match(routing, /sources cannot answer a necessary question, disagree materially/);
  assert.match(routing, /does not expand packet access, authorize a new retrieval\s+agent/);
  assert.match(routing, /or permit producer-source exploration for a consumed module/);
  assert.match(handoff, /For necessary evidence they cannot supply, or a material contradiction/);
  assert.match(handoff, /never expand packet access, explore consumed producer internals or manage the preparer yourself/);
  assert.match(cycle, /An information gap that these sources cannot resolve/);
});
