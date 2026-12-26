#!/usr/bin/python3
import fcntl
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path


def public_snapshot(account, aliases):
    provider = account["driver"]
    identity = account["id"]
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9._-]*", provider) or not (
        isinstance(identity, str) and identity
    ):
        raise ValueError("Invalid provider or instance in cached usage report")
    # Keep the lookup local. The reply only gets the assigned number.
    lookup = hashlib.sha256(json.dumps([provider, identity]).encode()).hexdigest()
    instance = aliases.setdefault(lookup, len(aliases) + 1)
    limits = account["limits"]
    snapshot = {
        "provider": provider,
        "instanceNumber": instance,
        "checkedAt": limits["checkedAt"],
        "windows": [
            {
                name: window[name]
                for name in ("kind", "usedPercent", "resetsAt", "windowDurationMins")
                if name in window
            }
            for window in limits["windows"]
        ],
    }
    if "resetCredits" in limits:
        snapshot["resetCredits"] = limits["resetCredits"]["availableCount"]
    return snapshot


def read_cached_report(t3, args, state):
    report = json.loads(
        subprocess.check_output([t3, "usage", "limits", *args], stdin=subprocess.DEVNULL)
    )
    if report.get("cached") is not True or not isinstance(report.get("accounts"), list):
        raise ValueError("Expected a cached usage report")
    aliases_file = state / "aliases.json"
    with (state / "aliases.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            aliases = json.loads(aliases_file.read_text(encoding="utf-8"))
        except FileNotFoundError:
            aliases = {}
        previous_count = len(aliases)
        providers = [
            public_snapshot(account, aliases)
            for account in report["accounts"]
            if "sourceLabel" in account and account["sourceLabel"] is None
        ]
        if len(aliases) != previous_count:
            with tempfile.NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=state, delete=False
            ) as saved:
                temporary_file = Path(saved.name)
                try:
                    json.dump(aliases, saved)
                    saved.flush()
                    os.fsync(saved.fileno())
                    temporary_file.replace(aliases_file)
                finally:
                    temporary_file.unlink(missing_ok=True)
    return {"cached": True, "providers": providers}


if __name__ == "__main__":
    # The systemd unit supplies these arguments and owns the private state directory.
    t3, *args = sys.argv[1:]
    state = Path(os.environ["STATE_DIRECTORY"])
    print(json.dumps(read_cached_report(t3, args, state), allow_nan=False))
