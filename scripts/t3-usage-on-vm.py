#!/usr/bin/python3
import fcntl
import hashlib
import json
import math
import os
import re
import socket
import stat
import subprocess
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from time import monotonic, sleep


TIMESTAMP = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}"
    r"(?::[0-9]{2}(?:\.[0-9]+)?)?(?:Z|[+-][0-9]{2}:[0-9]{2})"
)
DRIVER = re.compile(r"[A-Za-z][A-Za-z0-9_-]{0,63}")
MODEL = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.+-]*(?:/[A-Za-z0-9][A-Za-z0-9_.+-]*)?(?::[A-Za-z0-9][A-Za-z0-9_.+-]*)?")
PROVIDERS = {
    "claude", "codex", "grok", "cursor", "opencode", "antigravity", "pi", "muse",
    "githubCopilot",
}
TOKEN_FIELDS = (
    "uncachedInputTokens", "cachedInputTokens", "cacheCreationTokens", "outputTokens",
)
HISTORY_TTL = timedelta(minutes=15)
HISTORY_TIMEOUT = 32
REFRESH_PAUSE = 5
MAX_REPLY_BYTES = 1_000_000
HISTORY_ERRORS = (OSError, KeyError, TypeError, ValueError, OverflowError, subprocess.SubprocessError)


def quota_timestamp(value):
    if not isinstance(value, str) or not TIMESTAMP.fullmatch(value):
        raise ValueError("Invalid timestamp in cached usage report")
    datetime.fromisoformat(value.replace("Z", "+00:00"))
    return value


def quota_count(value):
    if type(value) is not int or not 0 <= value <= 2**53 - 1:
        raise ValueError("Invalid count in cached usage report")
    return value


def public_window(window):
    kind = window["kind"]
    used = window["usedPercent"]
    if kind not in ("session", "weekly", "monthly", "other") or (
        type(used) not in (int, float) or not 0 <= used <= 100
    ):
        raise ValueError("Invalid window in cached usage report")
    public = {"kind": kind, "usedPercent": used}
    if "resetsAt" in window:
        public["resetsAt"] = quota_timestamp(window["resetsAt"])
    if "windowDurationMins" in window:
        public["windowDurationMins"] = quota_count(window["windowDurationMins"])
    return public


def public_snapshot(account, aliases):
    provider = account["driver"]
    identity = account["id"]
    if not isinstance(provider, str) or not DRIVER.fullmatch(provider) or not (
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
        "checkedAt": quota_timestamp(limits["checkedAt"]),
        "windows": [public_window(window) for window in limits["windows"]],
    }
    if "resetCredits" in limits:
        snapshot["resetCredits"] = quota_count(limits["resetCredits"]["availableCount"])
    return snapshot


def write_cache(state, path, report):
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=state, delete=False
    ) as saved:
        temporary_file = Path(saved.name)
        try:
            json.dump(report, saved, allow_nan=False)
            saved.flush()
            os.fsync(saved.fileno())
            temporary_file.replace(path)
        finally:
            temporary_file.unlink(missing_ok=True)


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
            write_cache(state, aliases_file, aliases)
    return {"cached": True, "providers": providers}


def provider_kind(value):
    if value not in PROVIDERS:
        raise ValueError("Unknown usage provider")
    return value


def money(value):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError("Invalid USD estimate")
    return value


def project_history(report, first, last, days):
    if (
        report["contractVersion"] != 6
        or report["timeZone"] != "UTC"
        or report["costKind"] != "api-equivalent"
        or report["sinceDay"] != first
        or report["untilDay"] != last
    ):
        raise ValueError("Unexpected usage history format")
    cache_status = report["cacheSavingsStatus"]
    if cache_status not in ("complete", "partial", "unavailable"):
        raise ValueError("Unknown cache savings status")

    # Distinct sessions are per source. The same session can appear in several buckets.
    sessions = {}
    incomplete = 0
    refreshing = False
    for source in report["sources"]:
        provider = provider_kind(source["fingerprint"]["provider"])
        count = quota_count(source["distinctSessions"])
        status = source["status"]
        is_refreshing = source.get("refreshing") is True
        if status != "missing" or count:
            sessions[provider] = quota_count(sessions.get(provider, 0) + count)
        incomplete += status in ("partial", "failed") or is_refreshing
        refreshing |= is_refreshing

    # Paths and fingerprints never leave this process. Combine buckets that differ
    # only by source before handing them to Home Connection.
    rows = {}
    for bucket in report["buckets"]:
        day = date.fromisoformat(bucket["day"]).isoformat()
        if not first <= day <= last or day != bucket["day"]:
            raise ValueError("Usage bucket outside the requested days")
        provider = provider_kind(bucket["provider"])
        model = bucket["model"]
        if len(model) > 128 or not MODEL.fullmatch(model):
            model = None
        key = (day, provider, model)
        if key not in rows:
            rows[key] = {
                "day": day,
                "provider": provider,
                "model": model,
                "costUsd": 0,
                "records": 0,
                "unpricedRecords": 0,
                **dict.fromkeys(TOKEN_FIELDS, 0),
            }
        row = rows[key]
        cost = money(bucket["costUsd"])
        records = quota_count(bucket["records"])
        unpriced = quota_count(bucket["unpricedRecords"])
        if cost < 0 or unpriced > records:
            raise ValueError("Invalid usage bucket")
        row["costUsd"] = money(row["costUsd"] + cost)
        row["records"] = quota_count(row["records"] + records)
        row["unpricedRecords"] = quota_count(row["unpricedRecords"] + unpriced)
        for field in TOKEN_FIELDS:
            row[field] = quota_count(row[field] + quota_count(bucket["totals"][field]))
    snapshot = {
        "days": days,
        "sinceDay": first,
        "untilDay": last,
        "readAt": quota_timestamp(report["readAt"]),
        "cacheSavingsStatus": cache_status,
        "cacheSavingsUsd": (
            None if cache_status == "unavailable" else money(report["cacheSavingsUsd"])
        ),
        "incompleteSources": incomplete,
        "pendingAccess": len(report.get("accessRequests", [])),
        "providers": [
            {"provider": provider, "sessions": count}
            for provider, count in sorted(sessions.items())
        ],
        "rows": list(rows.values()),
    }
    return snapshot, refreshing


def history_reply(snapshot, status, reason):
    if snapshot is None:
        return {"status": "unavailable", "reason": reason}
    return {"status": status, "snapshot": snapshot}


def cached_history(path):
    try:
        cached = json.loads(path.read_text(encoding="utf-8"))
        snapshot = cached["snapshot"]
        checked = datetime.fromisoformat(snapshot["readAt"].replace("Z", "+00:00"))
        now = datetime.now(timezone.utc)
        fresh = (
            cached["status"] == "fresh"
            and snapshot["untilDay"] == now.date().isoformat()
            and now - HISTORY_TTL <= checked <= now
        )
        return snapshot, fresh
    except (OSError, KeyError, TypeError, ValueError):
        return None, False


def read_history(t3, args, first, last, days, deadline):
    remaining = deadline - monotonic()
    if remaining <= 0:
        raise TimeoutError("T3 Code usage history timed out")
    report = json.loads(subprocess.check_output(
        [t3, "usage", "cost", "--since", first, "--until", last, *args],
        stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=remaining,
    ))
    snapshot, refreshing = project_history(report, first, last, days)
    if not snapshot["rows"] and not refreshing and not any(
        source["status"] in ("ok", "partial") for source in report["sources"]
    ):
        return None
    checked = datetime.fromisoformat(snapshot["readAt"].replace("Z", "+00:00"))
    if checked > datetime.now(timezone.utc) or len(json.dumps(snapshot)) > MAX_REPLY_BYTES - 128:
        raise ValueError("Invalid history snapshot")
    return snapshot, checked, refreshing


def refresh_history(t3, args, first, last, days):
    deadline = monotonic() + HISTORY_TIMEOUT
    try:
        current = read_history(t3, args, first, last, days, deadline)
    except HISTORY_ERRORS:
        return history_reply(None, "stale", "source-unavailable")
    if current is None:
        return history_reply(None, "stale", "no-history")
    snapshot, checked, refreshing = current
    if refreshing and deadline - monotonic() > REFRESH_PAUSE:
        # T3 Code refreshes some providers in the background. Give it one chance
        # to finish within the original request's time budget.
        sleep(REFRESH_PAUSE)
        try:
            updated = read_history(t3, args, first, last, days, deadline)
        except HISTORY_ERRORS:
            updated = None
        if updated is not None:
            snapshot, checked, refreshing = updated
    now = datetime.now(timezone.utc)
    stale = refreshing or checked < now - HISTORY_TTL or last != now.date().isoformat()
    return history_reply(snapshot, "stale" if stale else "fresh", None)


def read_cached_history(t3, args, state, days):
    now = datetime.now(timezone.utc)
    last = now.date().isoformat()
    first = (now.date() - timedelta(days=days - 1)).isoformat()
    saved = state / f"history-{days}.json"
    with (state / f"history-{days}.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            previous, fresh = cached_history(saved)
            return history_reply(previous, "fresh" if fresh else "stale", "scanning")
        previous, fresh = cached_history(saved)
        if fresh:
            return history_reply(previous, "fresh", None)
        report = refresh_history(t3, args, first, last, days)
        if report["status"] == "unavailable":
            return history_reply(previous, "stale", report["reason"])
        # Save a provisional read for fallback, and retry it on the next request.
        try:
            write_cache(state, saved, report)
        except OSError:
            # The page can still use the result if the state directory is full.
            pass
        return report


def history_request():
    # Older units use StandardInput=null, and older callers send no bytes.
    if not stat.S_ISSOCK(os.fstat(0).st_mode):
        return None
    with socket.socket(fileno=os.dup(0)) as request:
        request.settimeout(0.25)
        try:
            with request.makefile("rb") as incoming:
                line = incoming.readline(16)
        except TimeoutError:
            return None
        finally:
            request.setblocking(True)
    return {b"history 7\n": 7, b"history 30\n": 30}.get(line)


if __name__ == "__main__":
    # The systemd unit supplies these arguments and owns the private state directory.
    t3, *args = sys.argv[1:]
    state = Path(os.environ["STATE_DIRECTORY"])
    days = history_request()
    report = (
        read_cached_history(t3, args, state, days)
        if days is not None else read_cached_report(t3, args, state)
    )
    print(json.dumps(report, allow_nan=False))
