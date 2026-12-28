"""Run as the T3 user. No arguments for a dry run, --watch to trigger the --apply service."""
import ctypes
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import stat
import subprocess
import tempfile
import sys
import time
from contextlib import closing

HOME = Path.home()
ROOT = HOME / ".t3/worktrees/agent-tools"
REPO = HOME / "projects/agent-tools"
DATABASE = HOME / ".t3/userdata/statev2.sqlite"
CLI = HOME / ".local/bin/agent-tools"
STATE = HOME / ".local/state/agent-tools-disk/sample.json"
OUTPUTS = ("node_modules", "apps/mcp/.next/cache/turbopack", "apps/mcp/.next/server/chunks")
GIB = 1024**3
REPORT_HISTORY = 15 * 24 * 3600
REPORT_BUCKET = 15 * 60


def command(*args):
    return subprocess.check_output(args, timeout=45, stderr=subprocess.DEVNULL,
                                   text=True).rstrip("\n")


def warning(samples, now, free, total, previous):
    # Use at least half an hour to smooth out short builds.
    history = [(t, n) for t, n in samples if 0 < now - t <= 3600]
    rate = 0
    if history and now - history[0][0] >= 1800:
        t, before = history[0]
        rate = (before - free) * 3600 / (now - t)
    urgent = free <= total * .10
    low = free <= total * .20 or (free <= total * .40 and rate * 6 >= free)
    level = max(previous, 2 if urgent else 1) if low else (previous if free < total * .25 else 0)
    return history + [(now, free)], rate, level


def stop_dispatch():
    reply = json.loads(command(CLI, "--as", "worker-disk", "machines", "stop-dispatch",
                               "--machine", os.environ["WORKER_NAME"],
                               "--environment", os.environ["WORKER_ENVIRONMENT"], "--confirm"))
    if not (reply.get("cordoned") is True or reply.get("message", "").startswith("It worked.")):
        raise RuntimeError("Dispatch stop was not confirmed")


def alert(level, free, rate, stopped):
    title = "T3 Code is nearly out of disk space." if level == 2 else "T3 Code is running low on disk space."
    action = ("New work is paused. After recovery to 25% free, check Machines before uncordoning."
              if stopped else "Dispatch stop unconfirmed. Cordon the worker in Machines now."
              if level == 2 else "Check disk use before dispatch stops at 10% free.")
    steps = (f"{free/GIB:.1f} GiB free. Net growth over the recent sample was {rate/GIB:.1f} GiB/hour. "
             f"{action} Check the worker disk journal and UPT-368 "
             "before deciding whether to clear anything else.")
    notify(title, steps)


def notify(title, steps):
    reply = json.loads(command(CLI, "--as", "worker-disk", "messages", "ask-owner",
                               "--text", title, "--steps", steps, "--confirm"))
    if not ((reply.get("state") == "waiting" and reply.get("id")) or
            reply.get("message", "").startswith("It worked.")):
        raise RuntimeError("Disk warning was not accepted")


def measure(apply):
    total, used, free = shutil.disk_usage(ROOT)
    now = int(time.time())
    try:
        saved = json.loads(STATE.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        saved = {}
    previous = saved.get("sent", 0)
    history, rate, level = warning(saved.get("samples", []), now, free, total, previous)
    print(f"Used {used/GIB:.2f} GiB, free {free/GIB:.2f} GiB, growth {rate/GIB:.2f} GiB/hour, warning {level}")
    if apply:
        STATE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        stopped = saved.get("stopped", False) if level == 2 else False
        try:
            if level == 2 and not stopped:
                try:
                    stop_dispatch()
                    stopped = True
                except Exception as error:
                    print("Dispatch stop failed", type(error).__name__, flush=True)
            if level > previous:
                alert(level, free, rate, stopped)
            previous = level
        finally:
            # Keep measuring even when notification delivery needs a retry.
            temp = STATE.with_suffix(".new")
            pressure = {at // REPORT_BUCKET: (at, warning_level)
                        for at, warning_level in saved.get("pressure", [])
                        if now - REPORT_HISTORY < at <= now}
            pressure[now // REPORT_BUCKET] = (now, level)
            temp.write_text(json.dumps(dict(samples=history, sent=previous, stopped=stopped,
                                            pressure=list(pressure.values()))))
            temp.replace(STATE)

        if level == 2 and not stopped:
            raise RuntimeError("Dispatch stop needs retry")


def sample():
    # Pressure must still stop dispatch during a slow backstop sweep.
    STATE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with STATE.with_suffix(".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        measure(True)


def finished(db, path, branch, number, head):
    rows = db.execute("""
        SELECT thread_id, json_extract(payload_json, '$.branch'),
               payload_json
        FROM orchestration_v2_projection_threads
        WHERE json_extract(payload_json, '$.worktreePath') = ?
           OR json_extract(payload_json, '$.branch') = ?
    """, (str(path), branch)).fetchall()
    if len(rows) != 1:
        return False
    thread, recorded, pulls = rows[0]
    if recorded != branch or not thread.startswith("mcp:launch:"):
        return False
    state = json.loads(pulls)
    if (state.get("worktreePath") != str(path) or not state.get("settledAt")
            or state.get("snoozedUntil") or state.get("deletedAt")
            or state.get("unsettledAt") or state.get("settledOverride") not in (None, "settled")):
        return False
    linked = state.get("pullRequests") or []
    if len(linked) != 1:
        return False
    pr = linked[0]
    if (pr.get("host") != "github.com" or pr.get("repository") != "uptonm/agent-tools"
            or pr.get("number") != number or (pr.get("snapshot") or {}).get("state") != "merged"):
        return False
    watch = pr.get("endedWatch") or {}
    if (watch.get("headSha") != head or watch.get("passed") is not True
            or watch.get("checksPending") is not False or pr.get("watch")):
        return False
    last = db.execute("""
        SELECT status, completed_at, ordinal FROM orchestration_v2_projection_runs
        WHERE thread_id = ? ORDER BY ordinal DESC LIMIT 1
    """, (thread,)).fetchone()
    if not last or not last[1] or last[0] not in ("completed", "failed", "cancelled", "interrupted"):
        return False
    if db.execute("""
        SELECT 1 FROM orchestration_v2_projection_runtime_requests
        WHERE thread_id = ? AND resolved_at IS NULL
        UNION ALL SELECT 1 FROM orchestration_v2_projection_runs
        WHERE thread_id = ? AND completed_at IS NULL
    """, (thread, thread)).fetchone():
        return False
    return thread, pulls, last


def git(path, *args):
    return command("git", "--no-optional-locks", "-C", path, *args)


def merges():
    # Match the exact second parent of a GitHub merge on main. An ancestor
    # alone might just be the unchanged starting point of an unfinished task.
    log = git(REPO, "log", "--first-parent", "--merges", "--format=%P %s", "origin/main")
    for line in log.splitlines():
        match = re.fullmatch(r"[0-9a-f]{40} ([0-9a-f]{40}) Merge pull request #(\d+) from uptonm/(tasks/upt-\d+)", line)
        if match:
            head, number, branch = match.groups()
            yield (branch, head), int(number)


def candidates_for_check(report=False):
    merged = dict(merges())
    for record in git(REPO, "worktree", "list", "--porcelain", "-z").split("\0\0"):
        fields = dict(item.partition(" ")[::2] for item in record.split("\0"))
        path = Path(fields.get("worktree", ""))
        branch = fields.get("branch", "").removeprefix("refs/heads/")
        head = fields.get("HEAD")
        number = merged.get((branch, head))
        if (re.fullmatch("tasks/upt-[0-9]+", branch) and path.parent == ROOT
                and re.fullmatch("t3-[a-f0-9]+-[a-f0-9]+", path.name)
                and path.resolve() == path):
            if not number or "locked" in fields or mounted(path):
                if report:
                    print("Preserved", branch, "no exact merge, locked or mounted")
                continue
            yield path, branch, head, number


def candidates():
    for candidate in candidates_for_check(True):
        if any((candidate[0] / p).is_dir() for p in OUTPUTS):
            yield candidate


def idle(path):
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            if proc.stat().st_uid != os.getuid():
                continue
            # The user manager and its PAM helper deny access to /proc.
            # Worker services have their own cgroup, outside init.scope.
            if (proc / "cgroup").read_text().strip().endswith("/init.scope"):
                continue
            own = proc.name == str(os.getpid())
            refs = () if own else (proc / "fd").iterdir()
            for ref in (proc / "cwd", proc / "exe", *refs):
                try:
                    if Path(os.readlink(ref)).is_relative_to(path):
                        return False
                except FileNotFoundError:
                    continue
            if str(path) + "/" in (proc / "maps").read_text(errors="replace"):
                return False
        except FileNotFoundError:
            continue
        except PermissionError:
            return False
    return True


def mounted(target):
    # The fixed T3 paths have no whitespace. Include bind mounts on the same device.
    for line in Path("/proc/self/mountinfo").read_text().splitlines():
        mount = Path(line.split()[4])
        if mount.is_relative_to(target) or (mount.is_relative_to(ROOT) and target.is_relative_to(mount)):
            return True
    return False


FLAGS = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


class UnknownOutput(ValueError):
    pass


def inventory(fd, relative, prefix=""):
    """Reject unknown files even inside ignored directories. Never walk a link."""
    result = {}
    for name in os.listdir(fd):
        item = prefix + name
        info = os.stat(name, dir_fd=fd, follow_symlinks=False)
        mode = info.st_mode
        result[item] = (info.st_dev, info.st_ino, info.st_ctime_ns, info.st_size)
        if stat.S_ISDIR(mode):
            child = os.open(name, FLAGS, dir_fd=fd)
            try:
                result.update(inventory(child, relative, item + "/"))
            finally:
                os.close(child)
            continue
        if relative == "node_modules":
            # Bun installs package files as hard links. Never discard a unique
            # file, even one with a plausible package name.
            if stat.S_ISLNK(mode):
                link = os.readlink(name, dir_fd=fd)
                package_link = ("node_modules/" in link or ".bun/" in link or "packages/" in link
                                or prefix.endswith(".bin/")
                                or ("/" not in link and prefix.startswith(".bun/")))
                if not os.path.isabs(link) and package_link:
                    continue
            elif (stat.S_ISREG(mode) and info.st_nlink > 1
                  and item.startswith(".bun/") and "/node_modules/" in item):
                continue
        elif stat.S_ISREG(mode):
            if relative.endswith("/turbopack") and re.fullmatch(
                    r"v[0-9.]+-[0-9a-f]{8}/(CURRENT|LOG|[0-9]{8}\.(meta|sst))", item):
                continue
            if relative.endswith("/chunks") and re.fullmatch(
                    r"(ssr/)?(.*_[a-z0-9_-]{13}(\._)?|\[turbopack\]_runtime)\.js(\.map)?", item):
                continue
        raise UnknownOutput
    return result


def rename(source, old, destination, new):
    # Linux RENAME_NOREPLACE. Never overwrite a successor's new output.
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renameat2(source, os.fsencode(old), destination, os.fsencode(new), 1):
        raise OSError(ctypes.get_errno(), "Cannot isolate or restore output")


def remove_output(path, relative, safe, apply):
    if (path.parent != ROOT or relative not in OUTPUTS or not shutil.rmtree.avoids_symlink_attacks
            or path.resolve() != path or mounted(path)):
        raise ValueError("Unsafe removal")
    fd = os.open(ROOT, FLAGS)
    name = Path(relative).name
    try:
        for part in (path.name, *Path(relative).parts[:-1]):
            child = os.open(part, FLAGS, dir_fd=fd)
            os.close(fd)
            fd = child
        output = os.open(name, FLAGS, dir_fd=fd)
        try:
            original = os.fstat(output)
            files = inventory(output, relative)
            if not safe():
                return False
            if not apply:
                return True
            # Claim this exact directory before the last check. A new build
            # at the original path can never be reached by rmtree.
            stage = Path(tempfile.mkdtemp(dir=ROOT, prefix=".worker-disk-"))
            held = os.open(stage, FLAGS)
            try:
                print("Isolating", path.name, relative, stage.name, flush=True)
                rename(fd, name, held, "output")
                try:
                    if (not os.path.samestat(original, os.stat("output", dir_fd=held, follow_symlinks=False))
                            or mounted(stage) or inventory(output, relative) != files
                            or not idle(stage) or not safe()
                            or os.path.lexists(path / relative) or mounted(stage)):
                        raise RuntimeError("Lost cleanup race")
                except BaseException:
                    rename(held, "output", fd, name)
                    raise
                if not os.path.samestat(original, os.stat("output", dir_fd=held, follow_symlinks=False)):
                    raise RuntimeError("Isolated directory replaced")
                shutil.rmtree("output", dir_fd=held)
                return True
            finally:
                os.close(held)
                try:
                    stage.rmdir()
                except OSError:
                    print("Preserved isolated output", stage.name, flush=True)
        finally:
            os.close(output)
    finally:
        os.close(fd)


def clean(db, path, branch, head, number, apply):
    def keep(reason):
        print("Preserved", branch, path.name, reason, flush=True)
        return False

    terminal = finished(db, path, branch, number, head)
    if not terminal:
        return keep("thread, branch or PR watch not uniquely settled")
    identifier = branch.split("/")[1].upper()

    def done():
        issue = json.loads(command(CLI, "linear", "get-issue", "--issue", identifier))["issue"]
        return issue["identifier"] == identifier and issue["state"]["type"] == "completed"

    if not done():
        return keep("Linear not Done")
    identity = path.stat()
    for relative in OUTPUTS:
        target = path / relative
        if target.resolve() != target or mounted(path):
            return keep("link or mount")
        if not target.is_dir():
            continue

        parent = target.parent.stat()

        def safe():
            if not os.path.samestat(parent, target.parent.stat()) or target.parent.resolve() != target.parent:
                return keep("output parent replaced")
            if (not os.path.samestat(path.stat(), identity) or path.resolve() != path or mounted(path)
                    or git(path, "rev-parse", "--show-toplevel") != str(path)
                    or git(path, "branch", "--show-current") != branch
                    or git(path, "rev-parse", "HEAD") != head
                    or (path, branch, head, number) not in candidates_for_check()
                    or git(path, "status", "--porcelain", "--untracked-files=all")
                    or git(path, "ls-files", "--", relative)
                    or git(path, "check-ignore", "--", relative + "/") != relative + "/"):
                return keep("checkout changed, locked, dirty or output not ignored")
            # Stashes are shared by every checkout. Refuse this branch's
            # stashes and any stash based directly on this tip.
            for stash in git(path, "stash", "list", "--format=%P %gs").splitlines():
                if stash.startswith(head + " ") or "on " + branch + ":" in stash.lower():
                    return keep("stash")
            if not idle(path) or finished(db, path, branch, number, head) != terminal:
                return keep("busy or thread changed")
            return True

        if not safe():
            return
        if apply and not done():
            return keep("Linear changed")
        before = shutil.disk_usage(ROOT).free
        try:
            if not remove_output(path, relative, safe, apply):
                return
        except UnknownOutput:
            keep("unknown file in " + relative)
            continue
        if apply:
            print("Cleared", identifier, path.name, relative, "net bytes freed",
                  shutil.disk_usage(ROOT).free - before, flush=True)
        else:
            print("Eligible", identifier, path.name, relative, flush=True)


def completions(db):
    return dict(db.execute("""
        SELECT t.thread_id, json_array(r.ordinal, r.status, r.completed_at,
               json_extract(t.payload_json, '$.settledAt'),
               json_extract(t.payload_json, '$.pullRequests[0].snapshot.state'))
        FROM orchestration_v2_projection_threads t
        JOIN orchestration_v2_projection_runs r USING(thread_id)
        WHERE t.thread_id LIKE 'mcp:launch:%' AND r.completed_at IS NOT NULL
          AND json_extract(t.payload_json, '$.branch') LIKE 'tasks/upt-%'
          AND r.ordinal = (SELECT max(ordinal) FROM orchestration_v2_projection_runs
                           WHERE thread_id = t.thread_id)
    """))


def listen(db):
    previous = {}
    next_pressure = 0
    previous_level = 0
    while True:
        current = completions(db)
        total, _, free = shutil.disk_usage(ROOT)
        now = time.monotonic()
        level = 2 if free <= total * .10 else 1 if free <= total * .20 else 0
        pressure = level and (now >= next_pressure or level > previous_level)
        if pressure:
            try:
                sample()
            except Exception as error:
                print("Pressure check failed", type(error).__name__, flush=True)
        previous_level = level
        if pressure or current.items() - previous.items():
            command("systemctl", "--user", "start", "--no-block", "agent-tools-disk.service")
            next_pressure = now + 60
        previous = current
        time.sleep(10)


def report_problem(failed, preserved):
    # One open problem per episode. Pressure already has its own alert.
    marker = STATE.with_name("cleanup-problem")
    if not failed and preserved < 10 * GIB:
        marker.unlink(missing_ok=True)
        return
    total, _, free = shutil.disk_usage(ROOT)
    if marker.exists() or free <= total * .20:
        return
    notify("Please check worker disk cleanup.",
           f"Cleanup errors: {failed}. Measured {preserved/GIB:.1f} GiB of candidate outputs remain. "
           "Check journalctl --user -u agent-tools-disk.service for the reason before taking action.")
    marker.touch()


def main(apply):
    failed = False
    try:
        if apply:
            sample()
        else:
            measure(False)
    except Exception as error:
        print("Disk measurement or notification failed:", type(error).__name__)
        failed = True
    preserved = 0
    try:
        with closing(sqlite3.connect(f"{DATABASE.as_uri()}?mode=ro", uri=True)) as db:
            for candidate in candidates():
                try:
                    clean(db, *candidate, apply)
                    path = candidate[0]
                    if apply and path.resolve() == path and not mounted(path):
                        for relative in OUTPUTS:
                            target = path / relative
                            if target.resolve() == target and target.is_dir():
                                size = int(command("du", "-sx", "-B1", "--", target).split()[0])
                                preserved += size
                                print("Remaining", candidate[1], relative, size, "bytes")
                except Exception as error:
                    print("Preserved or incomplete", candidate[1], type(error).__name__, flush=True)
                    failed = True
    except Exception as error:
        print("Sweep failed", type(error).__name__, flush=True)
        failed = True
    if apply:
        report_problem(failed, preserved)
    return int(failed)


if __name__ == "__main__":
    if sys.argv[1:] == ["--watch"]:
        with closing(sqlite3.connect(f"{DATABASE.as_uri()}?mode=ro", uri=True)) as db:
            listen(db)
    sys.exit(main(sys.argv[1:] == ["--apply"]))
