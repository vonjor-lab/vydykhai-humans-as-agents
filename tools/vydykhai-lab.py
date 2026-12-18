"""One private POSIX scratch pool per storage budget. Only for approved,
reproducible foreground commands. Not a sandbox or a service manager."""
import argparse
import contextlib
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import signal
import stat
import sys
import time
import uuid


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def identity(path, folder=True):
    info = path.lstat()
    need((stat.S_ISDIR(info.st_mode) if folder else
          stat.S_ISREG(info.st_mode) and info.st_nlink == 1) and
         info.st_uid == os.getuid() and not info.st_mode & 0o077, "UNSAFE_OBJECT")
    return [info.st_dev, info.st_ino]


def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def save(root, state):
    tmp = root / ".next"
    with tmp.open("x") as out:
        json.dump(state, out, sort_keys=True)
        out.flush()
        os.fsync(out.fileno())
    os.replace(tmp, root / "pool.json")
    sync_dir(root)


@contextlib.contextmanager
def locked(root):
    # Kernel releases this short admission lock on interruption. Never
    # replace the lock inode or hold it during execution of the project.
    identity(root / "lock", False)
    with (root / "lock").open("rb") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        identity(root / "pool.json", False)
        state = json.loads((root / "pool.json").read_text())
        need(state["schema"] == 1 and state["pool"] == identity(root), "POOL_CHANGED")
        if (root / ".next").exists():
            identity(root / ".next", False)
            (root / ".next").unlink()  # uncommitted metadata only
        yield state


def alive(pid):
    if pid is None:
        return False
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


def path_for(root, row):
    need(re.fullmatch("[0-9a-f]{32}", row["run"]), "BAD_RUN")
    return root / row["run"]


def observed(root, row):
    if alive(row["pid"]) or (row.get("group") and alive(-row["group"])):
        return "ACTIVE"
    folder = path_for(root, row)
    if not os.path.lexists(folder):
        return "ABSENT" if row["stage"] in ("intent", "closing") else "UNKNOWN"
    if identity(folder) != row.get("folder"):
        return "UNKNOWN"
    if set(os.listdir(folder)) - {"scratch", "result"}:
        return "UNKNOWN"
    for name in ("scratch", "result"):
        path = folder / name
        if os.path.lexists(path) and identity(path) != row.get(name):
            return "UNKNOWN"
    if row["stage"] == "moving":
        dest = Path(row["to"]) / "result"
        if not (folder / "result").exists() and identity(dest) != row["result"]:
            return "UNKNOWN"
    if row["stage"] in ("running", "held") and not (folder / "result").is_dir():
        return "UNKNOWN"
    return "IDLE"


def clear_scratch(path):
    # Never follow links, cross volumes or infer disposability from age.
    dev = path.stat().st_dev
    def fail(error):
        raise error
    for parent, dirs, files in os.walk(path, onerror=fail):
        for name in dirs + files:
            child = Path(parent) / name
            info = child.lstat()
            need(info.st_dev == dev and info.st_uid == os.getuid() and
                 (stat.S_ISDIR(info.st_mode) or
                  (stat.S_ISREG(info.st_mode) and info.st_nlink == 1)) and
                 name not in (".git", ".ssh", ".aws", ".env") and
                 not name.startswith(".env.") and not (stat.S_ISDIR(info.st_mode) and os.path.ismount(child)),
                 "PRESERVE_UNEXPECTED_DATA")
    need(shutil.rmtree.avoids_symlink_attacks, "UNSAFE_PLATFORM")
    shutil.rmtree(path)


def settle(root, state, work, transfer=None):
    row = state["jobs"][work]
    status = observed(root, row)
    if status in ("ACTIVE", "UNKNOWN"):
        return status
    folder = path_for(root, row)
    if status == "IDLE":
        scratch, result = folder / "scratch", folder / "result"
        if scratch.exists():
            clear_scratch(scratch)
        if result.exists() and (row["stage"] in ("held", "moving") or any(result.iterdir())):
            if transfer is None:
                if row["stage"] != "held":
                    row["stage"] = "held"
                    save(root, state)
                return "RETAINED"
            # Move the original, never overwrite a destination or copy then delete.
            dest = Path(transfer)
            need(dest.is_absolute() and dest.resolve() == dest and root not in dest.parents
                 and dest.parent.stat().st_dev == state["pool"][0], "BAD_DESTINATION")
            need(not os.path.lexists(dest), "DESTINATION_EXISTS")
            row.update(stage="moving", to=str(dest))
            save(root, state)
            dest.mkdir(mode=0o700)
            os.rename(result, dest / "result")
            sync_dir(dest)
            sync_dir(dest.parent)
        row["stage"] = "closing"
        save(root, state)
        if result.exists():
            result.rmdir()
        folder.rmdir()
    del state["jobs"][work]
    save(root, state)
    return "RELEASED"


def sweep(root, state):
    report = {}
    for work in list(state["jobs"]):
        try:
            report[work] = settle(root, state, work)
        except (ValueError, OSError):
            report[work] = "UNKNOWN"
    return report


def admit(root, opts):
    with locked(root) as state:
        repairs = sweep(root, state)
        for job, disposition in repairs.items():
            if disposition in ("UNKNOWN", "RELEASED"):
                print(json.dumps(dict(work=job, recovery=disposition)), file=sys.stderr)
        jobs = state["jobs"]
        need(opts.work not in jobs, "WORK_ALREADY_OWNED")
        stats = os.statvfs(root)
        available = stats.f_frsize * stats.f_bavail
        # Conservatively keep each outstanding peak until the writer exits.
        reserved = sum(r["peak"] for r in jobs.values() if r["stage"] != "held")
        need(available >= state["floor"] + reserved + opts.peak, "INSUFFICIENT_CAPACITY")
        run = opts.run or uuid.uuid4().hex
        need(re.fullmatch("[0-9a-f]{32}", run) and not os.path.lexists(root / run)
             and not any(r["run"] == run for r in jobs.values()), "RUN_CONFLICT")
        row = dict(work=opts.work, owner=opts.owner, base=opts.base, peak=opts.peak,
                   pid=os.getpid(), run=run, stage="intent", created=int(time.time()))
        jobs[opts.work] = row
        save(root, state)
        folder = path_for(root, row)
        folder.mkdir(mode=0o700)
        row["folder"] = identity(folder)
        for name in ("scratch", "result"):
            (folder / name).mkdir(mode=0o700)
            row[name] = identity(folder / name)
        sync_dir(folder)
        save(root, state)
        return row


def execute(root, opts):
    row = admit(root, opts)
    folder = path_for(root, row)
    # Child cannot start writing until its process group is durably registered.
    read, write = os.pipe()
    pid = os.fork()
    if pid == 0:
        try:
            os.close(write)
            os.setsid()
            if os.read(read, 1) != b"1":
                os._exit(125)
            os.close(read)
            os.chdir(folder / "scratch")
            os.environ.update(TMPDIR=os.getcwd(), VDHI_SCRATCH=os.getcwd(),
                              VDHI_RESULT=str(folder / "result"), VDHI_RUN=row["run"])
            os.execvp(opts.command[0], opts.command)
        except BaseException:
            os._exit(126)
    os.close(read)
    def forward(sig, _frame):
        try:
            os.killpg(pid, sig)
        except ProcessLookupError:
            pass
    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, forward)
    with locked(root) as state:
        saved = state["jobs"][opts.work]
        need(saved == row, "LEASE_CHANGED")
        saved.update(group=pid, stage="running")
        save(root, state)
    os.write(write, b"1")
    os.close(write)
    _, status = os.waitpid(pid, 0)
    code = os.waitstatus_to_exitcode(status)
    with locked(root) as state:
        saved = state["jobs"][opts.work]
        need(saved["run"] == row["run"], "LEASE_CHANGED")
        saved["pid"] = None
        save(root, state)
        try:
            disposition = settle(root, state, opts.work)
        except (ValueError, OSError):
            disposition = "UNKNOWN"
    print(json.dumps(dict(work=opts.work, run=row["run"], status=disposition,
                          child=code, resource="temp:lab-" + row["run"])), file=sys.stderr)
    return (code if code > 0 else 128-code if code < 0 else
            0 if disposition in ("RELEASED", "RETAINED") else 125)


def inventory(root, state, run, receipt):
    """Report just the two staging paths. The owner supplies the independent plan."""
    need(re.fullmatch("[0-9a-f]{32}", run) and receipt.strip(), "BAD_OBSERVATION")
    row = next((r for r in state["jobs"].values() if r["run"] == run), None)
    folder = root / run
    status = observed(root, row) if row else ("UNKNOWN" if os.path.lexists(folder) else "ABSENT")
    facts = []
    for kind, name in (("temp", "scratch"), ("output", "result")):
        path = folder / name
        present = status != "UNKNOWN" and os.path.lexists(path)
        seen = "present" if present else "absent"
        if status == "UNKNOWN" or (present and identity(path) != row.get(name)):
            seen = "unknown"
        facts.append(dict(id=kind + ":lab-" + run, state=seen, evidence=run + "/" + name,
                          purpose=row["work"] if row else "lab staging", uses=[],
                          owner=row["owner"] if row else None, active=status == "ACTIVE",
                          measurementLimit="path presence only, no physical size inference"))
    return dict(phase="run", receipt=receipt, evidence="lab staging " + run, rows=facts)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pool", type=Path)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("init").add_argument("--floor", required=True, type=int)
    actions.add_parser("sweep")
    actions.add_parser("status")
    observe = actions.add_parser("observe")
    observe.add_argument("--receipt", required=True)
    observe.add_argument("--run", required=True)
    run = actions.add_parser("run")
    take = actions.add_parser("take")
    for action in (run, take):
        action.add_argument("--work", required=True)
        action.add_argument("--owner", required=True)
    run.add_argument("--disposable", action="store_true", required=True,
                     help="Only reproducible scratch, foreground process group, no external effects")
    run.add_argument("--run", help="Fresh 32-hex id from the original checkpoint")
    run.add_argument("--base", required=True)
    run.add_argument("--peak", required=True, type=int)
    run.add_argument("command", nargs=argparse.REMAINDER)
    take.add_argument("--run", required=True)
    take.add_argument("--to", required=True)
    opts = parser.parse_args()
    root = opts.pool
    need(root.is_absolute() and root.resolve() == root, "NONCANONICAL_POOL")
    if opts.action == "init":
        need(opts.floor > 0, "INVALID_RESERVE")
        root.mkdir(mode=0o700)
        (root / "lock").touch(mode=0o600, exist_ok=False)
        save(root, dict(schema=1, pool=identity(root), floor=opts.floor, jobs={}))
        return 0
    identity(root)
    if opts.action == "run":
        if opts.command[:1] == ["--"]:
            opts.command.pop(0)
        need(opts.command and opts.peak > 0 and all(x.strip() for x in
             (opts.work, opts.owner, opts.base)), "INCOMPLETE_REQUEST")
        return execute(root, opts)
    with locked(root) as state:
        if opts.action == "observe":
            print(json.dumps(inventory(root, state, opts.run, opts.receipt)))
        elif opts.action == "take":
            row = state["jobs"].get(opts.work)
            need(row and row["run"] == opts.run and row["owner"] == opts.owner
                 and row["stage"] == "held" and observed(root,row) == "IDLE"
                 and (path_for(root,row) / "result").is_dir(), "HANDOFF_MISMATCH")
            need(settle(root, state, opts.work, opts.to) == "RELEASED", "HANDOFF_HELD")
            print(json.dumps(dict(status="MOVED", destination=opts.to)))
        else:
            report = sweep(root,state) if opts.action == "sweep" else {}
            print(json.dumps(dict(dispositions=report, jobs=state["jobs"])))
            return 125 if "UNKNOWN" in report.values() else 0
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError) as error:
        print(json.dumps(dict(status="HELD", reason=str(error))), file=sys.stderr)
        sys.exit(125)
