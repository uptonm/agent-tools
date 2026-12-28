import { expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import type { ToolContext } from "@agent-tools/internal";
import type { ApiCall } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { bindSend, send } from "../packages/github/api/send";
import { startInProcess } from "./app-in-process";
import { addAgent, requestIn } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { installedRepos, REPO } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { switchReposOn } from "./switch-repos-on";

const catalog = await loadApi(github);
if (!catalog) throw new Error("Missing GitHub catalog.");
const path = "/repos/{owner}/{repo}/notifications";
const notifications = catalog.api.calls.find(
  (c) => c.method === "GET" && c.path === path,
);
const languages = catalog.api.calls.find(
  (c) => c.path === "/repos/{owner}/{repo}/languages",
);
if (!notifications || !languages) throw new Error("Missing GitHub tools.");
const input = { owner: "octo", repo: "widgets" };
const target = `/repos/${REPO}/notifications`;

test("only the catalog read can bind the personal sender, without aliases or previews", async () => {
  const modes = catalog.tools.filter(
    (t) => t.apiDetails?.authentication === "Personal access token",
  );
  expect(modes.map((t) => t.name)).toEqual([notifications.name]);
  for (const call of [
    { ...notifications, name: languages.name },
    { ...notifications, method: "PUT" as const },
    { ...notifications, path: languages.path },
    { ...notifications, before: notifications },
    { ...notifications },
  ])
    expect(() => bindSend(call, input)).toThrow();
  for (const repo of ["%77idgets", "widgets/..", "widgets ", ".."])
    expect(() => bindSend(notifications, { ...input, repo })).toThrow();
  let reads = 0;
  const context: ToolContext = {
    userId: OWNER,
    keys: {
      async read() {
        reads++;
        return {};
      },
    },
    async githubNotificationsToken() {
      reads++;
      return "fake";
    },
  };
  const bound = bindSend(notifications, input);
  const request = {
    method: "GET" as const,
    path: target,
    query: new URLSearchParams(),
  };
  for (const changed of [
    { method: "POST" as const },
    { path: `${target}/` },
    { path: target.replace("widgets", "other") },
    { path: target.replace("widgets", "%77idgets") },
    { headers: { aUtHoRiZaTiOn: "fake" } },
    { body: "{}" },
  ])
    await expect(bound({ ...request, ...changed }, context)).rejects.toThrow();
  await expect(
    send(request, { userId: OWNER, keys: context.keys }),
  ).rejects.toThrow();
  await expect(
    bindSend(languages, input)(
      { ...request, path: `/repos/${REPO}/languages` },
      context,
    ),
  ).rejects.toThrow();
  expect(reads).toBe(0);
});

test("permission gates, credential isolation and rotation during an approved notifications read", async () => {
  const fake = startFakeGithub();
  const undo = rerouteGithub(fake.url);
  const { database, stop } = await startInProcess();
  const original = globalThis.fetch;
  const sends: string[] = [];
  let status = 200;
  let duringLookup: (() => Promise<void>) | undefined;
  const token = `ghp_${"SentinelA".repeat(4)}`;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      if (url.pathname.endsWith("/access_tokens") && duringLookup) {
        const race = duringLookup;
        duringLookup = undefined;
        await race();
      }
      if (
        url.pathname === target ||
        url.pathname.endsWith("/languages") ||
        auth.startsWith("Bearer ghp_")
      ) {
        sends.push(
          [
            url.origin,
            url.pathname,
            init?.method,
            init?.redirect,
            auth === `Bearer ${token}`
              ? "personal"
              : auth.startsWith("Bearer ghs_")
                ? "app"
                : "unexpected",
          ].join(" "),
        );
        return Response.json(
          {
            subject: "Thread",
            echo: auth,
            ...(status !== 200 && { error: "upstream-private" }),
          },
          { status, headers: { location: "https://redirect.invalid" } },
        );
      }
      if (url.hostname !== "api.github.com" || url.pathname === "/user")
        throw new Error("Unexpected destination");
      return original(input, init);
    },
    original,
  );
  try {
    const { app: installed, pem } = fake.register({ permissions: PERMISSIONS });
    installed.isInstalled = true;
    process.env.GITHUB_APP_ID = String(installed.id);
    process.env.GITHUB_PRIVATE_KEY = pem;
    const { saveConnection } = await import("../apps/mcp/db/connections");
    const { changePersonalToken, personalVersion, expiryRange } = await import(
      "../apps/mcp/db/github-personal"
    );
    const { findAgent, changePermissions } = await import(
      "../apps/mcp/db/agents"
    );
    const { callTool } = await import("../apps/mcp/calls/call-tool");
    const { approve, describeRequest } = await import(
      "../apps/mcp/approvals/decide"
    );
    const { readRequest } = await import("../apps/mcp/db/approvals");
    const agentId = await addAgent(database, "Inbox");
    await saveConnection(OWNER, "github", {
      installationId: String(installed.id * 10),
    });
    const repo = installedRepos.find((r) => r.full_name === REPO);
    if (!repo) throw new Error("Missing fixture");
    await switchReposOn(database, OWNER, repo);
    const call = async (
      tool: ApiCall = notifications,
      values: Record<string, unknown> = input,
    ) => {
      const caller = await findAgent(OWNER, agentId);
      if (!caller) throw new Error("Missing agent");
      return callTool(caller, "mcp", tool.name, values);
    };
    const set = async (setting: "ask" | "allow" | "off") =>
      changePermissions(OWNER, agentId, {
        tool: notifications.name,
        setting,
        since: notifications.since,
      });
    expect(await call()).toMatchObject({
      ok: false,
      error: { code: "not_allowed" },
    });
    await set("ask");
    expect(await call()).toMatchObject({
      ok: false,
      error: { code: "missing_key" },
    });
    expect(
      (await database.query("select id from approvals")).rows,
    ).toHaveLength(0);
    const values = { token, name: "Inbox", expiry: expiryRange().max };
    expect(await changePersonalToken(OWNER, undefined, values)).toBe(true);
    await set("allow");
    for (const other of [
      { ...input, Authorization: "fake" },
      { ...input, headers: { authorization: "fake" } },
      { ...input, owner: "other" },
      { ...input, repo: "repo-0" },
    ])
      expect((await call(notifications, other)).ok).toBe(false);
    expect(sends).toEqual([]);
    await changePermissions(OWNER, agentId, {
      tool: languages.name,
      setting: "allow",
      since: languages.since,
    });
    const reads: ApiCall[] = [notifications, languages];
    for (status of [200, 302, 401, 403]) {
      for (const tool of reads) {
        const result = await call(tool);
        expect(result.ok).toBe(status === 200);
        if (result.ok) expect(JSON.stringify(result)).toContain("Thread");
        expect(JSON.stringify(result)).not.toMatch(/ghp_|ghs_/);
        expect(JSON.stringify(result)).not.toContain("upstream-private");
        expect(sends.splice(0)).toEqual([
          `https://api.github.com /repos/${REPO}/${tool === notifications ? "notifications GET manual personal" : "languages GET manual app"}`,
        ]);
      }
    }
    const log = await database.query(
      "select input->>'Authentication' as mode, agent_id from activity where error_code is null",
    );
    expect(log.rows).toEqual(
      expect.arrayContaining(
        ["GitHub App installation", "Personal access token"].map((mode) => ({
          mode,
          agent_id: agentId,
        })),
      ),
    );
    status = 200;
    await set("ask");
    for (const [page, action] of [
      "approve",
      "off",
      "rotate",
      "disconnect",
    ].entries()) {
      const id = requestIn(
        await call(notifications, {
          ...input,
          page: page + 1,
        }),
      );
      const request = await readRequest(OWNER, id);
      if (!request) throw new Error("Missing approval");
      const shown = await describeRequest(request);
      if (!shown) throw new Error(`No preview ${action} ${request.status}`);
      const version = await personalVersion(OWNER);
      if (action === "approve") {
        const decision = await approve(OWNER, id, shown.seen);
        expect(decision).toMatchObject({
          status: "done",
          result: { ok: true },
        });
        expect(sends.splice(0)).toEqual([
          `https://api.github.com ${target} GET manual personal`,
        ]);
        continue;
      }
      if (action === "off") await set("off");
      else
        duringLookup = async () => {
          expect(
            await changePersonalToken(
              OWNER,
              version,
              action === "rotate"
                ? { ...values, token: `ghp_${"SentinelB".repeat(4)}` }
                : undefined,
            ),
          ).toBe(true);
        };
      const decision = await approve(OWNER, id, shown.seen);
      expect("result" in decision && decision.result?.ok).toBeFalsy();
      expect(duringLookup).toBeUndefined();
      expect(sends).toEqual([]);
      if (action === "off") await set("ask");
    }
    expect(await personalVersion(OWNER)).toBeUndefined();
  } finally {
    globalThis.fetch = original;
    undo();
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_PRIVATE_KEY;
    await stop();
    await fake.stop();
  }
}, 30000);
