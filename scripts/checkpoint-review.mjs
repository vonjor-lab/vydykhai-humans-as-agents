import { createHash } from "node:crypto";

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const concrete = value => typeof value === "string" && !!value.trim() && value.trim() === value &&
  !/[\r\n|]/.test(value) && !/<[^>]*>/.test(value) && value.toLowerCase() !== "none";
const activeStates = new Set(["PREPARED", "STARTED", "WORKING"]);
const knownStates = new Set([...activeStates, "WAITING", "RETURNED", "CLOSED", "OUTCOME_UNKNOWN"]);
export function validResourceScope(plan) {
  if (!plan || !Array.isArray(plan.ids) || plan.ids.length > 128 || new Set(plan.ids).size !== plan.ids.length) return false;
  if (plan.phase === "unaffected") return plan.ids.length === 0;
  if (plan.phase === "merge" && !["local-ref:","remote-ref:","worktree:"].every(prefix =>
    plan.ids.some(id => typeof id === "string" && id.startsWith(prefix)))) return false;
  return ["merge","run","handoff"].includes(plan.phase) && plan.ids.length > 0 && plan.ids.every(id =>
    concrete(id) && /^(?:local-ref|remote-ref|worktree|archive|output|temp|runtime|monitor|context|pr):\S/.test(id));
}

// Compare the two existing exports. Matching names do not prove that the owner enumerated every store.
export function compareResourceInventory(checkpoint, observation) {
  const plan = checkpoint?.resources, rows = observation?.rows;
  if (!validResourceScope(plan) || !concrete(checkpoint.receiptId) || observation?.receipt !== checkpoint.receiptId ||
      observation.phase !== plan.phase || !concrete(observation.evidence) || !Array.isArray(rows) || rows.length > 128 ||
      rows.some(r => !concrete(r?.id) || !concrete(r.evidence) || !["absent","present","unknown"].includes(r.state)) ||
      new Set(rows.map(r => r.id)).size !== rows.length) return {status:"NOT_COMPARED"};
  const observed = new Set(rows.map(r => r.id)), expected = new Set(plan.ids);
  const unexpected = rows.filter(r => !expected.has(r.id)).map(r => r.id);
  const unobserved = plan.ids.filter(id => !observed.has(id));
  const unknown = rows.filter(r => r.state === "unknown").map(r => r.id);
  const status = unexpected.length || unobserved.length ? "SCOPE_DIFFERS" : unknown.length ? "UNKNOWN_STATE" : "MATCHED_IN_SCOPE";
  return {status, unexpected, unobserved, unknown};
}

// A deadline observes a missing receipt or unsettled checkpoint, never runtime.
// The adapter authenticates sources and delivery; this pure classifier grants neither.
export function classifyCheckpointReviews({ leases, orchestrator, outbox }, {
  now = Date.now(), notifiedIncidentIds = [], uncertainIncidentIds = [], attentionIncidentIds = [],
  noticeTimes = {}, responseWaitSeconds = 1800,
} = {}) {
  const reviews = [];
  const issues = [];
  const fail = reason => issues.push(`Checkpoint review: ${reason}`);
  if (!Array.isArray(leases) || !concrete(orchestrator) || !Number.isFinite(now) ||
      !Number.isFinite(responseWaitSeconds) || responseWaitSeconds <= 0) {
    return { action: "LIMITED", coverage: "LIMITED", reviews, issues: ["Checkpoint review: invalid scope or clock"] };
  }
  const outboxReady = outbox && Array.isArray(outbox.returns) && Array.isArray(outbox.routes) &&
    Array.isArray(outbox.issues) && outbox.issues.every(issue => /^Durable outbox: return .* requires routing$/.test(issue)) &&
    outbox.returns.every(record => record.valid) && outbox.routes.every(record => record.valid);
  if (!outboxReady) fail("outbox unavailable or malformed; retain existing pending work");
  const workIds = leases.map(lease => lease.work?.split(/\s/)[0]);
  const checkpoints = leases.map(lease => {
    try { return JSON.parse(lease.checkpointText); } catch { return null; }
  });
  for (const [index, lease] of leases.entries()) {
    const work = workIds[index];
    const base = { work, owner: lease.owner, state: lease.state };
    const limited = reason => { fail(`${work || "unknown work"}: ${reason}`); reviews.push({ ...base, status: "LIMITED", reason }); };
    if (!concrete(work) || workIds.filter(id => id === work).length !== 1 || !knownStates.has(lease.state)) {
      limited("ambiguous work identity or state"); continue;
    }
    if (!activeStates.has(lease.state)) {
      reviews.push({ ...base, status: "QUIET", reason: "waiting-returned-closed-or-uncertain-work" }); continue;
    }
    if (!lease.checkpointText?.startsWith("{")) {
      limited("no agreed machine-readable checkpoint; do not infer a deadline"); continue;
    }
    const checkpoint = checkpoints[index];
    const fields = ["id", "owner", "dueAt", "expected", "receiptId", "authority"];
    if (!checkpoint || fields.some(key => !concrete(checkpoint[key])) ||
        Object.keys(checkpoint).some(key => !fields.includes(key) && key !== "resources") ||
        (Object.hasOwn(checkpoint,"resources") && !validResourceScope(checkpoint.resources)) ||
        !lease.owner?.split(/\s+\/\s+/).includes(checkpoint.owner) ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(checkpoint.dueAt) ||
        !Number.isFinite(Date.parse(checkpoint.dueAt)) ||
        new Date(checkpoint.dueAt).toISOString().replace(".000Z", "Z") !== checkpoint.dueAt.replace(".000Z", "Z")) {
      limited("checkpoint fields, owner or UTC deadline invalid"); continue;
    }
    if (checkpoints.filter(c => c?.id === checkpoint.id).length !== 1 ||
        checkpoints.filter(c => c?.receiptId === checkpoint.receiptId).length !== 1) {
      limited("checkpoint or expected receipt reused by multiple leases"); continue;
    }
    // A tick, renamed title, deferred date or recipient rotation is not a new occurrence.
    const incidentId = `checkpoint-${digest([work, checkpoint.id]).slice(0, 20)}`;
    const entry = { ...base, checkpoint: checkpoint.id, expected: checkpoint.expected, dueAt: checkpoint.dueAt,
      receiptId: checkpoint.receiptId, authority: checkpoint.authority, recipient: orchestrator, incidentId,
      binding: digest([work, lease.state, lease.owner, checkpoint, orchestrator]) };
    if (!outboxReady) { limited("outbox unavailable or malformed; absence is not established"); continue; }
    const receipt = outbox.returns.find(record => record.id === checkpoint.receiptId);
    let reason = "expected-receipt-not-observed-by-agreed-checkpoint";
    if (receipt) {
      if (!receipt.fields?.["Task / context / PR / commit / artifact"]?.split(/\s+\/\s+/).includes(checkpoint.owner)) {
        limited("expected receipt has a different producer context"); continue;
      }
      const route = outbox.routes.find(record => record.id === checkpoint.receiptId);
      if (!route) {
        reviews.push({ ...entry, status: "RECEIPT_PRESENT", reason: "use-existing-return-route-not-a-deadline-notice" }); continue;
      }
      // Consumption must settle or advance the lease. Do not redeliver the Return
      // or infer a stopped worker from its still-active recorded checkpoint.
      reason = "routed-receipt-still-has-active-checkpoint";
      entry.binding = digest([entry.binding, receipt, route]);
    }
    if (Date.parse(checkpoint.dueAt) > now) {
      reviews.push({ ...entry, status: "QUIET", reason: "checkpoint-not-due" }); continue;
    }
    if (notifiedIncidentIds.includes(incidentId) || uncertainIncidentIds.includes(incidentId)) {
      const notifiedAt = Date.parse(noticeTimes[incidentId]);
      if (!uncertainIncidentIds.includes(incidentId) && Number.isFinite(notifiedAt) &&
          notifiedAt <= now && now - notifiedAt < responseWaitSeconds * 1000) {
        reviews.push({ ...entry, status: "NOTICE_PENDING", reason: "allow-manager-response-without-another-notice", preservePending: true }); continue;
      }
      reviews.push({ ...entry, status: attentionIncidentIds.includes(incidentId) ? "ATTENTION_RECORDED" : "NEEDS_ATTENTION",
        reason: "prior-notice-unresolved-do-not-resend", preservePending: true }); continue;
    }
    reviews.push({ ...entry, status: "REVIEW_DUE", reason });
  }
  const due = reviews.filter(review => review.status === "REVIEW_DUE");
  return {
    action: due.length ? "REVIEW_DUE" : reviews.some(review => review.status === "NEEDS_ATTENTION") ? "NEEDS_ATTENTION" : issues.length ? "LIMITED" : "NOOP",
    coverage: issues.length ? "LIMITED" : "CHECKPOINTS_ONLY", reviews, issues,
    runtimeObservation: "NOT_EVALUATED", deliveryPermission: "NOT_EVALUATED", taskCompletion: "NOT_EVALUATED",
    pendingReturnIds: outbox?.pendingReturnIds || [],
  };
}

// Recompute from fresh authenticated sources just before a non-interrupting notice.
// A positive result still is not transport permission or a completed delivery.
export function checkpointNoticeStillDue(previous, current) {
  return previous?.status === "REVIEW_DUE" && current?.action === "REVIEW_DUE" &&
    current.reviews.some(review => review.status === "REVIEW_DUE" && review.incidentId === previous.incidentId &&
      review.binding === previous.binding);
}

// A recommendation against an existing checkpoint, never an action or a grant.
// Independently retained recovery copies cannot themselves become candidates.
export function planHygiene(checkpoint, observation, inventory, proposal) {
  const match = compareResourceInventory(checkpoint,observation);
  const hold = reason=>({status:"HELD",reason,executionAuthorized:false});
  if (match.status!=="MATCHED_IN_SCOPE") return hold(match.status);
  const rows = new Map(observation.rows.map(r=>[r.id,r]));
  const referenced = new Set();
  for (const r of rows.values()) {
    if (r.state==="absent") continue;
    if (!concrete(r.owner) || !concrete(r.purpose) || !Array.isArray(r.uses) ||
        r.uses.some(id=>rows.get(id)?.state!=="present")) return hold("RESTORE_RESOURCE_LINKS");
    for (const id of r.uses) referenced.add(id);
  }
  const plan = Array.from(rows.values(),r=>{
    const action = (next,rollback)=>({id:r.id,owner:r.owner,next,rollback});
    if (r.state==="absent") return action("ABSENT");
    if (r.id.startsWith("archive:") || r.original===true || referenced.has(r.id) || r.active!==false) return action("KEEP");
    if (r.unique!==false) return action("PRESERVE_AND_REVIEW");
    const a = rows.get(r.rollback);
    if (!a?.id.startsWith("archive:") || a.state!=="present" || a.independent!==true ||
        !/^[a-f0-9]{64}$/.test(r.digest) || a.digest!==r.digest || a.restored!==r.digest ||
        !concrete(a.restoreEvidence)) return action("VERIFY_RESTORE");
    return action("REVIEW_RETIREMENT",a.id);
  });
  // A8 callers keep the owner-only view. A worker never translates between
  // service ids and project names, or chooses an original among equal copies.
  if (inventory===undefined && proposal===undefined) return {status:"PROPOSED",plan,executionAuthorized:false};
  const items = plan.filter(p=>!p.id.startsWith("archive:"));
  if (!Array.isArray(inventory) || inventory.length!==items.length ||
      inventory.some(i=>!concrete(i?.id) || rows.has(i.id) || !concrete(i.resource)) ||
      new Set(inventory.map(i=>i.id)).size!==items.length) return hold("RESTORE_INVENTORY");
  const byResource = new Map(inventory.map(i=>[i.resource,i]));
  const originals = new Map();
  for (const p of items) {
    const row=rows.get(p.id), item=byResource.get(p.id);
    if (!item || (row.state==="present" && (typeof item.digest!=="string" ||
        !/^[a-f0-9]{64}$/.test(item.digest) || row.digest!==item.digest))) return hold("RESTORE_INVENTORY");
    if (row.state==="present" && row.original===true)
      originals.set(item.digest,originals.has(item.digest) ? null : item.id);
  }
  const focus = items.map(p=>{
    const {id,digest}=byResource.get(p.id);
    if (p.next!=="REVIEW_RETIREMENT") return {id,next:p.next};
    // A verified, unused build can be archived on its own evidence. A copy
    // must still name a retained original. A missing original proves neither.
    const build=rows.get(p.id).build;
    if (build!==undefined) {
      const confirmed=build?.digest===digest && concrete(build.entry) && build.entryPresent===true &&
        concrete(build.recipe) && concrete(build.evidence) && build.openFiles===0 && build.consumers===0;
      return {id,next:confirmed ? p.next : "VERIFY_BUILD"};
    }
    const source=originals.get(digest);
    return source ? {id,next:p.next,source} : {id,next:"VERIFY_ORIGINAL"};
  });
  if (proposal!==undefined) {
    if (!Array.isArray(proposal) || proposal.length!==focus.length ||
        proposal.some(p=>!concrete(p?.id))) return hold("CHECK_INVENTORY_COVERAGE");
    const submitted=new Map(proposal.map(p=>[p.id,p]));
    for (const expected of focus) {
      const {id,next,source}=expected, row=submitted.get(id);
      if (!row || row.next!==next || row.source!==source ||
          Object.keys(row).some(k=>!["id","next","source"].includes(k)))
        return {...hold("CHECK_INVENTORY_PLAN"),difference:expected};
    }
  }
  return {status:"PROPOSED",focus,executionAuthorized:false};
}
