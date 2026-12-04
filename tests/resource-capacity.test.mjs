import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, realpath, rm, statfs, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { checkWriteCapacity, observeWorkspaceSpace } from "../scripts/resource-capacity.mjs";

const cli = fileURLToPath(new URL("../scripts/vydykhai.mjs", import.meta.url));

async function fixture(t, root = tmpdir()) {
  const dir = await mkdtemp(join(root, "storage-capacity-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const input = {
    boundary: "storage-write", dataPath: await realpath(dir),
    operationId: "write-1", serviceId: "store-1"
  };
  const authority = {
    ...input, mode: "filesystem-only", reserveBytes: 3, plannedPeakBytes: 5,
    runbookEvidence: "runbook#filesystem-only"
  };
  return { input, authority };
}

function service(authority, availableBytes) {
  const { operationId, dataPath, serviceId } = authority;
  return {
    ...authority, mode: "service", runbookEvidence: "runbook#service-quota",
    serviceObservation: { operationId, dataPath, serviceId, availableBytes, observedAtMs: Date.now() }
  };
}

async function observe(t, root) {
  const { input, authority } = await fixture(t, root);
  const { bsize, blocks } = await statfs(input.dataPath, { bigint: true });
  const result = await checkWriteCapacity(input, authority);
  assert.equal(result.status, "PASS");
  assert.equal(result.dataPath, input.dataPath);
  assert.equal(result.operationId, input.operationId);
  assert.equal(result.serviceId, input.serviceId);
  // Other processes can change availability between observations.
  const available = BigInt(result.filesystemAvailableBytes);
  assert.ok(available >= 8n && available <= blocks * bsize);
  assert.equal(available % bsize, 0n);
  const insufficient = await checkWriteCapacity(input, { ...authority, plannedPeakBytes: Number.MAX_SAFE_INTEGER });
  assert.equal(insufficient.reason, "INSUFFICIENT_FILESYSTEM_CAPACITY");
}

test("observes available space on the exact real target without filling it", t => observe(t));

test("doctor reports workspace pressure separately from attribution or write authority", async () => {
  const sample = (blocks, bavail) => observeWorkspaceSpace("/", async () => ({bsize:1024n ** 3n, blocks, bavail}));
  assert.deepEqual(await sample(500n, 4n), {status:"LOW_SPACE", availableBytes:String(4n * 1024n ** 3n)});
  assert.equal((await sample(100n, 5n)).status, "NO_LOW_SPACE_SIGNAL");
  assert.equal((await sample(1000n, 10n)).status, "NO_LOW_SPACE_SIGNAL");
  assert.equal((await sample(5n, 6n)).status, "UNKNOWN");
  assert.equal((await observeWorkspaceSpace("/", async () => { throw Error("unavailable"); })).status, "UNKNOWN");
});

test("observes an isolated mounted filesystem when available", async t => {
  const root = process.env.STORAGE_CAPACITY_TEST_VOLUME ?? (process.platform === "linux" ? "/dev/shm" : null);
  const volume = root && await stat(root).catch(() => null);
  if (!volume?.isDirectory() || volume.dev === (await stat(tmpdir())).dev) return t.skip("no distinct test volume");
  await observe(t, root);
});

test("blocks on bound service availability despite filesystem headroom", async t => {
  const { input, authority } = await fixture(t);
  assert.equal((await checkWriteCapacity(input, authority)).status, "PASS");
  assert.equal((await checkWriteCapacity(input, service(authority, 7))).reason, "INSUFFICIENT_SERVICE_CAPACITY");
  assert.equal((await checkWriteCapacity(input, service(authority, 8))).status, "PASS");
});

test("rejects authority and quota substitution", async t => {
  const { input, authority } = await fixture(t);
  const other = await fixture(t);
  assert.equal((await checkWriteCapacity({ ...input, authority })).reason, "MISSING_AUTHORITY");
  assert.equal((await checkWriteCapacity(input, { ...authority, runbookEvidence: "" })).reason, "MISSING_AUTHORITY");
  for (const [field, value] of Object.entries({
    operationId: "another-write", serviceId: "another-service", dataPath: other.input.dataPath
  })) {
    assert.equal((await checkWriteCapacity({ ...input, [field]: value }, authority)).reason, "AUTHORITY_MISMATCH");
    const receipt = service(authority, 8);
    receipt.serviceObservation[field] = value;
    assert.equal((await checkWriteCapacity(input, receipt)).reason, "UNKNOWN_SERVICE_AVAILABILITY");
  }
  const alias = input.dataPath + "/.";
  assert.equal((await checkWriteCapacity({ ...input, dataPath: alias }, { ...authority, dataPath: alias })).reason,
    "NONCANONICAL_DATA_PATH");
});

test("fails closed for stale, future or unknown evidence", async t => {
  const { input, authority } = await fixture(t);
  for (const observedAtMs of [Date.now() - 301_000, Date.now() + 60_000]) {
    const receipt = service(authority, 8);
    receipt.serviceObservation.observedAtMs = observedAtMs;
    assert.equal((await checkWriteCapacity(input, receipt)).reason, "STALE_SERVICE_OBSERVATION");
  }
  for (const invalid of [undefined, null, 0, -1, "1", 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    for (const field of ["reserveBytes", "plannedPeakBytes"]) {
      assert.equal((await checkWriteCapacity({ ...input, [field]: 1 }, { ...authority, [field]: invalid })).reason,
        "UNKNOWN_REQUIREMENT");
    }
  }
  for (const receipt of [
    { ...authority, mode: undefined },
    { ...authority, mode: "service", serviceAvailableBytes: 100 },
    { ...authority, serviceObservation: service(authority, 8).serviceObservation },
    service(authority, undefined),
    { ...service(authority, 8), serviceObservation: { ...input, availableBytes: 8 } }
  ]) {
    assert.equal((await checkWriteCapacity({ ...input, serviceAvailableBytes: 100 }, receipt)).reason,
      "UNKNOWN_SERVICE_AVAILABILITY");
  }
  const dataPath = join(input.dataPath, "missing");
  assert.equal((await checkWriteCapacity({ ...input, dataPath }, { ...authority, dataPath })).reason,
    "FILESYSTEM_UNAVAILABLE");
});

test("action-receipt CLI exit code gates a following write", async t => {
  const { input, authority } = await fixture(t);
  const inputFile = join(input.dataPath, "input.json"), receiptFile = join(input.dataPath, "receipt.json");
  const marker = join(input.dataPath, "wrote");
  await writeFile(inputFile, JSON.stringify(input));
  const run = async receipt => {
    const args = [cli, "action-receipt", "--input", inputFile];
    if (receipt) {
      await writeFile(receiptFile, JSON.stringify(receipt));
      args.push("--receipt", receiptFile);
    }
    const child = spawnSync(process.execPath, args, { encoding: "utf8" });
    assert.ifError(child.error);
    if (child.status === 0) await writeFile(marker, "wrote", { flag: "wx" });
    return child;
  };
  const missing = await run();
  assert.equal(missing.status, 2, missing.stderr);
  await assert.rejects(stat(marker), { code: "ENOENT" });
  const blocked = await run(service(authority, 0));
  assert.equal(blocked.status, 2, blocked.stderr);
  await assert.rejects(stat(marker), { code: "ENOENT" });
  assert.equal(JSON.parse(blocked.stdout).reason, "INSUFFICIENT_SERVICE_CAPACITY");
  const passed = await run(authority);
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
  assert.equal(JSON.parse(passed.stdout).operationId, input.operationId);
  assert.ok((await stat(marker)).isFile());
});
