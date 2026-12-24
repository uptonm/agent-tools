import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { cloudflare } from "@agent-tools/cloudflare";
import { attempt, type ToolContext } from "@agent-tools/internal";
import { CLOUDFLARE_CASES } from "./cloudflare-cases";
import { rerouteCloudflare } from "./fake-cloudflare-api";
import {
  ACCOUNT,
  type FakeApplication,
  idOf,
  SAAS_SECRET,
  SCIM_PASSWORD,
  TUNNEL_ID,
} from "./fake-cloudflare-data";
import { startFakeCloudflareApi } from "./fake-cloudflare-server";
import {
  MAILBOX,
  NEW_MAILBOX,
  PAGES_SECRET,
} from "./fake-cloudflare-sites-data";

/** Everything but the zones, the records and the sign-in, which cloudflare.test.ts has. */

const fake = startFakeCloudflareApi();
let undo: () => void;
beforeAll(() => {
  undo = rerouteCloudflare(fake.url);
});
afterAll(async () => {
  undo();
  await fake.stop();
});

/** What the tools can't do without. */
const REQUIRED = [
  "zone.read",
  "dns.write",
  "argotunnel.read",
  "access-app.read",
  "access-policy.read",
  "access-service-token.read",
];
/** What the button asks for besides, as far as a tool needs it. */
const OPTIONAL = [
  "access-app.write",
  "access-audit-log.read",
  "access-policy.write",
  "access-service-token.write",
  "account-analytics.read",
  "argotunnel.write",
  "cache.purge",
  "dynamic-redirect.read",
  "dynamic-redirect.write",
  "email-routing-address.read",
  "email-routing-address.write",
  "email-routing-rule.read",
  "email-routing-rule.write",
  "page.read",
  "page.write",
  "registrar-domains.read",
  "ssl-and-certificates.read",
  "workers-r2.read",
  "workers-scripts.metadata_read",
  "zone-settings.read",
  "zone-settings.write",
  "zone-waf.read",
  "zone-waf.write",
];

const APP = "tools.example.com";
const BOX = "box.lab.example.com";
const PORT_OF_SERVE = 7443;

let accessToken = "";
let hosts: string[] | undefined;
beforeEach(() => {
  fake.reset();
  accessToken = fake.createToken([...REQUIRED, ...OPTIONAL]);
  hosts = [APP, BOX];
});

type Input = Record<string, string | number | boolean>;

async function run(name: string, input: Input = {}) {
  const tool = cloudflare.tools.find((each) => each.name === name);
  if (!tool) throw new Error(`No tool ${name}.`);
  const known = hosts;
  const context: ToolContext = {
    userId: "user_owner",
    keys: { read: async () => ({ accessToken }) },
    ...(known && { ownHosts: async () => known }),
  };
  return attempt(() => tool.run(input, context), String);
}

async function refusalOf(name: string, input?: Input) {
  const result = await run(`cloudflare_${name}`, input);
  if (result.ok) throw new Error(`${name} wasn't refused.`);
  return result.error;
}
const previewOf = async (name: string, input?: Input) => {
  const { code, message, preview } = await refusalOf(name, input);
  if (code !== "confirmation_required") throw new Error(message);
  return preview;
};
async function change(name: string, input: Input) {
  const result = await run(`cloudflare_${name}`, { ...input, confirm: true });
  if (!result.ok) throw new Error(result.error.message);
  return result.output;
}

const isRead = (name: string) =>
  cloudflare.tools.find((each) => each.name === name)?.effect === "read";
const changes = CLOUDFLARE_CASES.filter(({ tool }) => !isRead(tool));

for (const { tool, input, output, change: expected } of CLOUDFLARE_CASES) {
  test(tool, async () => {
    if (!isRead(tool)) {
      const refused = await run(tool, input);
      expect(refused).toMatchObject({
        ok: false,
        error: {
          code: "confirmation_required",
          preview: expect.stringMatching(/^(Now|Would)/),
        },
      });
      expect(fake.state.changes).toEqual([]);
    }
    const done = await run(tool, {
      ...input,
      ...(!isRead(tool) && { confirm: true }),
    });
    expect(done).toMatchObject({ ok: true, output });
    const { method = "", path = "", body = {} } = expected ?? {};
    expect(fake.state.changes).toEqual(
      expected ? [{ method, path, body }] : [],
    );
    for (const secret of [SCIM_PASSWORD, SAAS_SECRET, PAGES_SECRET]) {
      expect(JSON.stringify(done)).not.toContain(secret);
    }
  });
}

test("each tool has a call here or in cloudflare.test.ts", () => {
  const tried = CLOUDFLARE_CASES.map(({ tool }) => tool);
  const others = cloudflare.tools
    .map(({ name }) => name)
    .filter((name) => !tried.includes(name));
  expect(others.sort()).toEqual([
    "cloudflare_create_dns_record",
    "cloudflare_delete_dns_record",
    "cloudflare_get_dns_record",
    "cloudflare_get_tunnel",
    "cloudflare_get_zone",
    "cloudflare_list_access_applications",
    "cloudflare_list_access_policies",
    "cloudflare_list_access_service_tokens",
    "cloudflare_list_dns_records",
    "cloudflare_list_tunnels",
    "cloudflare_list_zones",
    "cloudflare_update_dns_record",
  ]);
  expect(new Set(tried).size).toBe(tried.length);
});

test("every change but development mode always asks", () => {
  const without = cloudflare.tools.filter(
    ({ effect, alwaysAsks }) => effect !== "read" && !alwaysAsks,
  );
  expect(without.map(({ name }) => name)).toEqual([
    "cloudflare_set_development_mode",
  ]);
});

test("a permission that was left out is named, and the other tools keep working", async () => {
  accessToken = fake.createToken(REQUIRED);
  const named = new Set<string>();
  for (const { tool, input } of CLOUDFLARE_CASES) {
    const sent = { ...input, ...(!isRead(tool) && { confirm: true }) };
    const result = await run(tool, sent);
    if (result.ok) throw new Error(`${tool} worked without a permission.`);
    const { code, message } = result.error;
    expect({ tool, code }).toEqual({ tool, code: "unauthorized" });
    const [, permission = ""] = message.match(/the permission "(.+?)"/) ?? [];
    expect(message).toContain(
      "Connect Cloudflare again on the Connectors page",
    );
    named.add(permission);
  }
  // Each of them is one that the button asks for.
  expect([...named].sort()).toEqual([
    "Access: Apps Write",
    "Access: Audit Logs Read",
    "Access: Policies Write",
    "Access: Service Tokens Write",
    "Account Analytics Read",
    "Cache Purge",
    "Cloudflare Tunnel Write",
    "Dynamic URL Redirects Read",
    "Email Routing Addresses Read",
    "Email Routing Rules Read",
    "Pages Read",
    "Registrar Domains Read",
    "SSL and Certificates Read",
    "Workers Metadata Read-Only",
    "Workers R2 Storage Read",
    "Zone Settings Read",
    "Zone Settings Write",
    "Zone WAF Read",
  ]);
  expect(await run("cloudflare_list_zones")).toMatchObject({ ok: true });
});

// What Agent Tools itself needs.

/** What setting up Home Connection leaves behind: a tunnel, a lock and a key to it. */
function addHomeConnection() {
  const name = "agent-tools-home-connection-0123456789abcdef";
  const tunnel = "77777777-2222-4333-8444-555555555555";
  const { state } = fake;
  state.tunnels.push({
    ...(state.tunnels[0] as (typeof state.tunnels)[number]),
    ...{ id: tunnel, name },
  });
  state.routes.set(tunnel, [
    { hostname: BOX, service: `http://127.0.0.1:${PORT_OF_SERVE}` },
    { service: "http_status:404" },
  ]);
  state.records[idOf("example.com")]?.push({
    ...{ id: idOf("box"), type: "CNAME", name: BOX, ttl: 1, comment: name },
    ...{ content: `${tunnel}.cfargotunnel.com`, proxied: true },
    ...{ proxiable: true, created_on: "", modified_on: "" },
  });
  const policy = {
    ...{ id: "policy-box", name, decision: "non_identity" },
    include: [{ service_token: { token_id: "token-box" } }],
  };
  state.applications.push({
    ...{ id: "app-box", name, type: "self_hosted", domain: BOX },
    policies: [policy],
  });
  state.serviceTokens.push({
    ...(state.serviceTokens[0] as (typeof state.serviceTokens)[number]),
    ...{ id: "token-box", name, client_id: "box.access" },
  });
  return { name, tunnel };
}

test("the way home stays as it is, whatever a tool is asked", async () => {
  const { name } = addHomeConnection();
  const before = structuredClone({ ...fake.state, finishLate: undefined });
  const route = { tunnel: name, address: BOX };
  const attempts: [name: string, input: Input][] = [
    ["change_tunnel_route", { ...route, service: "http://localhost:80" }],
    ["remove_tunnel_route", route],
    // Another address in the same tunnel, and our own in another one.
    [
      "add_tunnel_route",
      { tunnel: name, address: "x.example.com", service: "http://localhost:1" },
    ],
    ["add_tunnel_route", { ...route, tunnel: "garage", service: "http://a:1" }],
    ["update_access_application", { application: name, session: "1h" }],
    ["update_access_application", { application: "app-box", policies: "Ada" }],
    ["delete_access_application", { application: name }],
    // One in front of it that doesn't know our token.
    ["create_access_application", { name: "Mine", address: BOX, policies: "" }],
    [
      "create_access_application",
      { name: "Mine", address: `${BOX}/tools`, policies: "" },
    ],
    ["update_access_application", { application: "Notes", address: BOX }],
    [
      "update_access_policy",
      { policy: name, application: name, ips: "1.1.1.1" },
    ],
    ["delete_access_policy", { policy: "policy-box", application: name }],
    ["delete_access_service_token", { token: name }],
    // And the app itself, which has no lock in front.
    ["create_access_application", { name: "All", address: APP, policies: "" }],
    [
      "create_access_application",
      { name: "All", address: "*.example.com", policies: "Ada" },
    ],
    [
      "create_redirect",
      { zone: "example.com", name: "x", from: APP, to: "https://example.net" },
    ],
    [
      "create_redirect",
      {
        zone: "example.com",
        ...{ name: "x", from: `${BOX}/a`, to: "https://example.net" },
      },
    ],
    [
      "create_firewall_rule",
      { zone: "example.com", name: "x", action: "block", address: APP },
    ],
    [
      "change_zone_setting",
      { zone: "example.com", setting: "ssl", value: "off" },
    ],
    [
      "change_zone_setting",
      { zone: "example.com", setting: "ssl", value: "flexible" },
    ],
    [
      "change_zone_setting",
      {
        zone: "example.com",
        ...{ setting: "security_level", value: "under_attack" },
      },
    ],
  ];
  for (const [tool, input] of attempts) {
    for (const sent of [input, { ...input, confirm: true }]) {
      const { code, message } = await refusalOf(tool, sent);
      expect({ tool, input, code, message }).toEqual({
        ...{ tool, input, code: "invalid_input" },
        message: expect.stringMatching(/^Agent Tools itself needs /),
      });
    }
  }
  expect({ ...fake.state, finishLate: undefined }).toEqual(before);

  // Its key may last longer.
  await change("extend_access_service_token", { token: name });
  expect(fake.state.changes).toHaveLength(1);
});

test("what's behind our own addresses is found by what it does, not by its name", async () => {
  const { tunnel } = addHomeConnection();
  const { state } = fake;
  for (const each of [
    ...state.tunnels,
    ...state.applications,
    ...state.serviceTokens,
  ]) {
    if (each.name.startsWith("agent-tools-")) each.name = "mine";
  }
  // Its route isn't enough to tell, because the record leads there.
  state.routes.set(tunnel, [{ service: "http_status:404" }]);
  for (const [tool, input] of [
    [
      "add_tunnel_route",
      { tunnel: "mine", address: "x.example.com", service: "http://a:1" },
    ],
    ["delete_access_application", { application: "mine" }],
    ["delete_access_service_token", { token: "mine" }],
  ] as const) {
    expect(
      (await refusalOf(tool, { ...input, confirm: true })).message,
    ).toStartWith(`Agent Tools itself needs ${BOX}`);
  }
  // Any token opens it now, or one that's in a group, so this may be the one.
  const lock = state.applications.find(({ id }) => id === "app-box");
  for (const rule of [
    { any_valid_service_token: {} },
    { group: { id: "group-1" } },
  ]) {
    if (lock) {
      const any = { id: "any", decision: "non_identity" };
      lock.policies = [{ ...any, include: [rule] }];
    }
    expect(
      (await refusalOf("delete_access_service_token", { token: "ci" })).message,
    ).toContain(BOX);
  }
  expect(state.changes).toEqual([]);
});

test("no other address may lead to the program that Agent Tools runs at home", async () => {
  const { HOME_BOX_PORT } = await import("@agent-tools/internal");
  for (const host of [
    ...["localhost", "LOCALHOST.", "box.localhost", "127.0.0.1", "127.1"],
    ...["127.9.9.9", "0.0.0.0", "0", "[::1]", "[::]", "[0:0:0:0:0:0:0:1]"],
    ...["[::ffff:127.0.0.1]", "[::ffff:7f00:1]"],
  ]) {
    const service = `http://${host}:${HOME_BOX_PORT}`;
    const input = { tunnel: "garage", address: "garage.example.com", service };
    expect((await refusalOf("change_tunnel_route", input)).message).toContain(
      "without its lock",
    );
    expect(
      (
        await refusalOf("add_tunnel_route", {
          ...input,
          address: "b.example.com",
        })
      ).message,
    ).toContain("without its lock");
  }
});

test("without knowing its own addresses, nothing that could break one is changed", async () => {
  hosts = undefined;
  const safe = [
    "cloudflare_purge_cache",
    "cloudflare_set_development_mode",
    "cloudflare_deploy_pages_branch",
    "cloudflare_roll_back_pages",
    "cloudflare_create_access_policy",
    "cloudflare_extend_access_service_token",
    "cloudflare_create_email_address",
    "cloudflare_delete_email_address",
    "cloudflare_create_email_rule",
    "cloudflare_update_email_rule",
    "cloudflare_delete_email_rule",
    "cloudflare_set_catch_all_email",
  ];
  for (const { tool, input } of changes) {
    const result = await run(tool, { ...input, confirm: true });
    expect({ tool, ok: result.ok }).toEqual({ tool, ok: safe.includes(tool) });
    if (result.ok) continue;
    expect(result.error).toMatchObject({
      code: "internal",
      message: expect.stringContaining(
        "only be changed through the hosted app",
      ),
    });
  }
  expect(fake.state.changes).toHaveLength(safe.length);
});

// Access.

test("an application says who gets in, and what is open without it", async () => {
  expect(
    await previewOf("create_access_application", {
      ...{ name: "Photos", address: "Photos.example.com/", policies: "Ada" },
    }),
  ).toBe(`Would create: Photos, in front of photos.example.com, with a login that lasts 24h. Policies: Ada (allow: email ada@example.com, but only geo NL, but not new_kind)
From then on, only who a policy lets in can open that address.`);
  expect(
    await previewOf("create_access_application", {
      ...{ name: "Shut", address: "shut.example.com", policies: "" },
    }),
  ).toContain("Policies: none, so nobody gets in");
  expect(
    await previewOf("delete_access_application", { application: "Notes" }),
  ).toEndWith(
    "Nothing would guard notes.example.com anymore: anybody who knows the address could open it.",
  );
  const moved = { application: "Notes", address: "new.example.com" };
  expect(await previewOf("update_access_application", moved)).toContain(
    "Nothing would guard notes.example.com anymore",
  );
  await change("update_access_application", moved);
  expect(fake.state.changes[0]?.body).toMatchObject({
    domain: "new.example.com",
    destinations: [{ type: "public", uri: "new.example.com" }],
    allowed_idps: ["idp-1"],
  });

  // Behind one for the whole zone, it stays closed.
  hosts = [];
  await change("create_access_application", {
    ...{ name: "All", address: "*.example.com", policies: "Ada" },
  });
  expect(
    await previewOf("delete_access_application", { application: "Notes" }),
  ).not.toContain("Nothing would guard");
});

test("an application that can't be changed whole isn't changed", async () => {
  const wiki = { application: "Wiki", session: "1h" };
  expect(
    (await refusalOf("update_access_application", wiki)).message,
  ).toContain("with a password");
  const saas = { application: "Payroll", session: "1h" };
  expect(
    (await refusalOf("update_access_application", saas)).message,
  ).toContain("type saas");
  const notes = fake.state.applications.find(({ id }) => id === "app-notes");
  Object.assign(notes ?? {}, {
    destinations: [{ uri: "notes.example.com" }, { uri: "n.example.com" }],
  });
  const both = { application: "Notes", address: "x.example.com" };
  expect(
    (await refusalOf("update_access_application", both)).message,
  ).toContain("several addresses");
  expect(
    (await refusalOf("update_access_application", { application: "Notes" }))
      .message,
  ).toContain("already like that");
  for (const [address, why] of [
    ["example.net", "isn't in a zone"],
    ["wiki.example.com", "is in front of wiki.example.com already"],
  ] as const) {
    const input = { name: "x", address, policies: "Ada" };
    expect(
      (await refusalOf("create_access_application", input)).message,
    ).toContain(why);
  }
  expect(fake.state.changes).toEqual([]);
});

test("a policy that opens something says so, and one that can't work is refused", async () => {
  const policy = (input: Input) => ({ name: "P", ...input });
  for (const [input, words] of [
    [{ decision: "bypass", everyone: "on" }, "turns Access off"],
    [{ decision: "allow", everyone: "on" }, "anybody with an email address"],
    [{ decision: "non_identity", ips: "10.0.0.0/8" }, "without signing in"],
  ] as const) {
    expect(await previewOf("create_access_policy", policy(input))).toContain(
      words,
    );
  }
  expect(
    await previewOf(
      "create_access_policy",
      policy({ decision: "non_identity", serviceTokens: "ci" }),
    ),
  ).toBe(`Would create: P (non_identity: service_token token-ci)
It does nothing until an application has it.`);
  for (const [input, why] of [
    [{ decision: "allow" }, "has to say whom"],
    [{ decision: "bypass", emails: "a@example.com" }, "nobody signs in"],
    [{ decision: "allow", serviceTokens: "ci" }, "only works with"],
    [{ decision: "allow", serviceTokens: "nobody" }, "No Cloudflare service"],
    [{ decision: "allow", emails: "nobody" }, "email"],
    [{ decision: "allow", countries: "Holland" }, "two letters"],
  ] as const) {
    expect(
      (await refusalOf("create_access_policy", policy(input))).message,
    ).toContain(why);
  }
  expect(
    await previewOf("update_access_policy", {
      policy: "Ada",
      emails: "",
      ips: "10.0.0.1",
    }),
  ).toBe(`Now: Ada (allow: email ada@example.com, but only geo NL, but not new_kind)
Then: Ada (allow: ip 10.0.0.1, but only geo NL, but not new_kind)
Applications with it: Wiki, Notes.`);
  expect(
    (await refusalOf("update_access_policy", { policy: "Ada", emails: "" }))
      .message,
  ).toContain("has to say whom");
});

test("a policy that belongs to one application is changed there", async () => {
  const notes = fake.state.applications.find(({ id }) => id === "app-notes");
  notes?.policies.push({
    ...{ id: "own", name: "Bob", decision: "allow", precedence: 2 },
    include: [{ email: { email: "bob@example.com" } }],
  });
  const own = { policy: "Bob", application: "Notes" };
  expect(
    (await refusalOf("update_access_policy", { policy: "Bob", ips: "1.1.1.1" }))
      .code,
  ).toBe("not_found");
  await change("update_access_policy", { ...own, emails: "bob@example.net" });
  await change("delete_access_policy", own);
  const path = `/client/v4/accounts/${ACCOUNT.id}/access/apps/app-notes/policies/own`;
  expect(fake.state.changes).toMatchObject([
    // Where it stands among the others has to survive.
    { method: "PUT", path, body: { precedence: 2 } },
    { method: "DELETE", path },
  ]);
});

test("a deleted service token says what it opens", async () => {
  fake.state.policies.push({
    ...(fake.state.policies[0] as (typeof fake.state.policies)[number]),
    ...{ id: "policy-ci", name: "Builds", decision: "non_identity" },
    include: [{ service_token: { token_id: "token-ci" } }] as never,
  });
  expect(
    await previewOf("delete_access_service_token", { token: "ci" }),
  ).toBe(`Would delete: ci, which ends 2027-01-02
Whatever uses it is locked out at once, and it can't be brought back.
Policies that let it in: Builds.`);
});

// Tunnels.

test("a route goes where it counts, and says what's missing around it", async () => {
  const { state } = fake;
  state.routes.set(TUNNEL_ID, [
    { hostname: "garage.example.com", path: "^/api", service: "http://a:1" },
    { hostname: "*.example.com", service: "http://b:1" },
    { service: "http_status:404" },
  ]);
  state.tunnelSettings.set(TUNNEL_ID, {
    "warp-routing": { enabled: true },
    originRequest: { connectTimeout: 10 },
  });
  const wiki = {
    ...{ tunnel: "garage", address: "wiki.example.com" },
    service: "http://localhost:3000",
  };
  expect(await previewOf("add_tunnel_route", wiki)).toBe(
    `Would add to garage: wiki.example.com → http://localhost:3000
No DNS record leads here yet. It takes a proxied CNAME from wiki.example.com to ${TUNNEL_ID}.cfargotunnel.com.
Access guards it: Wiki.`,
  );
  await change("add_tunnel_route", wiki);
  await change("add_tunnel_route", {
    ...wiki,
    ...{ address: "garage.example.com", path: "^/photos" },
  });
  // Before the star, which would take its visitors. The rest of the settings stays.
  expect(fake.state.changes.at(-1)?.body).toEqual({
    config: {
      "warp-routing": { enabled: true },
      originRequest: { connectTimeout: 10 },
      ingress: [
        {
          hostname: "garage.example.com",
          path: "^/photos",
          service: "http://localhost:3000",
        },
        {
          hostname: "garage.example.com",
          path: "^/api",
          service: "http://a:1",
        },
        { hostname: "wiki.example.com", service: "http://localhost:3000" },
        { hostname: "*.example.com", service: "http://b:1" },
        { service: "http_status:404" },
      ],
    },
  });
  state.records[idOf("example.com")]?.push({
    ...(state.records[idOf("example.com")]?.[0] as never as object),
    ...{ id: idOf("open"), type: "CNAME", name: "open.example.com" },
    content: `${TUNNEL_ID}.cfargotunnel.com`,
  } as never);
  expect(
    await previewOf("add_tunnel_route", {
      ...wiki,
      address: "open.example.com",
    }),
  ).toBe(`Would add to garage: open.example.com → http://localhost:3000
No Access application guards it, so anybody who knows the address can open it.`);
});

test("a route that's there, isn't there, or is in a file is refused", async () => {
  const garage = { tunnel: "garage", address: "garage.example.com" };
  const service = "http://localhost:80";
  for (const [tool, input, why] of [
    [
      "add_tunnel_route",
      { ...garage, service },
      "has a route for that already",
    ],
    ["change_tunnel_route", { ...garage, service }, "already like that"],
    [
      "remove_tunnel_route",
      { ...garage, path: "^/x" },
      "no route for garage.example.com with the path",
    ],
    ["remove_tunnel_route", { ...garage, tunnel: "by-hand" }, "in a file"],
    [
      "add_tunnel_route",
      { tunnel: "garage", address: "a.example.net", service },
      "isn't in a zone",
    ],
    [
      "add_tunnel_route",
      { ...garage, service: "file:///etc/passwd" },
      "Must be such as",
    ],
  ] as [string, Input, string][]) {
    expect(
      (await refusalOf(tool, { ...input, confirm: true })).message,
    ).toContain(why);
  }
  expect(fake.state.changes).toEqual([]);
});

// Redirects and firewall rules.

test("a redirect that goes in circles, does nothing or is there already says so", async () => {
  const redirect = (from: string, to: string, more: Input = {}) => ({
    ...{ zone: "example.com", name: "x", from, to },
    ...more,
  });
  for (const [from, to, more] of [
    ["www.example.com", "https://www.example.com/new", {}],
    ["www.example.com/a", "https://www.example.com/a", {}],
    ["www.example.com/a/*", "https://www.example.com/a/b", {}],
    ["www.example.com/a/*", "https://www.example.com", { keepPath: "on" }],
  ] as const) {
    expect(
      (await refusalOf("create_redirect", redirect(from, to, more))).message,
    ).toContain("in circles");
  }
  expect(
    await previewOf(
      "create_redirect",
      redirect("www.example.com/a", "https://www.example.com/b"),
    ),
  ).toBe(
    'Would create: "x": www.example.com/a → https://www.example.com/b, status 302, always to that address, with the query',
  );
  expect(
    await previewOf(
      "create_redirect",
      redirect("nowhere.example.com", "https://example.net"),
    ),
  ).toContain("No proxied DNS record leads to nowhere.example.com");
  expect(
    (
      await refusalOf(
        "create_redirect",
        redirect("blog.example.org", "https://example.net"),
      )
    ).message,
  ).toContain("isn't in the zone example.com");
  expect(
    (
      await refusalOf("create_redirect", {
        ...redirect("blog.example.org", "https://example.net"),
        zone: "example.org",
      })
    ).message,
  ).toContain(`The redirect ${idOf("old-blog")} is about blog.example.org`);
  // Nothing but an address gets into Cloudflare's own language.
  for (const from of [
    'a.example.com" or true or "',
    'a.example.com/" or true or "',
    "a.example.com/x\\",
    "*.example.com",
  ]) {
    expect(
      (await refusalOf("create_redirect", redirect(from, "https://a.example")))
        .code,
    ).toBe("invalid_input");
  }
  for (const to of [
    'https://a.example/"x',
    "https://a.example/\\x",
    "a.example",
  ]) {
    expect(
      (await refusalOf("create_redirect", redirect("www.example.com", to)))
        .code,
    ).toBe("invalid_input");
  }
  expect(fake.state.changes).toEqual([]);
});

test("a rule written by hand is shown, and changed only where it can't hit our own addresses", async () => {
  const { rulesets } = fake.state;
  const org = { zone: "example.org" };
  const redirect = { ...org, redirect: idOf("by-hand") };
  const bots = { ...org, rule: idOf("bots") };
  for (const [tool, input] of [
    ["update_redirect", { ...redirect, state: "off" }],
    ["update_firewall_rule", { ...bots, state: "off" }],
  ] as [string, Input][]) {
    const { message, preview } = await refusalOf(tool, input);
    expect(message).toContain("written by hand");
    expect(preview).toBeDefined();
  }
  expect(await previewOf("delete_firewall_rule", bots)).toContain(
    'managed_challenge when (http.user_agent contains "curl")',
  );

  // The same rules in the zone that our own addresses are in.
  rulesets[idOf("example.com")] = rulesets[idOf("example.org")] ?? [];
  const com = { zone: "example.com" };
  for (const [tool, input] of [
    ["update_redirect", { ...redirect, ...com, state: "off" }],
    ["delete_redirect", { ...redirect, ...com }],
    ["update_firewall_rule", { ...bots, ...com, state: "off" }],
    ["delete_firewall_rule", { ...bots, ...com }],
  ] as [string, Input][]) {
    expect((await refusalOf(tool, input)).message).toStartWith(
      `Agent Tools itself needs ${APP}, and this`,
    );
  }
  // Plain ones, but about our own address.
  const about = { expression: `http.host eq "${APP}"`, enabled: true };
  const values = { from_value: { target_url: { value: "https://a.example" } } };
  for (const ruleset of rulesets[idOf("example.com")] ?? []) {
    ruleset.rules.push({
      ...about,
      id: idOf("ours"),
      description: "Ours",
      version: "1",
      last_updated: "2026-01-02T03:04:05Z",
      ...(ruleset.phase === "http_request_dynamic_redirect"
        ? { action: "redirect", action_parameters: values }
        : { action: "block" }),
    });
  }
  const other = "other.example.com";
  for (const [tool, input] of [
    ["update_redirect", { redirect: idOf("ours"), from: other }],
    ["delete_redirect", { redirect: idOf("ours") }],
    ["update_firewall_rule", { rule: idOf("ours"), address: other }],
    ["delete_firewall_rule", { rule: idOf("ours") }],
  ] as [string, Input][]) {
    expect((await refusalOf(tool, { ...com, ...input })).message).toContain(
      "is about its visitors",
    );
  }
  // One that lets visitors past the others may be how Agent Tools gets in.
  const skip = rulesets[idOf("example.com")]?.[1]?.rules[0];
  if (skip) Object.assign(skip, { action: "skip", expression: "true" });
  expect(
    (
      await refusalOf("delete_firewall_rule", {
        ...com,
        rule: idOf("no-admin"),
      })
    ).message,
  ).toContain("written by hand");
  expect(fake.state.changes).toEqual([]);
});

test("a rule for a whole zone spares our own addresses, and stops nobody by mistake", async () => {
  const rule = { zone: "example.com", name: "x", action: "block" };
  expect(
    await previewOf("create_firewall_rule", { ...rule, exceptCountries: "nl" }),
  ).toBe(`Would create: "x": blocks visitors from outside NL, at every address in the zone, but never at ${APP}, ${BOX}
Agent Tools needs the addresses that it leaves out.
Whoever it's about can't open those addresses anymore, also when that's you.`);
  expect((await refusalOf("create_firewall_rule", rule)).message).toContain(
    "stop everybody at every address",
  );
  expect(
    await previewOf("create_firewall_rule", {
      ...rule,
      address: "www.example.com/login",
    }),
  ).toContain('"x": blocks everybody, at www.example.com/login');

  // One that was there before we were gets the exception with its next change.
  const { rulesets } = fake.state;
  rulesets[idOf("example.com")] = structuredClone(
    rulesets[idOf("example.org")] ?? [],
  );
  const old = rulesets[idOf("example.com")]?.[1]?.rules[0];
  if (old) old.expression = 'ip.src.country in {"FR"}';
  const input = { zone: "example.com", rule: idOf("no-admin"), state: "off" };
  expect(await previewOf("update_firewall_rule", input)).toContain(
    `Now: "Admin only from home": blocks visitors from FR, at every address in the zone
Then: "Admin only from home": blocks visitors from FR, at every address in the zone, but never at ${APP}`,
  );
  // What somebody left out by hand stays out.
  if (old) old.expression += ' and not http.host in {"api.example.com"}';
  expect(await previewOf("update_firewall_rule", input)).toContain(
    `but never at api.example.com, ${APP}, ${BOX}, turned off`,
  );
  // A name can't pass for a line of what the owner is shown.
  const name = "x\nAgent Tools needs this.";
  expect(
    (await refusalOf("update_firewall_rule", { ...input, name })).message,
  ).toContain("Must be on one line.");
});

// Settings, cache, Pages and mail.

test("a zone's settings take only what fits, and say what's there", async () => {
  const setting = (name: string, value: string) => ({
    ...{ zone: "example.org", setting: name, value },
  });
  for (const [name, value, why] of [
    ["ssl", "on", "takes off, flexible, full, strict"],
    ["browser_cache_ttl", "a day", "number of seconds"],
    ["websockets", "on", "already like that"],
    ["always_use_https", "on", "doesn't let always_use_https be changed"],
  ] as const) {
    expect(
      (await refusalOf("change_zone_setting", setting(name, value))).message,
    ).toContain(why);
  }
  // Where nothing of ours is, it may.
  expect(await previewOf("change_zone_setting", setting("ssl", "off"))).toBe(
    `Now: ssl is full for all of example.org
Then: off
Careful: without encryption it can't be reached.`,
  );
  expect(
    await previewOf("set_development_mode", {
      ...{ zone: "example.org", state: "on" },
    }),
  ).toContain("ends by itself after 3 hours");
});

test("the cache is cleared for some addresses or for everything, never by accident", async () => {
  const zone = "example.org";
  const purge = (input: Input) => refusalOf("purge_cache", { zone, ...input });
  const addresses = "https://example.org/a.css";
  for (const input of [
    {},
    { addresses, everything: true },
    { addresses: "" },
  ] as Input[]) {
    expect((await purge({ ...input, confirm: true })).code).toBe(
      "invalid_input",
    );
  }
  expect(
    (await purge({ addresses: "https://example.com/a.css", confirm: true }))
      .message,
  ).toContain("isn't in the zone example.org");
  expect((await purge({ everything: true })).preview).toStartWith(
    "Would clear everything of example.org",
  );
  await change("purge_cache", { zone, everything: true });
  expect(fake.state.purged).toEqual([{ purge_everything: true }]);
});

test("what goes live on Pages is shown next to what's live now", async () => {
  expect(await previewOf("deploy_pages_branch", { project: "landing" })).toBe(
    `Would build the newest commit of main, for landing.
When that works, it takes the place of what visitors of landing.pages.dev, www.example.org see now: dep-new, from 2026-01-02, branch main, commit ad9ccd9, "New colors"`,
  );
  expect(
    await previewOf("deploy_pages_branch", { project: "landing", branch: "x" }),
  ).toContain("What's live stays as it is.");
  expect(
    (await refusalOf("deploy_pages_branch", { project: "by-upload" })).message,
  ).toContain("isn't connected to a repository");
  for (const [deployment, why] of [
    ["dep-new", "live already"],
    ["dep-try", "Only a deployment that was live before"],
    ["gone", "doesn't have that"],
  ] as const) {
    const input = { project: "landing", deployment, confirm: true };
    expect((await refusalOf("roll_back_pages", input)).message).toContain(why);
  }
  expect(fake.state.changes).toEqual([]);
});

test("mail only goes on to a mailbox whose owner agreed", async () => {
  const zone = "example.com";
  const rule = { zone, address: "new@example.com" };
  for (const [input, why] of [
    [{ ...rule, forwardTo: NEW_MAILBOX }, "hasn't opened Cloudflare's link"],
    [{ ...rule, forwardTo: "eve@example.net" }, "doesn't know eve@example.net"],
    [rule, "Say which address"],
    [{ ...rule, action: "drop", forwardTo: MAILBOX }, "doesn't go on anywhere"],
    [
      { ...rule, address: "new@example.org", forwardTo: MAILBOX },
      "isn't an address in the zone",
    ],
    [
      { ...rule, address: "Hello@example.com", forwardTo: MAILBOX },
      `The rule ${idOf("hello")} is about`,
    ],
  ] as [Input, string][]) {
    expect((await refusalOf("create_email_rule", input)).message).toContain(
      why,
    );
  }
  expect(
    await previewOf("update_email_rule", {
      ...{ zone, rule: idOf("bills"), forwardTo: MAILBOX },
    }),
  ).toBe(`Now: Mail to bills@example.com goes to the worker cleanup
Then: Mail to bills@example.com goes on to ${MAILBOX}`);
  expect(
    await previewOf("delete_email_rule", { zone, rule: idOf("hello") }),
  ).toBe(`Would delete: Mail to hello@example.com goes on to ${MAILBOX}
After that, it's one of the other addresses. Mail to every other address is thrown away (turned off)`);
  expect(await previewOf("delete_email_address", { email: MAILBOX })).toBe(
    `Would delete ${MAILBOX} as an address that mail can go on to.
These would stop working: Mail to hello@example.com goes on to ${MAILBOX}.`,
  );
  expect(
    (await refusalOf("create_email_address", { email: MAILBOX.toUpperCase() }))
      .message,
  ).toContain("is there already");
  expect(
    (await refusalOf("set_catch_all_email", { zone, action: "off" })).message,
  ).toContain("already like that");
  await change("set_catch_all_email", { zone, action: "drop" });
  expect(
    await previewOf("set_catch_all_email", { zone, action: "off" }),
  ).toContain("goes back to who sent it");
});

test("the analytics' own words come next to the message", async () => {
  const input = { zone: "example.org", hours: 720 };
  const at = Date.now;
  // The plan doesn't keep it for that long.
  Date.now = () => Date.parse("2026-11-25T00:00:00Z");
  try {
    expect(await refusalOf("list_firewall_events", input)).toEqual({
      code: "invalid_input",
      message: "Cloudflare's analytics refused this.",
      preview: "Cloudflare says: cannot request data older than 31d",
    });
  } finally {
    Date.now = at;
  }
});

/** So a test above can't pass because the stand-in has nothing. */
test("the stand-in has what the refusals are about", () => {
  const { name } = addHomeConnection();
  const names = (items: { name: string }[]) => items.map((each) => each.name);
  const { applications, tunnels, serviceTokens } = fake.state;
  for (const items of [
    applications as FakeApplication[],
    tunnels,
    serviceTokens,
  ]) {
    expect(names(items)).toContain(name);
  }
});
