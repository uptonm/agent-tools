import { expect, spyOn, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { needs, sealRequest } from "@agent-tools/internal";
import { z } from "zod";
import { loginFileIn } from "../apps/cli/saved-login";
import { hashOf } from "../apps/mcp/db/hash";
import { createT3CodeClient } from "../packages/t3-code/client";
import { startInProcess } from "./app-in-process";
import { buildCli, startServe } from "./cli-binary";
import { OWNER } from "./fake-clerk";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { freePort } from "./postgres";

test("a scoped daemon carries queue and home requests only within its live enrollment", async () => {
  const { database, stop } = await startInProcess();
  const { POST: manage } = await import("../apps/mcp/app/api/daemons/route");
  const { POST: beat } = await import(
    "../apps/mcp/app/api/daemons/heartbeat/route"
  );
  const { POST: legacy } = await import(
    "../apps/mcp/app/api/home-box/token/route"
  );
  const { saveHomeBox } = await import("../apps/mcp/db/home-box");
  const { openHomeBox, askHomeBox } = await import(
    "../apps/mcp/home-box/request"
  );
  const { relayFor } = await import("../apps/mcp/home-box/relay");
  const home = await mkdtemp(join(tmpdir(), "daemon-"));
  const app = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      return new URL(request.url).pathname === "/api/daemons/heartbeat"
        ? beat(request)
        : new Response(null, { status: 404 });
    },
  });
  const assistant = startFakeHomeAssistant();
  const real = globalThis.fetch;
  const origin = "https://relay.example.com";
  let sent = 0;
  const mock = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (url: string | URL | Request, init?: RequestInit) => {
        if (String(url).startsWith(`${origin}/.well-known/`))
          return Response.json({
            resource_name: "T3 Code",
            resource: `${origin}/mcp`,
            authorization_servers: [origin],
          });
        if (String(url) === `${origin}/mcp`) {
          sent++;
          expect(new Headers(init?.headers).get("authorization")).toBe(
            "Bearer synthetic",
          );
          return Response.json({
            result: { structuredContent: { seen: true } },
          });
        }
        return real(url, init);
      },
      { preconnect: real.preconnect },
    ),
  );
  let daemon: Awaited<ReturnType<typeof startServe>> | undefined;
  try {
    const owner = "atm_owner";
    const token = "atm_daemon";
    const { rows } = await database.query(
      "insert into machines(user_id,name,system,token_hash,is_home_connection) values ($1,'test','linux',$2,true),($1,'owner','linux',$3,false) returning id,is_home_connection",
      [OWNER, hashOf(token), hashOf(owner)],
    );
    const id = rows.find((r) => r.is_home_connection).id;
    const port = await freePort();
    const address = `http://127.0.0.1:${port}`;
    await saveHomeBox(OWNER, {
      machineId: id,
      address,
      accessId: "test",
      accessSecret: "secret",
      accessExpiresOn: null,
    });
    const request = (key: string, body: unknown) =>
      new Request(app.url, {
        method: "POST",
        headers: { authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
      });
    const report = {
      code: "test",
      release: 1,
      capabilities: ["home-services"],
    };
    const enroll = {
      action: "enroll",
      id,
      allowed: ["queue-worker", "home-services"],
    };
    expect((await beat(request(token, report))).status).toBe(403);
    expect((await manage(request(token, enroll))).status).toBe(403);
    expect((await manage(request(owner, enroll))).status).toBe(204);
    expect(
      (
        await manage(
          request(owner, { ...enroll, allowed: ["host-operations"] }),
        )
      ).status,
    ).toBe(409);
    expect(await (await legacy(request(token, {}))).json()).toEqual({
      token: null,
    });
    expect(
      (await beat(request(token, { ...report, capabilities: ["usage"] })))
        .status,
    ).toBe(403);
    expect(
      (
        await beat(
          request(token, { ...report, capabilities: ["host-operations"] }),
        )
      ).status,
    ).toBe(403);
    expect(
      (await beat(request(token, { ...report, capabilities: ["shell"] })))
        .status,
    ).toBe(400);
    const rollback = { action: "restore-legacy", id };
    expect((await manage(request(token, rollback))).status).toBe(403);
    expect((await manage(request(owner, rollback))).status).toBe(204);
    expect((await beat(request(token, report))).status).toBe(403);
    expect(
      (await (await legacy(request(token, {}))).json()).token,
    ).toBeTruthy();
    expect(await relayFor(OWNER)("t3_environment_read", {})).toBeUndefined();
    expect((await manage(request(owner, enroll))).status).toBe(204);
    const box = await openHomeBox(OWNER);
    const read = async () =>
      (
        await askHomeBox(
          box,
          {
            kind: "call",
            service: "assistant",
            userId: OWNER,
            saved: { address: assistant.address, token: ASSISTANT_TOKEN },
            tool: "assistant_get_config",
            input: {},
            effect: "read",
          },
          { name: "config", isRead: true },
        )
      ).output();
    await expect(read()).rejects.toThrow();
    const cli = join(home, "agent-tools");
    await buildCli(cli, undefined, 123);
    await Bun.write(
      loginFileIn(home),
      JSON.stringify({ app: app.url.origin, token }),
    );
    daemon = await startServe(cli, {
      home,
      port,
      capabilities: enroll.allowed.join(","),
    });
    const list = async () =>
      (await manage(request(owner, { action: "list" }))).json();
    expect(await list()).toMatchObject([
      {
        id,
        online: true,
        report: { capabilities: enroll.allowed, release: 123 },
      },
    ]);
    const client = createT3CodeClient(
      { address: origin, accessToken: "synthetic" },
      relayFor(OWNER),
    );
    const look = () =>
      client.look("t3_environment_read", {}, z.object({ seen: z.boolean() }));
    expect(await look()).toEqual({ seen: true });
    expect(sent).toBe(1);
    expect(await read()).toBeDefined();
    expect(assistant.calls).toHaveLength(1);
    const usage = {
      kind: "t3-usage-history",
      address: "synthetic",
      days: 7,
    } as const;
    expect(needs(usage)).toBe("usage");
    const direct = () =>
      real(`${address}/v1/t3-usage-history`, {
        method: "POST",
        body: sealRequest(box.token, usage).body,
      });
    expect((await direct()).status).toBe(401);
    await database.query("update daemons set seen=now()-interval '5 minutes'");
    await expect(read()).rejects.toThrow();
    expect((await beat(request(token, report))).status).toBe(200);
    await expect(look()).rejects.toThrow();
    expect(
      (await manage(request(token, { action: "revoke", id }))).status,
    ).toBe(403);
    expect(
      (await manage(request(owner, { action: "revoke", id }))).status,
    ).toBe(204);
    expect((await beat(request(token, report))).status).toBe(401);
    expect((await manage(request(owner, rollback))).status).toBe(409);
    expect((await manage(request(owner, enroll))).status).toBe(409);
    const replay = await real(`${address}/v1/ask`, {
      method: "POST",
      body: sealRequest(box.token, { kind: "hello" }).body,
    });
    expect(replay.ok).toBe(false);
    expect((await legacy(request(token, {}))).status).toBe(401);
    await expect(read()).rejects.toThrow();
    await expect(look()).rejects.toThrow();
    expect(sent).toBe(1);
    expect(assistant.calls).toHaveLength(1);
    expect(await list()).toMatchObject([{ online: false }]);
    expect(daemon.output()).not.toContain(ASSISTANT_TOKEN);
  } finally {
    mock.mockRestore();
    await daemon?.stop();
    await assistant.stop();
    await app.stop(true);
    await stop();
    await rm(home, { recursive: true, force: true });
  }
}, 30000);
