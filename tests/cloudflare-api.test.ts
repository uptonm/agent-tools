import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { ToolContext } from "@agent-tools/internal";
import type { ApiCall, ApiRequest } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { findTools } from "../apps/mcp/calls/find-tools";
import { toolboxes } from "../apps/mcp/toolboxes";
import { own } from "../packages/cloudflare/api/own";
import { secretField } from "../packages/cloudflare/api/secrets";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { ACCOUNT, idOf } from "./fake-cloudflare-data";
import { callAs, connectAs } from "./mcp-caller";

const TOKEN = "cf-test-token-not-real";
const OWN = "tools.example.com";

const cloudflare = connectors.find(({ service }) => service === "cloudflare");
if (!cloudflare) throw new Error("Cloudflare is missing.");
const generated = await loadApi(cloudflare);
if (!generated) throw new Error("Cloudflare API tools are missing.");

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

const phrases = [
  "list open issues",
  "merge a pull request",
  "create a pull request",
  "comment on an issue",
  "why did the build fail",
  "read the log of a run",
  "create a dns record",
  "delete dns record",
  "list deployments",
  "roll back production",
  "set an environment variable",
  "send a mail",
  "search my mail",
  "what is on my calendar",
  "create an issue in linear",
  "list projects",
  "play music",
  "what is playing",
  "send a message to a channel",
  "list files in a repo",
  "get a file",
  "search code",
  "list tunnels",
  "who is on the wifi",
  "list cameras",
];

const keys = {
  async read() {
    return { accessToken: TOKEN };
  },
};

const context = (hosts?: readonly string[]): ToolContext => ({
  userId: "user_owner",
  keys,
  ...(hosts && { ownHosts: async () => hosts }),
});

function request(
  path: string,
  body?: unknown,
  query: Record<string, string> = {},
): ApiRequest {
  return {
    method: "POST",
    path,
    query: new URLSearchParams(query),
    ...(body !== undefined && { body: JSON.stringify(body) }),
  };
}

test("the first result for each of the 25 phrases is made by hand, with every Cloudflare API tool available", () => {
  const all = toolboxes.map((box) =>
    box.service === "cloudflare"
      ? {
          ...box,
          tools: [...box.tools, ...generated.tools],
        }
      : box,
  );
  for (const query of phrases) {
    const best = findTools(all, query).tools[0];
    expect([query, !!best && !best.fromApi]).toEqual([query, true]);
  }
});

test("generated Cloudflare tools cannot reach account or user API tokens", () => {
  const paths = generated.api.calls.map(({ path }) => path);
  expect(
    paths.filter((path) =>
      /^\/(?:accounts\/[^/]+|user)\/tokens(?:\/|$)/.test(path),
    ),
  ).toEqual([]);
});

test("own hosts are refused in one DNS record, a batch, a query and a tunnel address", async () => {
  const hosts = [OWN];
  const ctx = context(hosts);
  expect(
    await own(
      request(`/zones/${idOf("example.com")}/dns_records/rec1`, {
        name: OWN,
        content: "192.0.2.1",
        type: "A",
      }),
      ctx,
    ),
  ).toBe(true);
  expect(
    await own(
      request(`/zones/${idOf("example.com")}/dns_records/batch`, {
        posts: [{ name: "www.example.com", type: "A", content: "192.0.2.8" }],
        puts: [{ name: OWN, type: "CNAME", content: "app.example.org" }],
      }),
      ctx,
    ),
  ).toBe(true);
  expect(
    await own(
      request(`/zones/${idOf("example.com")}/dns_records/export`, undefined, {
        name: OWN,
      }),
      ctx,
    ),
  ).toBe(true);
  expect(
    await own(
      request(`/accounts/${ACCOUNT.id}/warp_connector/tun1/hostnames`, {
        hostname: OWN,
      }),
      ctx,
    ),
  ).toBe(true);
  expect(
    await own(
      request(
        `/accounts/${ACCOUNT.id}/zerotrust/routes/hostname/resolve/tools%2Eexample.com`,
      ),
      ctx,
    ),
  ).toBe(true);
  expect(
    await own(
      request(`/zones/${idOf("example.com")}/dns_records/rec1`, {
        name: OWN,
      }),
      context(),
    ),
  ).toBe(true);
});

test("Cloudflare writes check hostnames throughout the request", async () => {
  const account = `/accounts/${ACCOUNT.id}`;
  const ctx = context([OWN]);
  for (const change of [
    request(`${account}/r2/buckets/photos/domains/custom`, { domain: OWN }),
    request(`${account}/ai-gateway/gateways/gateway1`, {
      custom: [{ domains: [{ hostname: `*.example.com` }] }],
    }),
    request(`${account}/workers/domains`, undefined, {
      filters: JSON.stringify({ domains: [`cdn.${OWN}`] }),
    }),
    request(`${account}/pages/projects/site/domains/example%2Ecom`),
  ]) {
    expect(await own(change, ctx)).toBe(true);
  }
  const safe = request(`${account}/r2/buckets/photos/domains/custom`, {
    domain: "photos.example.net",
  });
  expect(await own(safe, ctx)).toBe(false);
  expect(await own(safe, context())).toBe(true);
});

test("new DNS record names must be within the selected zone", async () => {
  const ctx = context([OWN]);
  const zoneName = "example.com";
  const records = `/zones/${idOf(zoneName)}/dns_records`;
  const original = globalThis.fetch;
  globalThis.fetch = Object.assign(async (input: string | URL | Request) => {
    const address = new URL(input instanceof Request ? input.url : input);
    const name = address.pathname.endsWith("/rec1")
      ? "old.example.com"
      : zoneName;
    return Response.json({ success: true, result: { name } });
  }, original);
  try {
    for (const name of ["www", "www.example.net"]) {
      for (const list of ["posts", "patches", "puts"]) {
        const row = { id: "rec1", name, type: "A", content: "192.0.2.1" };
        expect(
          await own(request(`${records}/batch`, { [list]: [row] }), ctx),
        ).toBe(true);
      }
      expect(
        await own(
          { ...request(`${records}/rec1`, { name }), method: "PUT" },
          ctx,
        ),
      ).toBe(true);
    }
    const row = { name: "www.example.com", type: "A", content: "192.0.2.1" };
    expect(await own(request(records, row), ctx)).toBe(false);
    expect(await own(request(`${records}/batch`, { posts: [row] }), ctx)).toBe(
      false,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("an API DNS write of an own host is refused before it is sent", async () => {
  const put = generated.tools.find(
    (tool) =>
      tool.name ===
      callFor("/zones/{zone_id}/dns_records/{dns_record_id}", "PUT").name,
  );
  const batch = generated.tools.find(
    (tool) =>
      tool.name === callFor("/zones/{zone_id}/dns_records/batch", "POST").name,
  );
  if (!put || !batch) throw new Error("Missing DNS API tools.");
  let sends = 0;
  const original = globalThis.fetch;
  globalThis.fetch = Object.assign(async () => {
    sends++;
    return Response.json({ success: true, result: {} });
  }, original);
  try {
    await expect(
      put.run(
        {
          zone_id: idOf("example.com"),
          dns_record_id: "rec1",
          body: JSON.stringify({
            type: "A",
            name: OWN,
            content: "192.0.2.1",
          }),
          confirm: true,
        },
        context([OWN]),
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(
      batch.run(
        {
          zone_id: idOf("example.com"),
          posts: JSON.stringify([
            { type: "A", name: OWN, content: "192.0.2.1" },
          ]),
          confirm: true,
        },
        context([OWN]),
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    expect(sends).toBe(0);
  } finally {
    globalThis.fetch = original;
  }
});

test("a DNS replacement and batch deletion check the original record by ID", async () => {
  const put = generated.tools.find(
    (tool) =>
      tool.name ===
      callFor("/zones/{zone_id}/dns_records/{dns_record_id}", "PUT").name,
  );
  const batch = generated.tools.find(
    (tool) =>
      tool.name === callFor("/zones/{zone_id}/dns_records/batch", "POST").name,
  );
  if (!put || !batch) throw new Error("Missing DNS API tools.");
  const original = globalThis.fetch;
  const seen: string[] = [];
  const zone = idOf("example.com");
  const path = `/client/v4/zones/${zone}/dns_records/rec1`;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      seen.push(`${init?.method ?? "GET"} ${url.pathname}`);
      return Response.json({
        success: true,
        result: { id: "rec1", name: OWN, content: "192.0.2.1" },
      });
    },
    original,
  );
  try {
    await expect(
      put.run(
        {
          zone_id: zone,
          dns_record_id: "rec1",
          body: JSON.stringify({
            name: "www.example.com",
            type: "A",
            content: "192.0.2.8",
          }),
          confirm: true,
        },
        context([OWN]),
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    await expect(
      batch.run(
        {
          zone_id: zone,
          deletes: JSON.stringify([{ id: "rec1" }]),
          confirm: true,
        },
        context([OWN]),
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    expect(seen).toEqual([`GET ${path}`, `GET ${path}`]);
  } finally {
    globalThis.fetch = original;
  }
});

test("free-text execution is a write and structured vector search is a read", () => {
  for (const path of [
    "/accounts/{account_id}/d1/database/{database_id}/query",
    "/accounts/{account_id}/d1/database/{database_id}/raw",
    "/accounts/{account_id}/analytics_engine/sql",
    "/accounts/{account_id}/analytics/sql",
  ]) {
    expect(callFor(path, "POST").effect).toBe("write");
  }
  expect(callFor("/accounts/{account_id}/analytics_engine/sql").effect).toBe(
    "write",
  );
  expect(
    callFor(
      "/accounts/{account_id}/vectorize/v2/indexes/{index_name}/query",
      "POST",
    ).effect,
  ).toBe("read");
});

test("Cloudflare leaves out POSTs that the generator would mistake for reads", () => {
  for (const path of [
    "/accounts/{account_id}/d1/database/{database_id}/export",
    "/accounts/{account_id}/addressing/prefixes/{prefix_id}/validate",
    "/accounts/{account_id}/load_balancers/monitors/{monitor_id}/preview",
    "/accounts/{account_id}/load_balancers/pools/{pool_id}/preview",
    "/user/load_balancers/monitors/{monitor_id}/preview",
    "/user/load_balancers/pools/{pool_id}/preview",
  ]) {
    expect(generated.api.leftOut).toContainEqual({ method: "POST", path });
  }
});

test("Cloudflare keeps the fixed account and zone SQL routes", () => {
  expect(generated.api.leftOut).toContainEqual({
    method: "GET",
    path: "/{account_or_zone}/{account_or_zone_id}/logs/explorer/query/sql",
  });
  expect(callFor("/accounts/{account_id}/logs/explorer/query/sql").effect).toBe(
    "write",
  );
  expect(callFor("/zones/{zone_id}/logs/explorer/query/sql").effect).toBe(
    "write",
  );
});

test("Cloudflare leaves out dotted templates and accountless Radar routes", () => {
  for (const path of [
    "/accounts/{account_id}/magic/connectors/{connector_id}/telemetry/events/{event_t}.{event_n}",
    "/accounts/{account_id}/urlscanner/v2/screenshots/{scan_id}.png",
    "/radar/ai/inference/summary/{dimension}",
    "/radar/ai/inference/summary/model",
  ]) {
    expect(generated.api.leftOut).toContainEqual({ method: "GET", path });
  }
});

test("Cloudflare sends a changing GET only once when the service fails", async () => {
  const sql = callFor("/accounts/{account_id}/analytics_engine/sql");
  const tool = generated.tools.find(({ name }) => name === sql.name);
  if (!tool) throw new Error("Missing the Analytics Engine API tool.");
  let sends = 0;
  const original = globalThis.fetch;
  globalThis.fetch = Object.assign(async () => {
    sends++;
    return new Response(null, { status: 503 });
  }, original);
  try {
    await expect(
      tool.run(
        { account_id: ACCOUNT.id, query: OWN, confirm: true },
        context([OWN]),
      ),
    ).rejects.toMatchObject({ code: "not_allowed" });
    expect(sends).toBe(0);
    await expect(
      tool.run(
        { account_id: ACCOUNT.id, query: "SELECT 1", confirm: true },
        context([OWN]),
      ),
    ).rejects.toMatchObject({ code: "upstream" });
    expect(sends).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});

test("Cloudflare holds account-wide routing and protection writes", () => {
  const account = "/accounts/{account_id}";
  const items = `${account}/rules/lists/{list_id}/items`;
  const held: [ApiCall["method"], string][] = [
    ["POST", items],
    ["PUT", items],
    ["POST", `${account}/rulesets`],
    ["PUT", `${account}/rulesets/phases/{ruleset_phase}/entrypoint`],
    ["PATCH", `${account}/rulesets/{ruleset_id}/rules/{rule_id}`],
    ["DELETE", `${account}/rulesets/{ruleset_id}`],
  ];
  for (const scope of [account, "/user"]) {
    const rule = `${scope}/firewall/access_rules/rules/{rule_id}`;
    held.push(["PATCH", rule], ["DELETE", rule]);
  }
  for (const [method, path] of held) {
    expect(generated.api.leftOut).toContainEqual({ method, path });
  }
  expect(callFor(items).effect).toBe("read");
  expect(callFor(`${account}/rulesets`).effect).toBe("read");
});

test("Cloudflare holds account membership and IAM writes", () => {
  const account = "/accounts/{account_id}";
  for (const [resource, item] of [
    ["members", "member_id"],
    ["iam/user_groups", "user_group_id"],
    ["iam/resource_groups", "resource_group_id"],
  ]) {
    const collection = `${account}/${resource}`;
    const itemPath = `${collection}/{${item}}`;
    for (const route of [
      { method: "POST", path: collection },
      { method: "PUT", path: itemPath },
      { method: "DELETE", path: itemPath },
    ] as const) {
      expect(generated.api.leftOut).toContainEqual(route);
    }
    expect(callFor(collection).effect).toBe("read");
  }
});

test("Cloudflare puts purchases and terms in their own groups", () => {
  const account = "/accounts/{account_id}";
  for (const path of [
    `${account}/ai-gateway/billing/topup`,
    `${account}/bulk/subscriptions`,
    `${account}/subscriptions`,
    "/zones/{zone_id}/ssl/certificate_packs/order",
  ]) {
    expect(callFor(path, "POST")).toMatchObject({
      group: "cloudflare/money",
      careful: "Can cost money",
    });
  }
  for (const path of [
    `${account}/registrar/registrations`,
    `${account}/registrar/registrations/{domain_name}/transfer-in`,
  ]) {
    expect(callFor(path, "POST")).toMatchObject({
      group: "cloudflare/buying-domains",
      careful: "Can cost money",
    });
  }
  expect(
    callFor(`${account}/pay-per-crawl/terms/signature`, "POST"),
  ).toMatchObject({
    group: "cloudflare/money",
    careful: "Can cost money, accepts terms",
  });
});

test("Cloudflare hides signing keys, health check headers and domain transfer codes", () => {
  expect(generated.api.leftOut).toContainEqual({
    method: "DELETE",
    path: "/accounts/{account_id}/images/v1/keys/{signing_key_name}",
  });
  const health = callFor("/zones/{zone_id}/healthchecks", "POST");
  const tool = generated.tools.find(({ name }) => name === health.name);
  if (!tool?.inputForApproval) throw new Error("Missing health check tool.");
  const marker = "fixture-only";
  const shown = String(
    tool.inputForApproval(
      "http_config",
      JSON.stringify({ path: "/status", header: { Example: [marker] } }),
    ),
  );
  expect(shown).toContain("/status");
  expect(shown).toContain("[hidden");
  expect(shown).not.toContain(marker);

  const transfer = callFor(
    "/accounts/{account_id}/registrar/registrations/{domain_name}/transfer-in",
    "POST",
  );
  expect(transfer.inputs).toContainEqual(
    expect.objectContaining({ name: "auth_code", secret: true }),
  );
  expect(secretField(transfer.path, "auth_code")).toBe(true);
});

test("Cloudflare preserves scalar input types and choices in composed schemas", () => {
  const { inputs } = callFor(
    "/zones/{zone_id}/firewall/access_rules/rules",
    "POST",
  );
  expect(inputs).toContainEqual(
    expect.objectContaining({
      name: "mode",
      type: "string",
      choices: expect.arrayContaining(["block", "challenge"]),
    }),
  );
  expect(inputs).toContainEqual(
    expect.objectContaining({ name: "notes", type: "string" }),
  );
  expect(callFor("/zones/{zone_id}/filters").inputs).toContainEqual(
    expect.objectContaining({ name: "paused", type: "boolean" }),
  );
  expect(
    callFor("/accounts/{account_id}/ai-search/instances", "POST").inputs,
  ).toContainEqual(
    expect.objectContaining({ name: "cache_ttl", type: "number" }),
  );
});

test("Cloudflare holds accountless, sign-in and credential routes", () => {
  const held: [ApiCall["method"], string][] = [
    ["GET", "/ips"],
    ["PUT", "/accounts/{account_id}"],
    ["PUT", "/zones/{zone_id}/access/apps/{app_id}"],
    ["POST", "/accounts/{account_id}/access/identity_providers"],
    ["POST", "/accounts/{account_id}/access/apps/{app_id}/policies"],
    ["GET", "/accounts/{account_id}/cfd_tunnel/{tunnel_id}/token"],
    ["POST", "/accounts/{account_id}/r2/temp-access-credentials"],
    ["POST", "/accounts/{account_id}/alerting/v3/destinations/webhooks"],
    ["POST", "/accounts/{account_id}/shares/{share_id}/recipients"],
    [
      "DELETE",
      "/accounts/{account_id}/shares/{share_id}/excluded-recipients/{excluded_recipient_id}",
    ],
  ];
  for (const [method, path] of held)
    expect(generated.api.leftOut).toContainEqual({ method, path });
  expect(
    callFor("/accounts/{account_id}/email-security/investigate").group,
  ).toBe("cloudflare/mail");
  expect(
    callFor("/accounts/{account_id}/shares/{share_id}", "DELETE").careful,
  ).toBe("Changes who gets in");
  expect(
    callFor("/zones/{zone_id}/leaked-credential-checks/detections", "POST")
      .careful,
  ).toBe("Changes protection");
});

test("Cloudflare redacts storage credentials inside an approval body", () => {
  const call = callFor(
    "/accounts/{account_id}/r2/buckets/{bucket_name}/sippy",
    "PUT",
  );
  const tool = generated.tools.find(({ name }) => name === call.name);
  if (!tool?.inputForApproval || !tool.apiDetails)
    throw new Error("Missing R2 migration approval details.");

  const source = { bucket: "archive", accountKey: "fixture-only-storage-key" };
  const body = JSON.stringify({ source });
  const approved = String(tool.inputForApproval("body", body));
  const request = tool.apiDetails.requestOf({
    account_id: ACCOUNT.id,
    bucket_name: "target",
    body,
    confirm: true,
  });
  for (const shown of [approved, request]) {
    expect(shown).toContain("archive");
    expect(shown).toContain("[hidden, 24 characters]");
    expect(shown).not.toContain(source.accountKey);
  }
});

test("zone and Worker domain updates look up the current address", async () => {
  const original = globalThis.fetch;
  const seen: string[] = [];
  const zone = `/zones/${idOf("example.com")}`;
  const domain = `/accounts/${ACCOUNT.id}/workers/domains/domain1`;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      seen.push(`${init?.method ?? "GET"} ${url.pathname}`);
      return Response.json({
        success: true,
        result: { name: "example.com", hostname: OWN },
      });
    },
    original,
  );
  try {
    expect(await own(request(zone, { paused: true }), context([OWN]))).toBe(
      true,
    );
    expect(
      await own({ ...request(domain), method: "DELETE" }, context([OWN])),
    ).toBe(true);
    expect(seen).toEqual([`GET /client/v4${zone}`, `GET /client/v4${domain}`]);
  } finally {
    globalThis.fetch = original;
  }
});

test("Cloudflare API access, settings, search and a filtered answer through MCP", async () => {
  const stack = await startInProcess();
  const original = globalThis.fetch;
  let sends = 0;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "api.cloudflare.com") return original(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bearer ${TOKEN}`,
      );
      expect(init?.redirect).toBe("manual");
      sends++;
      if (url.pathname === `/client/v4/accounts/${ACCOUNT.id}`)
        return Response.json({
          success: true,
          result: {
            name: ACCOUNT.name,
            privateKey: "fixture-only-private",
            signed_url: "https://download.example.test/fixture-only-signed",
            note: TOKEN,
          },
        });
      return Response.json(
        {
          success: false,
          errors: [{ message: "refused", credential: TOKEN }],
        },
        { status: 403 },
      );
    },
    original,
  );
  process.env.CLOUDFLARE_CLIENT_ID = "cloudflare-client";
  process.env.CLOUDFLARE_CLIENT_SECRET = "cloudflare-secret";
  try {
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    const { callTool } = await import("../apps/mcp/calls/call-tool");
    await saveConnection(OWNER, "cloudflare", { accessToken: TOKEN });
    const clientId = "cloudflare-api-test";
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
    const account = callFor("/accounts/{account_id}");
    const input = { account_id: ACCOUNT.id };
    expect((await callAs(await caller(), account.name, input)).isError).toBe(
      true,
    );
    expect(
      (await callTool(await caller(), "mcp", account.name, input)).ok,
    ).toBe(false);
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

    const mcp = await connectAs(await caller());
    try {
      const names = (await mcp.listTools()).tools.map(({ name }) => name);
      expect(names).toContain("find_tools");
      expect(names).toContain("call_tool");
      expect(names).not.toContain(account.name);
      const found = await mcp.callTool({
        name: "find_tools",
        arguments: { query: account.name },
      });
      expect(JSON.stringify(found.content)).toContain(account.name);
    } finally {
      await mcp.close();
    }
    const success = await callAs(await caller(), "call_tool", {
      name: account.name,
      input,
    });
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain(ACCOUNT.name);
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain("fixture-only-signed");
    expect(success.text).not.toContain(TOKEN);
    expect(
      (await callTool(await caller(), "mcp", account.name, input)).ok,
    ).toBe(true);
  } finally {
    globalThis.fetch = original;
    delete process.env.CLOUDFLARE_CLIENT_ID;
    delete process.env.CLOUDFLARE_CLIENT_SECRET;
    await stack.stop();
  }
}, 60_000);
