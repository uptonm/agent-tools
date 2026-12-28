"""Run as the T3 user. Without --apply, only measure and list candidates."""
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import time
from contextlib import closing

HOME = Path.home()
ROOT = HOME / ".t3/worktrees/agent-tools"
REPO = HOME / "projects/agent-tools"
DATABASE = HOME / ".t3/userdata/statev2.sqlite"
CLI = HOME / ".local/bin/agent-tools"
STATE = HOME / ".local/state/agent-tools-disk/sample.json"
OUTPUTS = ("node_modules", "apps/mcp/.next/cache")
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


def alert(level, free, rate):
    title = "T3 Code is nearly out of disk space." if level == 2 else "T3 Code is running low on disk space."
    steps = (f"{free/GIB:.1f} GiB free. Net growth over the recent sample was {rate/GIB:.1f} GiB/hour. "
             "Please review disk use before workers stop. Check the worker disk journal and UPT-368 "
             "before deciding whether to clear anything else.")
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
        try:
            if level > previous:
                alert(level, free, rate)
            previous = level
        finally:
            # Keep measuring even when notification delivery needs a retry.
            temp = STATE.with_suffix(".new")
            pressure = {at // REPORT_BUCKET: (at, warning_level)
                        for at, warning_level in saved.get("pressure", [])
                        if now - REPORT_HISTORY < at <= now}
            pressure[now // REPORT_BUCKET] = (now, level)
            temp.write_text(json.dumps(dict(samples=history, sent=previous,
                                            pressure=list(pressure.values()))))
            temp.replace(STATE)


def finished(db, path, branch, number):
    rows = db.execute("""
        SELECT thread_id, json_extract(payload_json, '$.branch'),
               json_extract(payload_json, '$.pullRequests')
        FROM orchestration_v2_projection_threads
        WHERE json_extract(payload_json, '$.worktreePath') = ?
    """, (str(path),)).fetchall()
    if len(rows) != 1:
        return False
    thread, recorded, pulls = rows[0]
    if recorded != branch or not thread.startswith("mcp:launch:"):
        return False
    linked = json.loads(pulls or "[]")
    if len(linked) != 1:
        return False
    pr = linked[0]
    if (pr.get("host") != "github.com" or pr.get("repository") != "uptonm/agent-tools"
            or pr.get("number") != number or (pr.get("snapshot") or {}).get("state") != "merged"):
        return False
    last = db.execute("""
        SELECT status, completed_at FROM orchestration_v2_projection_runs
        WHERE thread_id = ? ORDER BY ordinal DESC LIMIT 1
    """, (thread,)).fetchone()
    return bool(last and last[0] == "completed" and last[1] and not db.execute("""
        SELECT 1 FROM orchestration_v2_projection_runtime_requests
        WHERE thread_id = ? AND resolved_at IS NULL
        UNION ALL SELECT 1 FROM orchestration_v2_projection_runs
        WHERE thread_id = ? AND completed_at IS NULL
    """, (thread, thread)).fetchone())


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


def candidates():
    merged = dict(merges())
    for record in git(REPO, "worktree", "list", "--porcelain", "-z").split("\0\0"):
        fields = dict(item.partition(" ")[::2] for item in record.split("\0"))
        path = Path(fields.get("worktree", ""))
        branch = fields.get("branch", "").removeprefix("refs/heads/")
        head = fields.get("HEAD")
        number = merged.get((branch, head))
        if (number and "locked" not in fields and path.parent == ROOT
                and re.fullmatch("t3-[a-f0-9]+-[a-f0-9]+", path.name)
                and path.resolve() == path and any((path / p).is_dir() for p in OUTPUTS)):
            yield path, branch, head, number


def idle(path):
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            if proc.stat().st_uid != os.getuid():
                continue
            # The user manager and its PAM helper deny access to /proc.
            # Worker services have their own cgroup, outside init.scope.
            if (proc / "cgroup").read_text().strip().endswith("/init.scope"):
                continue
            for ref in (proc / "cwd", proc / "exe", *(proc / "fd").iterdir()):
                try:
                    if Path(os.readlink(ref)).is_relative_to(path):
                        return False
                except FileNotFoundError:
                    continue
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


def clean(db, path, branch, head, number, apply):
    if not finished(db, path, branch, number):
        return
    identifier = branch.split("/")[1].upper()
    issue = json.loads(command(CLI, "linear", "get-issue", "--issue", identifier))["issue"]
    if issue["identifier"] != identifier or issue["state"]["type"] != "completed":
        return
    for relative in OUTPUTS:
        target = path / relative
        if not target.is_dir() or target.resolve() != target or mounted(target):
            continue
        if (git(path, "rev-parse", "--show-toplevel") != str(path)
                or git(path, "branch", "--show-current") != branch
                or git(path, "rev-parse", "HEAD") != head
                or git(path, "status", "--porcelain", "--untracked-files=all")
                or git(path, "ls-files", "--", relative)
                or git(path, "check-ignore", "--", relative) != relative
                or not idle(path) or not finished(db, path, branch, number)):
            return
        if apply:
            before = shutil.disk_usage(ROOT).free
            remove_output(path, relative)
            change = shutil.disk_usage(ROOT).free - before
            print("Cleared", identifier, path.name, relative, f"net {change/GIB:.2f} GiB freed", flush=True)
        else:
            print("Eligible", identifier, path.name, relative, flush=True)


def remove_output(path, relative):
    # Anchor every component at a directory descriptor. Never follow a link
    # swapped into an ancestor between the eligibility check and removal.
    if path.parent != ROOT or relative not in OUTPUTS or not shutil.rmtree.avoids_symlink_attacks:
        raise ValueError("Unsafe removal")
    flags = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
    fd = os.open(ROOT, flags)
    try:
        for part in (path.name, *Path(relative).parts[:-1]):
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        shutil.rmtree(Path(relative).name, dir_fd=fd)
    finally:
        os.close(fd)


def main(apply):
    failed = False
    try:
        measure(apply)
    except Exception as error:
        print("Disk measurement or notification failed:", type(error).__name__)
        failed = True
    with closing(sqlite3.connect(f"{DATABASE.as_uri()}?mode=ro", uri=True)) as db:
        for candidate in candidates():
            try:
                clean(db, *candidate, apply)
            except Exception as error:
                print("Skipped", candidate[1], type(error).__name__)
                failed = True
    return int(failed)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:] == ["--apply"]))
