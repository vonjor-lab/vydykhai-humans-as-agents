// Read-only evidence coverage over existing participant packets and shared receipts.
import { canonicalJson, sha256 } from "./memory-brief.mjs";

const concrete = v => typeof v === "string" && !!v.trim() && !/[\r\n]|<[^>]*>/.test(v) &&
  !/^(none|unknown|pending|tbd)$/i.test(v.trim());
const unique = values => new Set(values).size === values.length;
const refsValid = refs => Array.isArray(refs) && refs.every(r => r && concrete(r.id) && concrete(r.revision)) &&
  unique(refs.map(r => r.id));

export function assessTeamSync(value, { required = false, graphRevision } = {}) {
  const limits = { evidence: "DECLARED_RECEIPTS_ONLY", participantIdentity: "NOT_AUTHENTICATED",
    independentWork: "CONTINUE_WITHIN_EXISTING_AUTHORITY" };
  if (value === undefined) return { status: required ? "MISSING" : "NOT_REQUESTED", key: null,
    gaps: required ? [{ participant: null, reason: "shared participant/artifact scope missing" }] : [], ...limits };
  if (!value || !concrete(value.scope) || !concrete(value.registrySource) || !refsValid(value.artifacts) ||
      !value.artifacts.length || value.artifacts.some(a => !concrete(a.source)) ||
      !Array.isArray(value.participants) || !value.participants.length ||
      !unique(value.participants.map(p => p?.id)) || value.participants.some(p => !p ||
        !concrete(p.id) || !concrete(p.sourceRange) || !Array.isArray(p.artifacts) || !p.artifacts.length ||
        !unique(p.artifacts)) ||
      !Array.isArray(value.receipts) || !unique(value.receipts.map(r => r?.participant))) {
    throw new Error("Invalid team sync input");
  }
  // Check uniqueness before indexing. A last-writer-wins map would hide conflicts.
  const artifacts = new Map(value.artifacts.map(a => [a.id, a]));
  const participantsById = new Set(value.participants.map(p => p.id));
  if (value.receipts.some(r => !r || !participantsById.has(r.participant)) ||
      value.participants.some(p => p.artifacts.some(id => !artifacts.has(id)))) {
    throw new Error("Invalid team sync input");
  }
  const receipts = new Map(value.receipts.map(r => [r.participant, r]));
  const order = new Map(value.artifacts.map((a, i) => [a.id, i]));
  const projection = value.participants.map(p => ({ id: p.id, sourceRange: p.sourceRange,
    artifacts: p.artifacts.map(id => artifacts.get(id)).sort((a, b) =>
      a.id.localeCompare(b.id) || order.get(a.id) - order.get(b.id))
  })).sort((a, b) => a.id.localeCompare(b.id));
  const key = sha256(canonicalJson({ scope: value.scope, registrySource: value.registrySource, participants: projection }));
  const gaps = [], participants = [];
  const readbacks = new Map();
  if (graphRevision !== undefined) for (const {readback} of value.receipts) {
    if (!concrete(readback?.evidence)) continue;
    const ref = readback.evidence.trim();
    readbacks.set(ref, (readbacks.get(ref) || 0) + 1);
  }
  for (const p of projection) {
    const missing = [], r = receipts.get(p.id);
    if (graphRevision !== undefined && !p.artifacts.some(a =>
      a.id === "graph-routes" && a.revision === graphRevision)) {
      missing.push("current scoped graph-routes revision missing from participant artifacts");
    }
    const current = refs => {
      if (!refsValid(refs) || refs.length !== p.artifacts.length) return false;
      const revisions = new Map(refs.map(ref => [ref.id, ref.revision]));
      return p.artifacts.every(a => revisions.get(a.id) === a.revision);
    };
    const contribution = r?.contribution;
    if (contribution?.disposition === "CONFLICT") {
      missing.push("unresolved shared meaning: reconcile both sources and record the decision before readback");
    } else if (!contribution || !["DELTA", "NO_CHANGE"].includes(contribution.disposition) ||
        !concrete(contribution.evidence) || contribution.sourceRange !== p.sourceRange ||
        !current(contribution.artifacts) ||
        (contribution.disposition === "DELTA" && !concrete(contribution.integration))) {
      missing.push("current contribution/integration evidence missing");
    }
    const readback = r?.readback;
    if (!readback || !current(readback.artifacts) || !concrete(readback.evidence) ||
        !concrete(readback.retrieval) || !concrete(readback.application)) {
      missing.push("participant retrieval/application readback missing or stale");
    } else if (readbacks.get(readback.evidence.trim()) > 1) {
      missing.push("shared readback reference: identify each participant's own evidence");
    }
    participants.push({ id: p.id, status: missing.length ? "PENDING" : "CURRENT" });
    gaps.push(...missing.map(reason => ({ participant: p.id, reason })));
  }
  return { status: gaps.length ? "PENDING" : "CURRENT", key, participants, gaps, ...limits };
}
