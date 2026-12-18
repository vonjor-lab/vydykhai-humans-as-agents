"""Measure launch and cleanup overhead only. No external services or models."""
import json
from pathlib import Path
import statistics
import subprocess
import sys
import tempfile
import time

adapter = Path(__file__).resolve().parents[2] / "tools/vydykhai-lab.py"
task = [sys.executable, "-I", "-c",
        "from pathlib import Path; import hashlib; data=b'x'*65536; "
        "[Path(str(i)).write_bytes(data) for i in range(32)]; "
        "print(hashlib.sha256(b''.join(Path(str(i)).read_bytes() for i in range(32))).hexdigest())"]
with tempfile.TemporaryDirectory() as work:
    pool = Path(work).resolve() / "pool"
    cli = [sys.executable, "-I", str(adapter), str(pool)]
    subprocess.run(cli + ["init", "--floor", str(8 * 1024**2)], check=True)
    job = cli + ["run", "--disposable", "--work", "cost", "--owner", "bench",
                 "--base", "fixed", "--peak", str(4 * 1024**2), "--"] + task
    values = {"direct": [], "managed": []}
    for i in range(22):
        results = []
        for lane in (["direct", "managed"] if i % 2 == 0 else ["managed", "direct"]):
            start = time.perf_counter_ns()
            if lane == "direct":
                with tempfile.TemporaryDirectory(dir=work) as cwd:
                    result = subprocess.run(task, cwd=cwd, capture_output=True, check=True)
            else:
                result = subprocess.run(job, capture_output=True, check=True)
            elapsed = (time.perf_counter_ns() - start) / 1e6
            if i >= 2:
                values[lane].append(elapsed)
            results.append(result.stdout)
        if results[0] != results[1] or sorted(p.name for p in pool.iterdir()) != ["lock", "pool.json"]:
            raise RuntimeError("different result or residual run")
    print(json.dumps({"pairs": 20, "ms": values,
                      "medianMs": {k: statistics.median(v) for k, v in values.items()},
                      "medianPairedDeltaMs": statistics.median(b-a for a,b in zip(*values.values()))}))
