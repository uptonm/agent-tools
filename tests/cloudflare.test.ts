import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { cloudflare } from "@agent-tools/cloudflare";
import { attempt, type ToolContext } from "@agent-tools/internal";
import { rerouteCloudflare } from "./fake-cloudflare-api";
import {
  ACCOUNT,
  idOf,
  OTHER_ACCOUNT,
  SAAS_SECRET,
  SCIM_PASSWORD,
  TUNNEL_ID,
} from "./fake-cloudflare-data";
import { Refusal, startFakeCloudflareApi } from "./fake-cloudflare-server";

/** The tools and the sign-in, against a fake that refuses what Cloudflare refuses. */

const fake = startFakeCloudflareApi();
let undo: () => void;
beforeAll(() => {
  undo = rerouteCloudflare(fake.url);
});
afterAll(async () => {
  undo();
  await fake.stop();
});

const { connection } = cloudflare;
if (connection?.kind !== "oauth") throw new Error("Cloudflare has no sign-in.");
const { app } = connection;
if (!app) throw new Error("Cloudflare has no client.");

const client = {
  app: { clientId: fake.app.clientId, clientSecret: fake.app.clientSecret },
  settings: {},
  redirectUri: "https://tools.example.com/connectors/cloudflare/callback",
};
/** What the button asks for, as Cloudflare's page gets it. */
const signInPage = async () =>
  new URL(
    await connection.signInPage(client, { state: "s", challenge: CHALLENGE }),
  );
const VERIFIER = "verifier";
const CHALLENGE = new Bun.CryptoHasher("sha256")
  .update(VERIFIER)
  .digest("base64url");

const SCOPES = [
  "zone.read",
  "dns.write",
  "argotunnel.read",
  "access-app.read",
  "access-policy.read",
  "access-service-token.read",
];

let accessToken = "";
let hosts: string[] | undefined;
let saved: Record<string, string> = {};
beforeEach(() => {
  fake.reset();
  accessToken = fake.createToken(SCOPES);
  hosts = ["tools.example.com", "box.lab.example.com"];
  saved = {};
});

async function run(name: string, input: object = {}) {
  const tool = cloudflare.tools.find(
    (each) => each.name === `cloudflare_${name}`,
  );
  if (!tool) throw new Error(`No tool ${name}.`);
  const known = hosts;
  const context: ToolContext = {
    userId: "user_owner",
    keys: { read: async () => ({ ...saved, accessToken }) },
    ...(known && { ownHosts: async () => known }),
  };
  return attempt(() => tool.run(input, context), String);
}

/** What a tool returns. */
async function call(name: string, input?: object) {
  const result = await run(name, input);
  if (!result.ok) throw new Error(result.error.message);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return result.output as any;
}

async function refusalOf(name: string, input?: object) {
  const result = await run(name, input);
  if (result.ok) throw new Error(`${name} wasn't refused.`);
  return result.error;
}

const zone = "example.com";
const confirm = true;
const recordsIn = (name: string) => fake.state.records[idOf(name)] ?? [];
const namesOf = (records: { name: string }[]) =>
  records.map(({ name }) => name);

// Reading.

test("zones by name or ID", async () => {
  expect(await call("list_zones")).toMatchObject({
    zones: [
      { name: "example.com", status: "active", account: ACCOUNT.name },
      { name: "example.org" },
    ],
    hasMore: false,
  });
  const byName = await call("get_zone", { zone: "Example.com" });
  expect(byName).toMatchObject({ id: idOf(zone), isPaused: false });
  expect(await call("get_zone", { zone: idOf(zone) })).toEqual(byName);
  expect(await refusalOf("get_zone", { zone: "example.net" })).toEqual({
    code: "not_found",
    message: 'No Cloudflare zone "example.net".',
  });
});

test("records by name, by type and by ID, over several pages", async () => {
  const all = await call("list_dns_records", { zone });
  expect(namesOf(all.records)).toEqual(namesOf(recordsIn(zone)));
  const byName = { zone, name: "WWW.example.com." };
  const { records } = await call("list_dns_records", byName);
  expect(records).toEqual([
    {
      id: idOf("www"),
      type: "CNAME",
      name: "www.example.com",
      content: "shop.example.net",
      proxied: true,
      ttl: "automatic",
      priority: null,
      comment: "The shop",
      createdAt: "2026-01-02T03:04:05.000000Z",
      modifiedAt: "2026-01-02T03:04:05.000000Z",
    },
  ]);
  const one = await call("get_dns_record", { zone, record: idOf("www") });
  expect(one.record).toEqual(records[0]);
  const byType = await call("list_dns_records", { zone, type: "mx" });
  expect(byType.records).toMatchObject([{ priority: 10 }]);
  expect(
    await refusalOf("get_dns_record", { zone, record: idOf("gone") }),
  ).toMatchObject({ code: "not_found" });

  const [first] = recordsIn(zone);
  if (!first) throw new Error("No records.");
  for (let i = 0; i < 120; i++) {
    const name = `n${i}.example.com`;
    recordsIn(zone).push({ ...first, id: idOf(`n${i}`), name });
  }
  const total = recordsIn(zone).length;
  const some = await call("list_dns_records", { zone, limit: total - 1 });
  expect(some).toMatchObject({ hasMore: true });
  expect(some.records).toHaveLength(total - 1);
  expect(await call("list_dns_records", { zone, limit: total })).toMatchObject({
    hasMore: false,
  });
});

test("tunnels, with their status and routes", async () => {
  expect(await call("list_tunnels")).toMatchObject({
    tunnels: [
      { id: TUNNEL_ID, name: "garage", status: "healthy" },
      { name: "by-hand", status: "down" },
    ],
  });
  const tunnel = await call("get_tunnel", { tunnel: "garage" });
  expect(tunnel).toMatchObject({
    id: TUNNEL_ID,
    routes: [
      { hostname: "garage.example.com", service: "http://localhost:80" },
      { hostname: null, service: "http_status:404" },
    ],
    connections: [{ location: "ams01", cloudflaredVersion: "2026.11.0" }],
  });
  // Its routes are in a file at home, which isn't the same as having none.
  expect(await call("get_tunnel", { tunnel: "by-hand" })).toMatchObject({
    routesSetOn: "local",
    routes: null,
  });
});

test("Access, without the secrets that Cloudflare sends along", async () => {
  const applications = await call("list_access_applications");
  expect(applications.applications).toMatchObject([
    {
      name: "Wiki",
      type: "self_hosted",
      domain: "wiki.example.com",
      policies: [{ name: "Ada", decision: "allow" }],
    },
    { name: "Notes", sessionDuration: "24h" },
    { name: "Payroll", type: "saas" },
  ]);
  const shared = await call("list_access_policies");
  expect(shared.policies).toEqual([
    {
      id: "policy-ada",
      name: "Ada",
      isShared: true,
      decision: "allow",
      include: ["email ada@example.com"],
      require: ["geo NL"],
      exclude: ["new_kind"],
    },
  ]);
  expect(await call("list_access_policies", { application: "wiki" })).toEqual(
    shared,
  );
  const tokens = await call("list_access_service_tokens");
  expect(tokens.serviceTokens).toMatchObject([{ name: "ci", isEnabled: true }]);

  const everything = JSON.stringify([applications, shared, tokens]);
  for (const secret of [SCIM_PASSWORD, SAAS_SECRET, "ci-client-id"]) {
    expect(everything).not.toContain(secret);
  }
});

test("with more than one account, the user chooses", async () => {
  const [, other] = fake.state.zones;
  if (!other) throw new Error("No second zone.");
  other.account = OTHER_ACCOUNT;
  expect(await refusalOf("list_tunnels")).toMatchObject({ code: "ambiguous" });
  saved = { account: ACCOUNT.name };
  expect((await call("list_tunnels")).tunnels).toHaveLength(2);
  saved = { account: "Someone else" };
  expect(await refusalOf("list_tunnels")).toMatchObject({ code: "not_found" });
});

// Changing records.

test("creating shows the record first, then makes exactly that", async () => {
  const input = {
    zone,
    type: "CNAME",
    name: "Blog.example.com",
    content: "blog.example.net.",
    proxied: "on",
  };
  const refused = await refusalOf("create_dns_record", input);
  expect(refused).toEqual({
    code: "confirmation_required",
    message: expect.stringContaining(
      "Refusing to create a DNS record of type CNAME for Blog.example.com",
    ),
    preview:
      "Would create: CNAME blog.example.com → blog.example.net, proxied, TTL automatic",
  });
  expect(fake.state.changes).toEqual([]);

  const { created } = await call("create_dns_record", { ...input, confirm });
  expect(created).toMatchObject({
    name: "blog.example.com",
    content: "blog.example.net",
    proxied: true,
  });
  expect(fake.state.changes).toMatchObject([
    { method: "POST", body: { type: "CNAME", name: "blog.example.com" } },
  ]);
});

test("creating says when it takes a name over from a wildcard", async () => {
  const input = { zone, type: "A", content: "192.0.2.50" };
  const over = { ...input, name: "new.lab.example.com" };
  expect((await refusalOf("create_dns_record", over)).preview).toBe(
    `Would create: A new.lab.example.com → 192.0.2.50, not proxied, TTL automatic
This takes new.lab.example.com over from A *.lab.example.com → 192.0.2.9, not proxied, TTL automatic, which answers for it now.`,
  );
  const free = { ...input, name: "free.example.com" };
  expect((await refusalOf("create_dns_record", free)).preview).not.toContain(
    "takes",
  );
});

test("a record that would clash isn't created, even with confirm", async () => {
  const before = structuredClone(fake.state.records);
  const org = "example.org";
  const clashes: [input: object, why: string, id: string][] = [
    [
      { type: "A", name: "www.example.com", content: "192.0.2.3" },
      "CNAME has to be the only one",
      "www",
    ],
    [
      { type: "TXT", name: "www.example.com", content: "hi" },
      "CNAME has to be the only one",
      "www",
    ],
    [
      { type: "CNAME", name: "note.lab.example.com", content: "example.net" },
      "CNAME has to be the only one",
      "lab-note",
    ],
    [
      { type: "A", name: "example.com", content: "192.0.2.3" },
      "split its visitors",
      "apex",
    ],
    [
      { type: "CNAME", name: "example.com", content: "example.net" },
      "CNAME has to be the only one",
      "apex",
    ],
    [
      {
        type: "MX",
        name: "example.com",
        content: "MX.example.net",
        priority: 20,
      },
      "already has this MX record",
      "mail",
    ],
    [
      { type: "TXT", name: "example.com", content: "v=spf1 mx -all" },
      "mail servers ignore both",
      "spf",
    ],
    [
      {
        zone: org,
        type: "A",
        name: "a.team.example.org",
        content: "192.0.2.3",
      },
      "handed over to other name servers",
      "ns",
    ],
  ];
  for (const [input, why, id] of clashes) {
    const { code, message, preview } = await refusalOf("create_dns_record", {
      ...{ zone, confirm },
      ...input,
    });
    expect(code).toBe("invalid_input");
    expect(message).toContain(why);
    // Which one it is stays out of the message, because that's logged.
    expect(message).not.toContain(idOf(id));
    expect(preview).toStartWith(`The other record, ${idOf(id)}: `);
  }
  expect(fake.state.records).toEqual(before);
  expect(fake.state.changes).toEqual([]);

  // These can be next to what's there.
  for (const input of [
    { type: "AAAA", name: "example.com", content: "2001:db8::1" },
    { type: "MX", name: "example.com", content: "b.example.net", priority: 20 },
    { type: "TXT", name: "example.com", content: "site-check=1" },
  ]) {
    await call("create_dns_record", { zone, confirm, ...input });
  }
});

test("values that Cloudflare would change or refuse are refused first", async () => {
  const base = { zone, type: "A", name: "a.example.com", content: "192.0.2.3" };
  for (const [change, why] of [
    [{ name: "a.example.net" }, "isn't in the zone example.com"],
    [{ name: "a" }, "Give the full name"],
    [{ name: "badexample.com" }, "isn't in the zone"],
    [{ proxied: "on", ttl: 300 }, "always automatic"],
    [{ type: "TXT", proxied: "on" }, "can't proxy"],
    [{ priority: 1 }, "has no priority"],
    [{ type: "MX" }, "needs a priority"],
    [{ ttl: 30 }, "60 to 86400"],
    [{ type: "NS" }, "type"],
  ] as const) {
    const input = { ...base, ...change, confirm };
    const { code, message } = await refusalOf("create_dns_record", input);
    expect(code).toBe("invalid_input");
    expect(message).toContain(why);
  }
  expect(fake.state.changes).toEqual([]);
});

test("updating shows the record as it is and what would change, and sends only that", async () => {
  const input = { zone, record: idOf("www"), content: "new.example.net" };
  const refused = await refusalOf("update_dns_record", input);
  expect(refused.code).toBe("confirmation_required");
  expect(refused.message).toContain(
    `Refusing to change DNS record ${idOf("www")} in example.com`,
  );
  expect(refused.message).not.toContain("example.net");
  expect(refused.preview).toBe(
    `Now: CNAME www.example.com → shop.example.net, proxied, TTL automatic, comment "The shop"
Would change: content from shop.example.net to new.example.net`,
  );
  const { before, after } = await call("update_dns_record", {
    ...input,
    confirm,
  });
  expect([before.content, after.content]).toEqual([
    "shop.example.net",
    "new.example.net",
  ]);
  expect(after).toMatchObject({ proxied: true, comment: "The shop" });
  expect(fake.state.changes).toEqual([
    {
      method: "PATCH",
      path: `/client/v4/zones/${idOf(zone)}/dns_records/${idOf("www")}`,
      body: { content: "new.example.net" },
    },
  ]);
});

test("updating can't clash, take a type it doesn't know, or do nothing", async () => {
  const update = (id: string, change: object) =>
    refusalOf("update_dns_record", {
      ...{ zone, record: idOf(id), confirm },
      ...change,
    });
  expect((await update("www", { name: "example.com" })).message).toContain(
    "would clash",
  );
  expect((await update("caa", { content: "x" })).message).toContain(
    "has several parts",
  );
  expect((await update("www", { proxied: "on" })).message).toContain(
    "already like that",
  );
  expect((await update("www", {})).message).toContain("Nothing to change");
  expect(await update("gone", { ttl: 60 })).toMatchObject({
    code: "not_found",
  });
  // Another zone's record isn't found through this one.
  expect(await update("app", { ttl: 60 })).toMatchObject({ code: "not_found" });
  expect(fake.state.changes).toEqual([]);

  // Turning the proxy on also gives up the TTL, and says so.
  recordsIn(zone).push(
    ...recordsIn(zone)
      .slice(-2, -1)
      .map((each) => ({
        ...each,
        id: idOf("slow"),
        name: "slow.example.com",
        ttl: 600,
      })),
  );
  const { preview } = await refusalOf("update_dns_record", {
    zone,
    record: idOf("slow"),
    proxied: "on",
  });
  expect(preview).toEndWith(
    "Would change: proxied from off to on; ttl from 600 seconds to automatic",
  );
});

test("deleting takes one exact ID, and shows the record", async () => {
  const input = { zone, record: idOf("www") };
  expect((await refusalOf("delete_dns_record", input)).preview).toBe(
    'Would delete: CNAME www.example.com → shop.example.net, proxied, TTL automatic, comment "The shop"',
  );
  expect(
    (await refusalOf("delete_dns_record", { zone, record: "www.example.com" }))
      .code,
  ).toBe("invalid_input");
  const count = recordsIn(zone).length;
  const { deleted } = await call("delete_dns_record", { ...input, confirm });
  expect(deleted).toMatchObject({ id: idOf("www"), name: "www.example.com" });
  expect(recordsIn(zone)).toHaveLength(count - 1);
  // A second time finds nothing, rather than something else.
  expect(
    await refusalOf("delete_dns_record", { ...input, confirm }),
  ).toMatchObject({ code: "not_found" });
});

test("what Agent Tools itself depends on can't be changed, however indirectly", async () => {
  const org = "example.org";
  const attempts: [name: string, input: object][] = [
    // The app's own record, and the one it leads on to in another zone.
    [
      "update_dns_record",
      { zone, record: idOf("tools"), content: "x.example.net" },
    ],
    ["update_dns_record", { zone, record: idOf("tools"), comment: "mine" }],
    [
      "update_dns_record",
      { zone, record: idOf("tools"), name: "t.example.com" },
    ],
    ["delete_dns_record", { zone, record: idOf("tools") }],
    ["update_dns_record", { zone: org, record: idOf("app"), ttl: 60 }],
    ["delete_dns_record", { zone: org, record: idOf("app") }],
    // Who may issue its certificate.
    ["delete_dns_record", { zone, record: idOf("caa") }],
    // The home box is behind a wildcard.
    ["delete_dns_record", { zone, record: idOf("wild") }],
    [
      "update_dns_record",
      { zone, record: idOf("wild"), content: "192.0.2.10" },
    ],
    [
      "create_dns_record",
      { zone, type: "A", name: "BOX.lab.example.com.", content: "192.0.2.9" },
    ],
    [
      "create_dns_record",
      { zone, type: "TXT", name: "box.lab.example.com", content: "x" },
    ],
    // Moving another record on to its name.
    [
      "update_dns_record",
      { zone, record: idOf("lab-note"), name: "box.lab.example.com" },
    ],
  ];
  const before = structuredClone(fake.state.records);
  for (const [name, input] of attempts) {
    for (const sent of [input, { ...input, confirm }]) {
      expect(await refusalOf(name, sent)).toMatchObject({
        code: "invalid_input",
        message: expect.stringContaining("Agent Tools itself needs"),
      });
    }
  }
  expect(fake.state.records).toEqual(before);
  expect(fake.state.changes).toEqual([]);

  // A name in between hides the wildcard from what's below it.
  hosts = ["a.b.lab.example.com"];
  const between = {
    zone,
    type: "TXT",
    name: "b.lab.example.com",
    content: "x",
  };
  expect((await refusalOf("create_dns_record", between)).message).toContain(
    "needs a.b.lab.example.com",
  );
  // Next to the wildcard is fine.
  const beside = { ...between, name: "c.lab.example.com", confirm };
  await call("create_dns_record", beside);
});

test("without knowing its own hosts, nothing is changed", async () => {
  hosts = undefined;
  for (const [name, input] of [
    ["delete_dns_record", { zone, record: idOf("www"), confirm }],
    [
      "update_dns_record",
      { zone, record: idOf("www"), ttl: 1, name: "w.example.com", confirm },
    ],
    [
      "create_dns_record",
      { zone, type: "TXT", name: "z.example.com", content: "x", confirm },
    ],
  ] as const) {
    expect(await refusalOf(name, input)).toMatchObject({
      code: "internal",
      message: expect.stringContaining(
        "only be changed through the hosted app",
      ),
    });
  }
  expect(fake.state.changes).toEqual([]);
});

test("a list that can't be read in full stops a change", async () => {
  accessToken = fake.createToken(["zone.read"]);
  const input = { zone, record: idOf("www"), confirm };
  expect(await refusalOf("delete_dns_record", input)).toMatchObject({
    code: "unauthorized",
    message: expect.stringContaining(
      "doesn't allow this sign-in to do that (its code 10000). Connect",
    ),
  });
  fake.state.isDown = true;
  expect(await refusalOf("delete_dns_record", input)).toMatchObject({
    code: "upstream",
  });
});

test("without Zero Trust, the Access tools say where to set it up", async () => {
  fake.reset();
  accessToken = fake.createToken(SCOPES);
  fake.state.hasZeroTrust = false;
  for (const list of ["applications", "policies", "service_tokens"]) {
    expect(await refusalOf(`list_access_${list}`, {})).toEqual({
      code: "unauthorized",
      message:
        "Cloudflare doesn't allow this sign-in to use Access (its code 10000). Most likely, Zero Trust isn't set up in the account yet. Open https://one.dash.cloudflare.com once and choose a plan: the free one is enough. Otherwise, your own role in the account may not allow it.",
      preview: "Cloudflare says: Authentication error",
    });
  }
  await call("list_tunnels");
});

test("Cloudflare's own words come next to the message, which is what gets logged", async () => {
  fake.state.refusal = new Refusal(400, 9005, "shop.example.net isn't valid.");
  const input = { zone, record: idOf("www"), proxied: "off", confirm };
  expect(await refusalOf("update_dns_record", input)).toEqual({
    code: "invalid_input",
    message: "Cloudflare refused this (its code 9005).",
    preview: "Cloudflare says: shop.example.net isn't valid.",
  });
});

// The sign-in.

test("the button asks for what the tools need, and for more that may be left out", async () => {
  const page = await signInPage();
  expect(page.origin + page.pathname).toBe(
    "https://dash.cloudflare.com/oauth2/auth",
  );
  const asked = page.searchParams.get("scope")?.split(" ") ?? [];
  expect(asked.slice(0, SCOPES.length)).toEqual(SCOPES);
  // As many as the server's client has, and a way to stay signed in.
  expect(new Set(asked).size).toBe(83 + 1);
  expect(asked).toHaveLength(83 + 1);
  expect(page.href).not.toContain(client.app.clientSecret);
});

/** Says yes at Cloudflare, and swaps the code for tokens. */
async function signIn(options?: Parameters<typeof fake.approve>[1]) {
  const back = fake.approve(await signInPage(), options);
  const code = back.searchParams.get("code") ?? "";
  return connection?.kind === "oauth"
    ? connection.exchange(client, {
        code,
        verifier: VERIFIER,
        issuer: undefined,
      })
    : undefined;
}

test("signing in, refreshing and ending it", async () => {
  fake.reset();
  const tokens = await signIn();
  if (!tokens?.refreshToken) throw new Error("No refresh token.");
  accessToken = tokens.accessToken;
  expect((await call("list_zones")).zones).toHaveLength(2);

  const next = await connection.refresh(client, tokens.refreshToken);
  expect(next.refreshToken).not.toBe(tokens.refreshToken);
  expect(await refusalOf("list_zones")).toMatchObject({ code: "unauthorized" });
  accessToken = next.accessToken;
  await connection.revoke?.(client, next);
  expect(fake.activeGrants()).toEqual([]);
  expect(await refusalOf("list_zones")).toMatchObject({
    code: "unauthorized",
    message: expect.stringContaining("Connect Cloudflare again"),
  });
  await expect(
    connection.refresh(client, next.refreshToken ?? ""),
  ).rejects.toMatchObject({ code: "unauthorized" });
});

test("only a sign-in that has ended asks to connect again", async () => {
  for (const [status, error, code] of [
    [400, "invalid_grant", "unauthorized"],
    [429, "slow_down", "rate_limited"],
    [400, "temporarily_unavailable", "upstream"],
    [400, "unauthorized_client", "upstream"],
    [503, "server_error", "upstream"],
  ] as const) {
    fake.state.signInRefusal = { status, error };
    const refreshed = connection.refresh(client, "token");
    await expect(refreshed).rejects.toMatchObject({ code });
  }
});

test("a sign-in with only what the tools need is enough for all of them", async () => {
  fake.reset();
  const asked = (await signInPage()).searchParams.get("scope")?.split(" ");
  const needed = [...SCOPES, "offline_access"];
  const tokens = await signIn({
    without: asked?.filter((scope) => !needed.includes(scope)),
  });
  accessToken = tokens?.accessToken ?? "";
  expect(fake.activeGrants()).toMatchObject([{ scopes: needed }]);
  for (const list of ["zones", "tunnels", "access_service_tokens"]) {
    await call(`list_${list}`);
  }
});

test("a sign-in without a permission that the tools need is ended, not kept", async () => {
  fake.reset();
  await expect(
    signIn({ without: ["dns.write", "access-app.read"] }),
  ).rejects.toThrow("needed: DNS Write, Access: Apps Read.");
  expect(fake.activeGrants()).toEqual([]);
  // One that can't be refreshed would stop working within hours.
  await expect(signIn({ without: ["offline_access"] })).rejects.toThrow(
    "sent no refresh token",
  );
  expect(fake.activeGrants()).toEqual([]);

  // Nobody would know when to refresh it.
  fake.state.expiresIn = undefined;
  await expect(signIn()).rejects.toThrow("didn't say how long the sign-in");
  expect(fake.activeGrants()).toEqual([]);
});

test("a sign-in that may be left active says so", async () => {
  fake.reset();
  fake.state.failedEnds = 1;
  await expect(signIn({ without: ["dns.write"] })).rejects.toThrow(
    /all of them\.$/,
  );
  expect(fake.activeGrants()).toEqual([]);

  fake.state.failedEnds = 2;
  await expect(signIn({ without: ["dns.write"] })).rejects.toThrow(
    /needed: DNS Write\..*didn't confirm that the sign-in ended\. It runs out by itself at 20.*profile\/access-management\/authorization\.$/,
  );
  expect(fake.activeGrants()).toHaveLength(1);

  fake.reset();
  fake.state.losesTokens = true;
  await expect(signIn()).rejects.toThrow(
    /returned 502\. The sign-in may be active all the same\. To end it, open https/,
  );
});

test("a timeout while reading the token response says how to retry", async () => {
  const controller = new AbortController();
  const timeout = spyOn(AbortSignal, "timeout").mockReturnValue(
    controller.signal,
  );
  const stalled = async () => {
    const body = new ReadableStream({
      start(stream) {
        controller.abort(new DOMException("Synthetic timeout", "TimeoutError"));
        stream.error(controller.signal.reason);
      },
    });
    return new Response(body);
  };
  const send = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(stalled, globalThis.fetch),
  );
  try {
    await expect(signIn()).rejects.toMatchObject({
      code: "upstream",
      message: expect.stringMatching(/timed out\..*Press Connect again/),
    });
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    send.mockRestore();
    timeout.mockRestore();
  }
});

test("a code from someone else's sign-in page isn't used", async () => {
  const answer = { code: "c", verifier: VERIFIER };
  await expect(
    connection.exchange(client, { ...answer, issuer: "https://example.net" }),
  ).rejects.toThrow("didn't come from Cloudflare");
  await expect(
    connection.exchange(client, {
      ...answer,
      issuer: "https://dash.cloudflare.com",
    }),
  ).rejects.toThrow("didn't accept the sign-in");
});

test("the server's client is checked without changing anything", async () => {
  const { clientId, clientSecret } = client.app;
  await app.check({ clientId, clientSecret });
  await expect(app.check({ clientId, clientSecret: "wrong" })).rejects.toThrow(
    "refused this server's client ID or client secret",
  );
  fake.app.grantTypes = ["authorization_code"];
  await expect(app.check({ clientId, clientSecret })).rejects.toThrow(
    "Add the grant type Refresh Token",
  );
});
