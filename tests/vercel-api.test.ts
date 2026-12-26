import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import type { ApiCall } from "@agent-tools/internal/api";
import { Pool } from "pg";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { OWNER } from "./fake-clerk";
import {
  FAKE_ENV_VALUE,
  FAKE_INSTALLATION,
  FAKE_VERCEL_APP,
} from "./fake-vercel";
import { callAs } from "./mcp-caller";
import { startPostgres } from "./postgres";

/** Like startInProcess, with a Clerk key that ownHosts can read. */
async function startWithOwnHosts() {
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-vercel-api-"));
  const postgres = await startPostgres(folder);
  Object.assign(process.env, {
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    OWNER_USER_ID: OWNER,
    VERCEL_PROJECT_PRODUCTION_URL: "tools.example.com",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_live_${Buffer.from("clerk.example.com$").toString("base64")}`,
    LINEAR_CLIENT_ID: "client",
    LINEAR_CLIENT_SECRET: "secret",
  });
  const hosted = join(import.meta.dir, "../apps/mcp");
  const { exitCode, stderr } = Bun.spawnSync(
    [process.execPath, "db/migrate.ts"],
    { cwd: hosted, env: process.env },
  );
  if (exitCode !== 0) {
    await postgres.stop();
    await rm(folder, { recursive: true });
    throw new Error(stderr.toString());
  }
  const { db } = await import("../apps/mcp/db/client");
  const database = new Pool({ connectionString: postgres.url });
  const pools = [database, db().$client];
  for (const pool of pools) pool.on("error", () => {});
  return {
    database,
    async stop() {
      await Promise.all(pools.map((pool) => pool.end()));
      await postgres.stop();
      await rm(folder, { recursive: true });
    },
  };
}

const vercel = connectors.find(({ service }) => service === "vercel");
if (!vercel) throw new Error("Vercel is missing.");
const generated = await loadApi(vercel);
if (!generated) throw new Error("Vercel API tools are missing.");

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

test("sandbox recovery is a write and drain credential reads are left out", () => {
  for (const path of ["/v2/sandboxes", "/v2/sandboxes/{name}"]) {
    expect(callFor(path).effect).toBe("write");
  }
  for (const path of [
    "/v1/drains",
    "/v1/drains/{id}",
    "/v1/log-drains",
    "/v1/log-drains/{id}",
    "/v2/integrations/log-drains",
  ]) {
    expect(generated.api.leftOut).toContainEqual({ method: "GET", path });
    expect(generated.api.config.never({ method: "GET", path })).toBeDefined();
    expect(
      generated.api.calls.some(
        (call) => call.method === "GET" && call.path === path,
      ),
    ).toBe(false);
  }
  expect(generated.api.leftOut).toContainEqual({
    method: "PATCH",
    path: "/v1/drains/{id}",
  });
  expect(generated.api.leftOut).toContainEqual({
    method: "PATCH",
    path: "/v2/teams/{teamId}",
  });
  expect(generated.api.leftOut).toContainEqual({
    method: "POST",
    path: "/v2/sandboxes",
  });
  expect(
    generated.api.config.never({
      method: "GET",
      path: "/v1/projects/token/env/env_fixture",
    }),
  ).toBeUndefined();
  expect(
    generated.api.config.never({
      method: "POST",
      path: "/v1/projects/token/token",
    }),
  ).toBeDefined();
});

test("Vercel approval input hides route and proxy authentication settings", () => {
  const route = callFor("/v1/projects/{projectId}/routes/{routeId}", "PATCH");
  const routeTool = generated.byName.get(route.name);
  const routing = JSON.stringify({
    route: {
      dest: "/dashboard",
      headers: { "X-Backend-Grant": "opaque-header-fixture" },
      has: [{ key: "X-Access", value: "opaque-condition-fixture" }],
      transforms: [
        { env: [{ key: "BACKEND_VALUE", value: "opaque-env-fixture" }] },
      ],
    },
  });
  const values = {
    projectId: "shop",
    routeId: "route_fixture",
    route: routing,
    confirm: true,
  };
  for (const shown of [
    routeTool?.inputForApproval?.("route", routing, values),
    routeTool?.apiDetails?.requestOf(values),
  ]) {
    expect(shown).toContain("/dashboard");
    expect(shown).toContain("[hidden, ");
    for (const value of [
      "opaque-header-fixture",
      "opaque-condition-fixture",
      "opaque-env-fixture",
    ])
      expect(shown).not.toContain(value);
  }

  const policy = callFor(
    "/v2/sandboxes/sessions/{sessionId}/network-policy",
    "POST",
  );
  const policyTool = generated.byName.get(policy.name);
  const body = JSON.stringify({
    injectionRules: [
      {
        domain: "fixture.example",
        headers: { "X-Grant": "opaque-proxy-fixture" },
        match: {
          queryString: [{ key: "check", value: "opaque-query-fixture" }],
        },
      },
    ],
  });
  const shown = policyTool?.inputForApproval?.("body", body);
  expect(shown).toContain("fixture.example");
  expect(shown).toContain("[hidden, ");
  expect(shown).not.toContain("opaque-proxy-fixture");
  expect(shown).not.toContain("opaque-query-fixture");
});

test("Vercel API tools keep team membership, sign-in and cross-project lists out", () => {
  for (const [method, path] of [
    ["PATCH", "/v1/teams/{teamId}/members/{uid}"],
    ["POST", "/v2/teams/{teamId}/members"],
    ["DELETE", "/v1/teams/{teamId}/members/{uid}"],
    ["GET", "/v1/integrations/configuration/{id}"],
    ["GET", "/v1/integrations/configurations"],
    ["GET", "/v4/aliases"],
    ["GET", "/v1/microfrontends/groups/{groupId}/projects"],
    ["GET", "/v1/teams/{teamId}/feature-flags/settings"],
    ["GET", "/v2/vercel-ci/invocations"],
  ] as const) {
    expect(generated.api.leftOut).toContainEqual({ method, path });
    expect(generated.api.config.never({ method, path })).toBeDefined();
  }
});

test("Vercel API access, the own project, secrets and a missing group through MCP", async () => {
  const stack = await startWithOwnHosts();
  const original = globalThis.fetch;
  let sends = 0;
  let recoveries = 0;
  let canFindOwnProject = true;
  let movesAlias = false;
  let readsOfMovingAlias = 0;
  const deploymentAnswers = {
    publicLabel: "Fixture alias",
    deployHooks: [{ url: "https://hooks.example/fixture-hook" }],
    protectionBypass: { "opaque-fixture-map-key": { note: "fixture" } },
    environment: {
      env: { NAME: "opaque-fixture-env" },
      vsmValue: "opaque-fixture-vsm",
      legacyValue: "opaque-fixture-legacy",
      encryptedValue: "opaque-fixture-encrypted",
    },
  };
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "api.vercel.com") return original(input, init);
      if (url.pathname === "/v2/oauth/access_token")
        return original(input, init);
      if (url.pathname === "/v1/domains/tools.example.com/project-domains")
        return Response.json({
          projectDomains: canFindOwnProject
            ? [{ name: "tools.example.com", projectId: "prj_agent-tools" }]
            : [],
        });
      if (url.pathname === "/v1/domains/example.com/project-domains")
        return Response.json({ projectDomains: [] });
      if (url.pathname === "/v9/projects/prj_agent-tools")
        return Response.json({ id: "prj_agent-tools", name: "agent-tools" });
      if (url.pathname === "/v10/projects")
        return Response.json({ projects: [] });
      if (url.pathname === "/v13/deployments/dpl_other")
        return Response.json({ projectId: "prj_shop" });
      if (url.pathname === "/v13/deployments/dpl_own")
        return Response.json({ projectId: "prj_agent-tools" });
      if (url.pathname === "/v13/deployments/dpl_unknown")
        return Response.json({ projectId: null });
      expect(url.searchParams.get("teamId")).toBe("team_1");
      expect(init?.redirect).toBe("manual");
      sends++;
      if (url.pathname === "/v2/user")
        return Response.json({
          user: {
            username: "invented",
            privateKey: "fixture-only-private",
          },
        });
      if (url.pathname === "/v2/sandboxes/snapshots")
        return Response.json({ snapshots: [] });
      if (url.pathname === "/v1/security/firewall/team-config/projects")
        return Response.json({ projects: [{ projectId: "prj_shop" }] });
      if (/^\/v2\/deployments\/[^/]+\/aliases$/.test(url.pathname))
        return Response.json({ aliases: [deploymentAnswers] });
      if (url.pathname === "/v4/aliases/alias_other") {
        readsOfMovingAlias++;
        return Response.json({
          ...deploymentAnswers,
          projectId:
            movesAlias && readsOfMovingAlias === 2
              ? "prj_agent-tools"
              : "prj_shop",
        });
      }
      if (url.pathname === "/v4/aliases/alias_own")
        return Response.json({
          ...deploymentAnswers,
          projectId: "prj_agent-tools",
        });
      if (url.pathname === "/v2/sandboxes") {
        recoveries++;
        return Response.json({ error: "busy" }, { status: 503 });
      }
      if (url.pathname === "/v1/projects/shop/env/env_key")
        return Response.json({
          id: "env_key",
          key: "API_KEY",
          value: FAKE_ENV_VALUE,
        });
      return Response.json(
        { error: { message: "Not authorized", credential: FAKE_ENV_VALUE } },
        { status: 403 },
      );
    },
    original,
  );
  process.env.VERCEL_SLUG = FAKE_VERCEL_APP.slug;
  process.env.VERCEL_TEAM = FAKE_VERCEL_APP.team;
  process.env.VERCEL_CLIENT_ID = FAKE_VERCEL_APP.clientId;
  process.env.VERCEL_CLIENT_SECRET = FAKE_VERCEL_APP.clientSecret;
  try {
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    const { callTool } = await import("../apps/mcp/calls/call-tool");
    await saveConnection(OWNER, "vercel", {
      installationId: FAKE_INSTALLATION,
      teamId: "team_1",
    });
    const clientId = "vercel-api-test";
    await app.addAgent(OWNER, {
      clientId,
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    const id = (
      await stack.database.query("select id from agents where client_id = $1", [
        clientId,
      ])
    ).rows[0].id as string;
    await app.allowAgent(OWNER, id, standard());
    await app.setToolList(OWNER, id, "all");
    const caller = async () => {
      const agent = await app.findAgent(OWNER, id);
      if (!agent) throw new Error("Expected the test agent.");
      return agent;
    };
    const user = callFor("/v2/user");
    expect((await callAs(await caller(), user.name, {})).isError).toBe(true);
    expect((await callTool(await caller(), "mcp", user.name, {})).ok).toBe(
      false,
    );
    expect(sends).toBe(0);

    const allowed = change(
      standard(),
      ...generated.api.config.groups.map(
        ({ name }) =>
          ({
            group: name,
            setting: {
              reads: "allow",
              writes: "allow",
              upTo: generated.api.update,
            },
          }) as const,
      ),
    );
    await app.resetPermissions(OWNER, id, allowed);

    const success = await callAs(await caller(), "call_tool", {
      name: user.name,
      input: {},
    });
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("invented");
    expect(success.text).not.toContain("fixture-only-private");

    const snapshots = await callAs(await caller(), "call_tool", {
      name: callFor("/v2/sandboxes/snapshots").name,
      input: { project: "shop" },
    });
    expect(snapshots.isError).not.toBe(true);

    const recovery = await callAs(await caller(), "call_tool", {
      name: callFor("/v2/sandboxes").name,
      input: { project: "shop", confirm: true },
    });
    expect(recovery.isError).toBe(true);
    expect(recovery.text).toContain("did not confirm the recovery");
    expect(recoveries).toBe(1);

    const env = callFor("/v1/projects/{idOrName}/env/{id}");
    const hidden = await callAs(await caller(), env.name, {
      idOrName: "shop",
      id: "env_key",
    });
    expect(hidden.isError).not.toBe(true);
    expect(hidden.text).not.toContain(FAKE_ENV_VALUE);

    const alias = callFor("/v4/aliases/{idOrAlias}");
    const deploymentAliases = callFor("/v2/deployments/{id}/aliases");
    for (const shown of [
      await callAs(await caller(), alias.name, { idOrAlias: "alias_other" }),
      await callAs(await caller(), deploymentAliases.name, { id: "dpl_other" }),
    ]) {
      expect(shown.isError).not.toBe(true);
      expect(shown.text).toContain("Fixture alias");
      expect(shown.text).not.toContain("opaque-fixture-");
      expect(shown.text).not.toContain("fixture-hook");
    }
    const beforeDeployments = sends;
    for (const id of ["dpl_own", "dpl_unknown"]) {
      expect(
        (await callAs(await caller(), deploymentAliases.name, { id })).isError,
      ).toBe(true);
    }
    expect(sends).toBe(beforeDeployments);
    expect(
      (await callAs(await caller(), alias.name, { idOrAlias: "alias_own" }))
        .isError,
    ).toBe(true);
    movesAlias = true;
    readsOfMovingAlias = 0;
    expect(
      (await callAs(await caller(), alias.name, { idOrAlias: "alias_other" }))
        .isError,
    ).toBe(true);

    const projectConfigs = callFor(
      "/v1/security/firewall/team-config/projects",
    );
    const beforeProjectConfigs = sends;
    expect(
      (await callAs(await caller(), projectConfigs.name, { projectIds: ", " }))
        .isError,
    ).toBe(true);
    expect(
      (
        await callAs(await caller(), projectConfigs.name, {
          projectIds: "prj_shop, prj_agent-tools",
        })
      ).isError,
    ).toBe(true);
    expect(sends).toBe(beforeProjectConfigs);
    expect(
      (
        await callAs(await caller(), projectConfigs.name, {
          projectIds: "prj_shop",
        })
      ).isError,
    ).not.toBe(true);

    const ownByName = await callAs(await caller(), env.name, {
      idOrName: "agent-tools",
      id: "env_key",
    });
    expect(ownByName.isError).toBe(true);
    expect(ownByName.text).toContain("Agent Tools itself");
    const ownById = await callAs(await caller(), env.name, {
      idOrName: "prj_agent-tools",
      id: "env_key",
    });
    expect(ownById.isError).toBe(true);
    expect(ownById.text).toContain("Agent Tools itself");
    const ownByQuery = await callAs(await caller(), env.name, {
      idOrName: "shop",
      id: "env_key",
      slug: "agent-tools",
    });
    expect(ownByQuery.isError).toBe(true);
    const accessRequest = callFor("/v1/teams/{teamId}/request/{userId}");
    const beforeForeign = sends;
    const foreign = await callAs(await caller(), accessRequest.name, {
      teamId: "other-team",
      userId: "user_fixture",
    });
    expect(foreign.isError).toBe(true);
    expect(foreign.text).toContain("different team");
    expect(sends).toBe(beforeForeign);

    const accessGroup = callFor("/v1/access-groups", "POST");
    const ownByBody = await callAs(await caller(), accessGroup.name, {
      name: "new-group",
      projects: JSON.stringify([{ projectId: "prj_agent-tools" }]),
      confirm: true,
    });
    expect(ownByBody.isError).toBe(true);
    expect(ownByBody.text).toContain("Agent Tools itself");

    const domain = callFor("/v3/domains/{domain}", "PATCH");
    const ownZone = await callAs(await caller(), domain.name, {
      domain: "example.com",
      body: "{}",
      confirm: true,
    });
    expect(ownZone.isError).toBe(true);
    expect(ownZone.text).toContain("Agent Tools itself");

    const before = sends;
    canFindOwnProject = false;
    const unproved = await callAs(await caller(), accessGroup.name, {
      name: "new-group",
      confirm: true,
    });
    expect(unproved.isError).toBe(true);
    expect(unproved.text).toContain("Agent Tools itself");
    expect(sends).toBe(before);

    await app.changePermissions(OWNER, id, {
      tool: user.name,
      setting: "off",
      since: user.since,
    });
    expect((await callAs(await caller(), user.name, {})).isError).toBe(true);
  } finally {
    globalThis.fetch = original;
    delete process.env.VERCEL_SLUG;
    delete process.env.VERCEL_TEAM;
    delete process.env.VERCEL_CLIENT_ID;
    delete process.env.VERCEL_CLIENT_SECRET;
    await stack.stop();
  }
}, 60_000);
