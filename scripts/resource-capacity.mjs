import { realpath, statfs } from "node:fs/promises";
import { isAbsolute } from "node:path";

const bytes = value => Number.isSafeInteger(value) && value >= 0;
const named = value => typeof value === "string" && value.trim().length > 0;
const maxObservationAgeMs = 5 * 60 * 1000;
const bindingKeys = ["operationId", "dataPath", "serviceId"];

export async function checkWriteCapacity(input, authority) {
  const boundary = "storage-write";
  const blocked = (reason, details = {}) => ({ boundary, status: "BLOCKED", reason, ...details });
  if (input?.boundary !== boundary) return blocked("INVALID_BOUNDARY");
  if (!bindingKeys.every(key => named(input[key])) ||
    !isAbsolute(input.dataPath) || input.dataPath.includes("\0")) {
    return blocked("INVALID_DATA_PATH");
  }
  if (authority?.boundary !== boundary || !named(authority.runbookEvidence) ||
    !bindingKeys.every(key => named(authority[key]))) {
    return blocked("MISSING_AUTHORITY");
  }
  if (!bindingKeys.every(key => input[key] === authority[key])) return blocked("AUTHORITY_MISMATCH");
  const { operationId, serviceId, dataPath, mode, reserveBytes, plannedPeakBytes, serviceObservation } = authority;
  if (!bytes(reserveBytes) || reserveBytes === 0 || !bytes(plannedPeakBytes) || plannedPeakBytes === 0) {
    return blocked("UNKNOWN_REQUIREMENT");
  }
  if (mode === "filesystem-only" ? Object.hasOwn(authority, "serviceObservation")
    : mode !== "service" || !bytes(serviceObservation?.availableBytes) ||
      !bytes(serviceObservation?.observedAtMs) ||
      !bindingKeys.every(key => serviceObservation[key] === authority[key])) {
    return blocked("UNKNOWN_SERVICE_AVAILABILITY");
  }

  const required = BigInt(reserveBytes) + BigInt(plannedPeakBytes);
  let stats;
  try {
    if (await realpath(dataPath) !== dataPath) return blocked("NONCANONICAL_DATA_PATH");
    stats = await statfs(dataPath, { bigint: true });
  } catch {
    return blocked("FILESYSTEM_UNAVAILABLE");
  }
  if (stats.bsize <= 0n || stats.bavail < 0n || stats.bavail > stats.blocks) {
    return blocked("FILESYSTEM_UNAVAILABLE");
  }
  const available = stats.bavail * stats.bsize;
  const details = {
    operationId, serviceId, dataPath, mode, requiredBytes: String(required),
    filesystemAvailableBytes: String(available),
  };
  if (mode === "service") {
    const age = Date.now() - serviceObservation.observedAtMs;
    if (age < 0 || age > maxObservationAgeMs) return blocked("STALE_SERVICE_OBSERVATION");
    details.serviceAvailableBytes = String(serviceObservation.availableBytes);
    details.serviceObservedAtMs = serviceObservation.observedAtMs;
    if (BigInt(serviceObservation.availableBytes) < required) {
      return blocked("INSUFFICIENT_SERVICE_CAPACITY", details);
    }
  }
  if (available < required) return blocked("INSUFFICIENT_FILESYSTEM_CAPACITY", details);
  return { boundary, status: "PASS", ...details };
}
