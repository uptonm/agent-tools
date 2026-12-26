import { expect, test } from "bun:test";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { homeBoxPathOf, openRequest, sealRequest } from "@agent-tools/internal";
import { usageHistoryResult } from "@agent-tools/t3-code/usage-history";
import { answer } from "../apps/cli/serve/answer";

// Run the real relay with a connected socket as stdin and stdout, as systemd does.
const listen = `
import socket, subprocess, sys
with socket.socket() as listener:
    listener.bind(("127.0.0.1", 0))
    listener.listen()
    print(listener.getsockname()[1], flush=True)
    while True:
        client, _ = listener.accept()
        with client:
            subprocess.run(sys.argv[1:], stdin=client, stdout=client, check=True)
`;

const privateText = [
  "example-account@example.test",
  "synthetic-machine-name",
  "synthetic-session-identifier",
  "/synthetic/home/.usage",
];

// Synthetic report. Both buckets include the same session and have different source paths.
const fakeT3 = `#!/usr/bin/python3
import json, sys
from datetime import datetime, timezone
from pathlib import Path

_, command, mode, since_flag, first, until_flag, last = sys.argv
assert (command, mode, since_flag, until_flag) == ("usage", "cost", "--since", "--until")
with Path("calls").open("a") as calls:
    calls.write(first + " " + last + "\\n")
if Path("offline").exists():
    sys.exit(1)

refresh_file = Path("refresh")
refresh_mode = refresh_file.read_text() if refresh_file.exists() else ""
if refresh_mode == "once":
    refresh_file.unlink()

account, host, session, path = ${JSON.stringify(privateText)}
bucket = {
    "day": first, "provider": "grok", "model": "claude-opus-example",
    "costUsd": len(Path("calls").read_text().splitlines()) if refresh_mode == "always" else 2.25,
    "records": 2, "unpricedRecords": 1, "sessions": 1,
    "totals": {
        "uncachedInputTokens": 120, "cachedInputTokens": 75, "cacheCreationTokens": 10,
        "outputTokens": 30, "reasoningTokens": 15,
    },
    "sourcePath": path, "sessionId": session,
}
print(json.dumps({
    "contractVersion": 6, "costKind": "api-equivalent", "timeZone": "UTC",
    "sinceDay": first, "untilDay": last, "readAt": datetime.now(timezone.utc).isoformat(),
    "cacheSavingsStatus": "partial", "cacheSavingsUsd": 0.25,
    "buckets": [bucket, dict(bucket, sourcePath=path + "/extra"),
                dict(bucket, day=last, model=account)],
    "sources": [
        {
            "fingerprint": {"provider": "grok", "hostId": host, "resolvedHomePath": path},
            "status": "ok", "distinctSessions": 1, "message": account,
        },
        {
            "fingerprint": {"provider": "claude", "hostId": host, "resolvedHomePath": path},
            "status": "missing", "distinctSessions": 0,
        },
        *([{
            "fingerprint": {"provider": "cursor", "hostId": host, "resolvedHomePath": path},
            "status": "ok", "distinctSessions": 0, "refreshing": True,
        }] if refresh_mode else []),
    ],
    "accessRequests": [{"provider": "codex", "instanceId": account, "paths": [path]}],
}))
`;

test("Home Connection returns only the projected T3 usage history, with private caching and honest stale or missing data", async () => {
  const directory = await mkdtemp(join(tmpdir(), "usage-history-"));
  const cli = join(directory, "fake-t3");
  const calls = join(directory, "calls");
  const cache = join(directory, "history-7.json");
  const refresh = join(directory, "refresh");
  const callCount = async () =>
    (await Bun.file(calls).text()).trim().split("\n").length;
  await Bun.write(cli, fakeT3);
  await chmod(cli, 0o700);
  const relay = Bun.spawn(
    [
      "python3",
      "-c",
      listen,
      "python3",
      join(import.meta.dir, "../scripts/t3-usage-on-vm.py"),
      cli,
    ],
    {
      cwd: directory,
      env: { ...process.env, STATE_DIRECTORY: directory },
      stdout: "pipe",
      stderr: "ignore",
    },
  );
  try {
    const { value: port } = await relay.stdout.getReader().read();
    if (!port) throw new Error("The synthetic usage relay did not start.");
    const address = `127.0.0.1:${new TextDecoder().decode(port).trim()}`;
    async function read(days: 7 | 30) {
      const request = { kind: "t3-usage-history", address, days } as const;
      const { body } = sealRequest("synthetic-tunnel-token", request);
      const opened = openRequest("synthetic-tunnel-token", body);
      expect(opened?.ask).toEqual(request);
      expect(homeBoxPathOf(request)).toBe("/v1/t3-usage-history");
      const { result } = await answer(request, async () => [], []);
      if (!result.ok) throw new Error(result.error.message);
      return usageHistoryResult.parse(result.output);
    }

    const fresh = await read(7);
    expect(fresh.status).toBe("fresh");
    if (fresh.status !== "fresh")
      throw new Error("Expected the synthetic snapshot.");
    expect(fresh.snapshot).toMatchObject({
      days: 7,
      cacheSavingsStatus: "partial",
      cacheSavingsUsd: 0.25,
      pendingAccess: 1,
      incompleteSources: 0,
      providers: [{ provider: "grok", sessions: 1 }],
      rows: [
        {
          provider: "grok",
          model: "claude-opus-example",
          costUsd: 4.5,
          records: 4,
          unpricedRecords: 2,
          uncachedInputTokens: 240,
          cachedInputTokens: 150,
          cacheCreationTokens: 20,
          outputTokens: 60,
        },
        { provider: "grok", model: null },
      ],
    });
    const originals = await Bun.file(cache).text();
    for (const value of privateText) {
      expect(originals).not.toContain(value);
      expect(JSON.stringify(fresh)).not.toContain(value);
    }

    expect(await read(7)).toEqual(fresh);
    expect(await callCount()).toBe(1);
    const month = await read(30);
    expect(month.status).toBe("fresh");
    if (month.status !== "fresh")
      throw new Error("Expected the 30-day snapshot.");
    expect(month.snapshot.days).toBe(30);
    expect(Date.parse(month.snapshot.sinceDay)).toBeLessThan(
      Date.parse(fresh.snapshot.sinceDay),
    );
    expect(month.snapshot.untilDay).toBe(fresh.snapshot.untilDay);

    const older = {
      ...fresh.snapshot,
      sinceDay: "2025-12-26",
      untilDay: "2026-01-01",
      readAt: "2026-01-01T00:00:00Z",
    };
    const seedOlder = () =>
      Bun.write(cache, JSON.stringify({ status: "fresh", snapshot: older }));

    await seedOlder();
    await Bun.write(refresh, "once");
    const refreshed = await read(7);
    expect(refreshed).toMatchObject({
      status: "fresh",
      snapshot: { incompleteSources: 0, untilDay: fresh.snapshot.untilDay },
    });
    expect(await Bun.file(cache).json()).toEqual(refreshed);
    expect(await read(7)).toEqual(refreshed);
    expect(await callCount()).toBe(4);

    await seedOlder();
    await Bun.write(refresh, "always");
    const provisional = await read(7);
    expect(provisional).toMatchObject({
      status: "stale",
      snapshot: {
        incompleteSources: 1,
        untilDay: fresh.snapshot.untilDay,
        rows: [expect.objectContaining({ costUsd: 12 }), expect.any(Object)],
      },
    });
    expect(await Bun.file(cache).json()).toEqual(provisional);
    expect(await callCount()).toBe(6);
    await rm(refresh);
    expect(await read(7)).toMatchObject({
      status: "fresh",
      snapshot: { incompleteSources: 0 },
    });
    expect(await callCount()).toBe(7);

    await seedOlder();
    await Bun.write(join(directory, "offline"), "");
    expect(await read(7)).toEqual({ status: "stale", snapshot: older });
    await rm(join(directory, "history-30.json"));
    expect(await read(30)).toEqual({
      status: "unavailable",
      reason: "source-unavailable",
    });
    expect(
      connectors
        .find(({ service }) => service === "t3-code")
        ?.tools.map(({ name }) => name),
    ).toEqual(["t3_usage_limits"]);
  } finally {
    relay.kill();
    await relay.exited;
    await rm(directory, { recursive: true, force: true });
  }
}, 20_000);
