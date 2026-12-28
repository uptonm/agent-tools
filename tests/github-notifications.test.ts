import { expect, setSystemTime, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { github } from "@agent-tools/github";
import { personalNames, personalRoute } from "@agent-tools/github/personal";
import { foundToolsSchema, type ToolContext } from "@agent-tools/internal";
import type { ApiCall } from "@agent-tools/internal/api";
import { renderToStaticMarkup } from "react-dom/server";
import { loadApi } from "../apps/mcp/access/api-catalog";
import {
  bindSend,
  permissionsForCall,
  send,
} from "../packages/github/api/send";

import { startInProcess } from "./app-in-process";
import { buildCli } from "./cli-binary";
import { addAgent, requestIn } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { installedRepos, REPO } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { connectAs } from "./mcp-caller";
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
const stargazers = catalog.api.calls.find(
  (call) => call.path === "/repos/{owner}/{repo}/stargazers",
);
if (!notifications || !languages || !stargazers)
  throw new Error("Missing GitHub tools.");
const input = { owner: "octo", repo: "widgets" };
const target = `/repos/${REPO}/notifications`;

test("all 913 GitHub tools have one route and installation requests omit user grants", async () => {
  const { credentialFor, appCredential, personalCredential } = await import(
    "../apps/mcp/calls/github-credentials"
  );
  const tools = [...github.tools, ...catalog.tools];
  expect(new Set(tools.map((tool) => tool.name)).size).toBe(913);
  const counts = {
    "GitHub App installation": 0,
    "Personal access token": 0,
    Retired: 0,
  };
  for (const tool of tools) {
    const credential = credentialFor(
      tool,
      appCredential(true),
      personalCredential(undefined),
    );
    counts[credential.route]++;
    if (tool.fromApi)
      expect(tool.apiDetails?.authentication).toBe(credential.route);
    if (credential.route === "Retired")
      expect(credential.state).toBe("blocked");
  }
  expect(counts).toEqual({
    "GitHub App installation": 863,
    "Personal access token": 44,
    Retired: 6,
  });
  for (const call of catalog.api.calls) {
    if (
      catalog.byName.get(call.name)?.apiDetails?.authentication !==
      "GitHub App installation"
    )
      continue;
    const grants = permissionsForCall(call);
    expect(
      Object.keys(grants).filter((name) =>
        [
          "keys",
          "watching",
          "starring",
          "private_repository_invitations",
        ].includes(name),
      ),
    ).toEqual([]);
    if (
      [
        "/users/{username}/starred",
        "/users/{username}/subscriptions",
        "/users/{username}/keys",
      ].includes(call.path)
    )
      expect(grants).toEqual({ metadata: "read" });
  }
});

test("only reviewed catalog calls can bind the personal sender, without aliases or previews", async () => {
  const modes = catalog.tools.filter(
    (t) => t.apiDetails?.authentication === "Personal access token",
  );
  expect(modes).toHaveLength(44);
  expect(modes.map((t) => t.name).sort()).toEqual([...personalNames].sort());
  for (const [pattern, scope, count] of [
    [/_notifications/, "notifications", 2],
    [/_codespaces_/, "codespace", 6],
    [/_projects_/, "project", 12],
    [/_billing_/, "user", 4],
    [/_packages_delete_/, "read:packages, delete:packages", 4],
    [/_packages_restore_/, "read:packages, write:packages", 4],
    [/_packages_(get|list)_/, "read:packages", 10],
    [/_list_(watchers|stargazers)_/, "repo", 2],
  ] as const) {
    const group = modes.filter((tool) => pattern.test(tool.name));
    expect(group).toHaveLength(count);
    for (const tool of group) {
      expect(tool.hasPreview).toBe(false);
      expect(tool.apiDetails?.personalScopes).toBe(scope);
    }
  }
  const retired = catalog.tools.filter(
    (t) => t.apiDetails?.authentication === "Retired",
  );
  expect(retired).toHaveLength(6);
  for (const tool of retired)
    expect(() => tool.check(input)).toThrow("retired Source Imports");
  for (const call of [
    { ...notifications, name: languages.name },
    { ...stargazers, name: "github_api_missing_review" },
    { ...notifications, needs: ["repo"] },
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
    { query: new URLSearchParams("page=9") },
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
  const appRequest = { ...request, path: `/repos/${REPO}/languages` };
  const appSend = bindSend(languages, input, () => appRequest);
  await expect(
    appSend(request, { userId: OWNER, keys: context.keys }),
  ).rejects.toThrow();
  expect(() => bindSend({ ...languages }, input)).toThrow();
  expect(reads).toBe(0);
});

test("permission gates, credential isolation and rotation during an approved notifications read", async () => {
  const fake = startFakeGithub();
  const undo = rerouteGithub(fake.url);
  const { database, stop } = await startInProcess();
  const original = globalThis.fetch;
  const sends: string[] = [];
  let status = 200;
  let sentHeaders: Record<string, string> = {};
  let collaborator = false;
  let accountType = "User";
  let markBody: BodyInit | null | undefined;
  const stargazerSends: string[] = [];
  const consoleError = spyOn(console, "error");
  const consoleWarn = spyOn(console, "warn");
  const consoleLog = spyOn(console, "log");
  let duringLookup: (() => Promise<void>) | undefined;
  const token = `ghp_${"SentinelA".repeat(4)}`;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      if (url.pathname === "/user") return original(input, init);
      if (url.pathname.endsWith("/access_tokens") && duringLookup) {
        const race = duringLookup;
        duringLookup = undefined;
        await race();
      }
      if (url.pathname === `/repos/${REPO}/stargazers`) {
        stargazerSends.push(
          auth === `Bearer ${token}` ? "personal" : "unexpected",
        );
        return collaborator
          ? Response.json([{ login: "example-stargazer" }])
          : Response.json(
              {
                message: "Resource not accessible by integration",
                echo: token,
              },
              { status: 403 },
            );
      }
      if (
        url.pathname === target ||
        url.pathname.endsWith("/languages") ||
        auth.startsWith("Bearer ghp_")
      ) {
        if (init?.method === "PUT") markBody = init.body;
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
          {
            status,
            headers: { location: "https://redirect.invalid", ...sentHeaders },
          },
        );
      }
      if (url.hostname !== "api.github.com" || url.pathname === "/user")
        throw new Error("Unexpected destination");
      const reply = await original(input, init);
      if (
        url.pathname.startsWith("/app/installations/") &&
        !url.pathname.endsWith("/access_tokens") &&
        reply.ok
      ) {
        const data = await reply.json();
        return Response.json({
          ...data,
          account: { ...data.account, type: accountType },
        });
      }
      return reply;
    },
    original,
  );
  try {
    const { app: installed, pem } = fake.register({ permissions: PERMISSIONS });
    installed.isInstalled = true;
    process.env.GITHUB_APP_ID = String(installed.id);
    process.env.GITHUB_PRIVATE_KEY = pem;
    const { saveConnection } = await import("../apps/mcp/db/connections");
    const { changePersonalToken, personalMetadata, personalVersion } =
      await import("../apps/mcp/db/github-personal");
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
    const { dispatchTool } = await import("../apps/mcp/calls/dispatch-tool");
    const { listTools } = await import("../apps/mcp/agent-tools/catalog");
    const { PersonalToken } = await import(
      "../apps/mcp/app/(modules)/connectors/[service]/personal-token"
    );
    const { State } = await import(
      "../apps/mcp/app/(modules)/connectors/[service]/state"
    );
    const findCaller = async () => {
      const caller = await findAgent(OWNER, agentId);
      if (!caller) throw new Error("Missing agent");
      return caller;
    };
    const scan = (value: unknown) => {
      expect(JSON.stringify(value)).not.toContain(token);
      expect(JSON.stringify(value)).not.toContain("upstream-private");
    };
    const discover = async (
      access: "allow" | "ask",
      state: string,
      reason: string,
    ) => {
      const caller = await findCaller();
      const cli = await dispatchTool(caller, "cli", "find_tools", {
        query: notifications.name,
      });
      if (!cli.ok) throw new Error(cli.error.message);
      expect(foundToolsSchema.parse(cli.output).tools[0]).toMatchObject({
        name: notifications.name,
        access,
        githubCredential: { state, reason: expect.stringContaining(reason) },
      });
      const client = await connectAs(caller);
      try {
        const mcp = await client.callTool({
          name: "find_tools",
          arguments: { query: notifications.name },
        });
        expect(JSON.stringify(mcp)).toContain(
          `Agent Tools access ${access}. GitHub credential ${state}`,
        );
        expect(JSON.stringify(mcp)).toContain(reason);
        scan([cli, mcp]);
      } finally {
        await client.close();
      }
    };
    const connectorState = async () =>
      renderToStaticMarkup(await State({ connector: github, userId: OWNER }));
    const form = async () =>
      renderToStaticMarkup(await PersonalToken({ userId: OWNER }));
    const call = async (
      tool: ApiCall = notifications,
      values: Record<string, unknown> = input,
    ) => {
      return callTool(await findCaller(), "mcp", tool.name, values);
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
    const off = await listTools.run(
      { tool: notifications.name },
      {
        userId: OWNER,
        calledBy: { agentId },
        keys: { read: async () => ({}) },
      },
    );
    expect(off).toMatchObject({
      groups: [
        {
          tools: [
            {
              access: "off",
              githubCredential: {
                state: "blocked",
                reason: expect.stringContaining("Needs GitHub PAT"),
              },
            },
          ],
        },
      ],
    });
    await set("ask");
    await discover("ask", "blocked", "Needs GitHub PAT");
    expect(await connectorState()).toContain("Partially available");
    expect(await connectorState()).not.toContain("Working");
    expect(await form()).toContain("Add token");
    expect(await call()).toMatchObject({
      ok: false,
      error: {
        code: "missing_key",
        message: expect.stringContaining("Needs GitHub PAT"),
      },
    });
    expect(
      (await database.query("select id from approvals")).rows,
    ).toHaveLength(0);
    const values = { token };
    const expiry = new Date(fake.personal.expiry).toISOString();
    expect(await changePersonalToken(OWNER, undefined, values)).toBe(true);
    await set("allow");
    await discover("allow", "unchecked", "Token saved");
    try {
      setSystemTime(new Date(expiry));
      await discover("allow", "blocked", "Replace token");
      expect(await form()).toContain(`Expired ${expiry}`);
      expect(await call()).toMatchObject({
        ok: false,
        error: {
          code: "missing_key",
          message: expect.stringContaining("expired"),
        },
      });
      expect(sends).toEqual([]);
    } finally {
      setSystemTime();
    }
    const savedForm = await form();
    expect(savedForm).toContain("Replace token");
    expect(savedForm).toContain("Agent Tools dual auth");
    expect(savedForm).toContain(`Expires ${expiry}`);
    scan(savedForm);
    const old = await personalVersion(OWNER);
    if (!old) throw new Error("Missing expiring token");
    const { observePersonalToken } = await import(
      "../apps/mcp/db/github-personal"
    );
    await observePersonalToken(OWNER, old, "rejected");
    expect(await connectorState()).toContain("Partially available");
    fake.personal.omitExpiry = true;
    expect(
      await changePersonalToken(OWNER, await personalVersion(OWNER), values),
    ).toBe(true);
    await observePersonalToken(OWNER, old, "rejected");
    expect((await personalMetadata(OWNER))?.observation).toBeUndefined();
    expect(await personalMetadata(OWNER)).toMatchObject({
      expiry: null,
      scopes: fake.personal.scopes,
    });
    expect(await form()).toContain("Verified scopes");
    expect(await form()).toContain("No expiry");
    scan(await form());
    expect(await connectorState()).not.toContain("Partially available");
    // Even an agent setting left on for a retired import cannot make a live route unavailable.
    for (const tool of catalog.api.calls.filter(
      (t) =>
        catalog.byName.get(t.name)?.apiDetails?.authentication === "Retired",
    )) {
      await changePermissions(OWNER, agentId, {
        tool: tool.name,
        setting: "ask",
        since: tool.since,
      });
    }
    const { connectorsAnswer } = await import("../apps/mcp/connectors/tools");
    const availability = () =>
      connectorsAnswer(
        "connectors_get",
        { service: "github" },
        { userId: OWNER },
      );
    expect(await availability()).toMatchObject({
      connector: {
        state: "App connected",
        partiallyAvailable: false,
        notifications: { state: "unchecked" },
      },
    });
    await discover("allow", "unchecked", "Token saved");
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
        if (status === 403 && tool === languages)
          expect(JSON.stringify(result)).toContain(
            "GET /repos/{owner}/{repo}/languages",
          );
        expect(JSON.stringify(result)).not.toMatch(/ghp_|ghs_/);
        expect(JSON.stringify(result)).not.toContain("upstream-private");
        expect(sends.splice(0)).toEqual([
          `https://api.github.com /repos/${REPO}/${tool === notifications ? "notifications GET manual personal" : "languages GET manual app"}`,
        ]);
      }
      if (status === 401) await discover("allow", "blocked", "Replace token");
    }
    await discover("allow", "blocked", "HTTP 403");
    expect(await availability()).toMatchObject({
      connector: {
        state: "Partially available",
        notifications: {
          state: "blocked",
          reason: expect.stringContaining("HTTP 403"),
        },
      },
    });
    expect(await connectorState()).toContain("Partially available");

    for (const [http, headers, code, reason] of [
      [403, { "x-ratelimit-remaining": "0" }, "rate_limited", "rate-limited"],
      [429, {}, "rate_limited", "rate-limited"],
      [
        403,
        { "x-github-sso": `required; url=https://example.invalid/${token}` },
        "not_allowed",
        "SSO",
      ],
      [404, {}, "not_found", "could not find the repository"],
      [
        403,
        { "x-oauth-scopes": "repo" },
        "unauthorized",
        "lacks the notifications scope",
      ],
    ] as const) {
      status = http;
      sentHeaders = headers;
      const result = await call();
      expect(result).toMatchObject({
        ok: false,
        error: { code, message: expect.stringContaining(reason) },
      });
      scan(result);
      expect(sends.splice(0)).toHaveLength(1);
    }
    sentHeaders = {};
    status = 200;
    scan(await call());
    expect(sends.splice(0)).toHaveLength(1);
    await discover("allow", "usable", "GitHub accepted");
    const mcp = await connectAs(await findCaller());
    try {
      const reply = await mcp.callTool({
        name: "call_tool",
        arguments: {
          name: notifications.name,
          input,
        },
      });
      expect(reply.isError).toBeFalsy();
      expect(JSON.stringify(reply)).toContain("Thread");
      scan(reply);
      expect(sends.splice(0)).toHaveLength(1);
    } finally {
      await mcp.close();
    }

    const folder = await mkdtemp(join(tmpdir(), "github-notifications-cli-"));
    const site = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        const name = new URL(request.url).pathname.split("/").at(-1);
        if (name !== "find_tools" && name !== "call_tool")
          return new Response(null, { status: 404 });
        return Response.json(
          await dispatchTool(
            await findCaller(),
            "cli",
            name,
            await request.json(),
          ),
        );
      },
    });
    try {
      const config = join(folder, ".config", "agent-tools");
      await mkdir(config, { recursive: true });
      await Bun.write(
        join(config, "login.json"),
        JSON.stringify({
          app: site.url.origin,
          token: "atm_test_github_discovery",
        }),
      );
      const cli = join(folder, "agent-tools");
      await buildCli(cli);
      for (const [args, expected] of [
        [["find-tools", notifications.name], "GitHub accepted"],
        [
          ["call-tool", notifications.name, "--input", JSON.stringify(input)],
          "Thread",
        ],
      ] as const) {
        const command = Bun.spawn([cli, ...args], {
          cwd: folder,
          env: { HOME: folder },
          stdout: "pipe",
          stderr: "pipe",
        });
        const [out, err, code] = await Promise.all([
          new Response(command.stdout).text(),
          new Response(command.stderr).text(),
          command.exited,
        ]);
        expect(code).toBe(0);
        expect(out).toContain(expected);
        scan([out, err]);
      }
      expect(sends.splice(0)).toHaveLength(1);
    } finally {
      await site.stop(true);
      await rm(folder, { recursive: true, force: true });
    }

    await changePermissions(OWNER, agentId, {
      tool: stargazers.name,
      setting: "allow",
      since: stargazers.since,
    });
    expect(await call(stargazers)).toMatchObject({
      ok: false,
      error: { code: "not_allowed", message: expect.stringContaining("repo") },
    });
    collaborator = true;
    expect((await call(stargazers)).ok).toBe(true);
    expect(stargazerSends).toEqual(["personal", "personal"]);

    status = 200;
    const { notificationsContext } = await import(
      "../apps/mcp/calls/github-notifications"
    );
    const samples: Record<string, unknown> = {
      ...input,
      username: "octo",
      org: "octo",
      user_id: "1",
      package_name: "demo",
      package_type: "npm",
      name: "demo",
      layout: "table",
      body: "{}",
      fields: "[]",
    };
    for (const route of catalog.api.calls) {
      const entry = personalRoute(route.name);
      if (!entry || route === notifications || route === stargazers) continue;
      const tool = catalog.byName.get(route.name);
      if (!tool?.apiDetails) throw new Error("missing tool");
      await expect(
        notificationsContext(OWNER, {
          ...tool,
          apiDetails: { ...tool.apiDetails, personalScopes: "wrong" },
        }),
      ).rejects.toThrow("route changed");
      const args: Record<string, unknown> = {};
      for (const field of route.inputs)
        if (field.required) args[field.name] = samples[field.name] ?? 1;
      if (route.effect !== "read") args.confirm = true;
      if (route.method === "PUT") args.last_read_at = "2026-01-01T00:00:00Z";
      accountType = route.path.startsWith("/orgs/") ? "Organization" : "User";
      expect((await call(route, args)).ok).toBe(false);
      expect(sends).toEqual([]);
      await changePermissions(OWNER, agentId, {
        tool: route.name,
        setting: "allow",
        since: route.since,
      });
      if (route.path.startsWith("/users/") || route.path.startsWith("/orgs/")) {
        const key =
          "user_id" in args ? "user_id" : "org" in args ? "org" : "username";
        expect((await call(route, { ...args, [key]: "other" })).ok).toBe(false);
        expect(sends).toEqual([]);
      }
      const result = await call(route, args);
      scan(result);
      expect(result, route.name).toMatchObject({ ok: true });
      const path = route.path.replace(/\{(\w+)\}/g, (_, key: string) =>
        String(args[key]),
      );
      expect(sends.splice(0)).toEqual([
        `https://api.github.com ${path} ${route.method} manual personal`,
      ]);
    }
    expect(markBody).toBe(
      JSON.stringify({ last_read_at: "2026-01-01T00:00:00Z" }),
    );
    // A change on Ask must never issue the generated GET preview. Replacing
    // its credential cancels the waiting call, even with identical token text.
    const mark = catalog.api.calls.find(
      (c) => c.path === path && c.method === "PUT",
    );
    if (!mark) throw new Error("missing mark-read tool");
    await changePermissions(OWNER, agentId, {
      tool: mark.name,
      setting: "ask",
      since: mark.since,
    });
    const markInput = { ...input, confirm: true };
    const waiting = requestIn(await call(mark, markInput));
    const prior = await readRequest(OWNER, waiting);
    if (!prior) throw new Error("missing write approval");
    const review = await describeRequest(prior);
    if (!review) throw new Error("missing write description");
    expect(sends).toEqual([]);
    expect(
      await changePersonalToken(OWNER, await personalVersion(OWNER), values),
    ).toBe(true);
    expect((await readRequest(OWNER, waiting))?.status).toBe("cancelled");
    const stale = await approve(OWNER, waiting, review.seen);
    expect("result" in stale && stale.result?.ok).toBeFalsy();
    expect(sends).toEqual([]);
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
      scan([request, shown]);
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
    scan([
      (await database.query("select * from activity")).rows,
      (await database.query("select * from approvals")).rows,
      consoleError.mock.calls,
      consoleWarn.mock.calls,
      consoleLog.mock.calls,
    ]);
  } finally {
    consoleError.mockRestore();
    consoleWarn.mockRestore();
    consoleLog.mockRestore();
    globalThis.fetch = original;
    undo();
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_PRIVATE_KEY;
    await stop();
    await fake.stop();
  }
}, 30000);
