import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { cloudflare } from "@agent-tools/cloudflare";
import { Pool } from "pg";
import { createClients, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { idOf, SAAS_SECRET, SCIM_PASSWORD } from "./fake-cloudflare-data";
import { Refusal } from "./fake-cloudflare-server";
import { type LocalStack, startLocalStack } from "./local-stack";

/** Cloudflare from an empty server to every tool: its client, the Connect button, the CLI and MCP. */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;

type Browser = ReturnType<typeof clients.createBrowser>;

beforeAll(async () => {
  stack = await startLocalStack();
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  stack.cloudflare.reset();
  await database.query("delete from server_apps");
  await database.query("delete from connections");
  await database.query("delete from activity");
});

const seeAt = async (browser: Browser, path = "/connectors") =>
  visible(await (await browser.open(path)).text());

async function saveClient(browser: Browser, change: object = {}) {
  const { clientId, clientSecret } = stack.cloudflare.app;
  const { response } = await browser.submit(
    "/server-setup",
    'value="cloudflare"',
    { clientId, clientSecret, ...change },
  );
  return visible(await response.text());
}

/** Opens one address of ours, and returns the page it leads to. */
async function follow(browser: Browser, url: URL) {
  const response = await browser.open(url.pathname + url.search);
  const next = new URL(response.headers.get("location") ?? "", stack.app);
  return seeAt(browser, next.pathname + next.search);
}

const pressConnect = (browser: Browser) =>
  clients.pressConnect(browser, "Cloudflare");

async function connect(browser: Browser) {
  await saveClient(browser);
  const page = await pressConnect(browser);
  return follow(browser, stack.cloudflare.approve(page));
}

const savedConnection = async () =>
  (await database.query("select * from connections")).rows[0];

test("from Server setup to connected, and Disconnect ends the sign-in at Cloudflare", async () => {
  const browser = clients.createBrowser(OWNER);
  const setup = await seeAt(browser, "/server-setup");
  expect(setup).toContain(`${stack.app}/connectors/cloudflare/callback`);
  expect(setup).toContain("Zone Read; DNS Write; Cloudflare Tunnel Read;");

  expect(await saveClient(browser, { clientSecret: "wrong" })).toContain(
    "Not saved. Cloudflare refused this server's client ID or client secret.",
  );
  await saveClient(browser);
  const page = await pressConnect(browser);
  expect(page.origin).toBe("https://dash.cloudflare.com");
  const back = stack.cloudflare.approve(page);
  const connected = await follow(browser, back);
  expect(connected).toContain("Cloudflare is connected.");
  expect(connected).toContain("Example Home, 2 zones");
  // The way back works once.
  expect(await follow(browser, back)).toContain("was not started here");

  const { clientSecret } = stack.cloudflare.app;
  const { encrypted_values } = await savedConnection();
  const bytes = Buffer.from(encrypted_values, "base64").toString("latin1");
  for (const text of [connected, bytes]) {
    expect(text).not.toContain("cf-access");
    expect(text).not.toContain("cf-refresh");
    expect(text).not.toContain(clientSecret);
  }

  expect(stack.cloudflare.activeGrants()).toHaveLength(1);
  await browser.submit("/connectors", ">Disconnect Cloudflare");
  expect(await savedConnection()).toBeUndefined();
  expect(stack.cloudflare.activeGrants()).toEqual([]);
});

test("a sign-in that this browser didn't start, or that lacks a permission, isn't kept", async () => {
  const browser = clients.createBrowser(OWNER);
  await saveClient(browser);
  const other = clients.createBrowser(OWNER);
  const elsewhere = stack.cloudflare.approve(await pressConnect(browser));
  expect(await follow(other, elsewhere)).toContain("was not started here");

  const partial = stack.cloudflare.approve(await pressConnect(browser), {
    without: ["dns.write"],
  });
  expect(await follow(browser, partial)).toContain(
    "Cloudflare left out permissions that are needed: DNS Write.",
  );
  expect(await savedConnection()).toBeUndefined();
});

/** One call of every tool, as the CLI gets it. */
const CALLS: [command: string, input: Record<string, string | number>][] = [
  ["list-zones", {}],
  ["get-zone", { zone: "example.com" }],
  ["list-dns-records", { zone: "example.com", type: "CNAME" }],
  ["get-dns-record", { zone: "example.com", record: idOf("www") }],
  ["list-tunnels", { limit: 1 }],
  ["get-tunnel", { tunnel: "garage" }],
  ["list-access-applications", {}],
  ["list-access-policies", { application: "Wiki" }],
  ["list-access-service-tokens", {}],
  [
    "create-dns-record",
    {
      zone: "example.com",
      type: "TXT",
      name: "new.example.com",
      content: "public text",
      comment: "a private note",
    },
  ],
  [
    "update-dns-record",
    { zone: "example.com", record: idOf("www"), content: "hidden.example.net" },
  ],
  ["delete-dns-record", { zone: "example.com", record: idOf("www") }],
];

test("every tool works in the compiled CLI and over MCP, through a refresh, and logs no answers", async () => {
  await connect(clients.createBrowser(OWNER));
  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  expect(CALLS).toHaveLength(cloudflare.tools.length);

  // Every call finds its token too old, so each one refreshes.
  stack.cloudflare.state.expiresIn = 1;
  const seen: string[] = [];
  for (const [command, input] of CALLS) {
    const name = `cloudflare_${command.replaceAll("-", "_")}`;
    const flags = Object.entries(input).map(
      ([key, value]) => `--${key}=${value}`,
    );
    const run = (...more: string[]) =>
      machine.run("cloudflare", command, ...flags, ...more);
    const effect = cloudflare.tools.find((each) => each.name === name)?.effect;
    if (effect === "read") {
      const { stdout, stderr } = await run();
      expect({ name, stderr }).toEqual({ name, stderr: "" });
      const mcp = await clients.callMcp(token, name, input);
      expect(JSON.parse(mcp.text)).toEqual(JSON.parse(stdout));
      seen.push(stdout);
      continue;
    }
    const before = structuredClone(stack.cloudflare.state.records);
    // Cloudflare may quote the record. The caller sees that, and the log doesn't.
    const quote = "shop.example.net isn't valid.";
    stack.cloudflare.state.refusal = new Refusal(400, 9005, quote);
    expect((await run("--confirm")).stderr).toBe(
      `invalid_input: Cloudflare refused this (its code 9005).\nCloudflare says: ${quote}\n`,
    );
    const { stderr } = await run();
    expect(stderr).toStartWith("confirmation_required: Refusing to ");
    expect(stderr).toMatch(/\n(Now|Would create|Would delete): /);
    const mcp = await clients.callMcp(token, name, input);
    expect(`${mcp.text}\n`).toBe(stderr);
    expect(mcp.tools.find((each) => each.name === name)?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(stack.cloudflare.state.records).toEqual(before);
    const done = await run("--confirm");
    expect({ name, stderr: done.stderr }).toEqual({ name, stderr: "" });
    seen.push(done.stdout);
  }
  expect(stack.cloudflare.state.changes.map(({ method }) => method)).toEqual([
    "POST",
    "PATCH",
    "DELETE",
  ]);
  expect(stack.cloudflare.activeGrants()).toHaveLength(1);

  const { rows } = await database.query("select * from activity");
  expect(rows.length).toBeGreaterThan(CALLS.length * 2);
  const refusals = rows
    .filter(({ error_code }) => error_code)
    .filter(({ tool }) => tool === "cloudflare_delete_dns_record")
    .map(({ error_message }) => error_message);
  // The refusal shows the record to whoever asked, but the log keeps only what was refused.
  expect(new Set(refusals)).toEqual(
    new Set([
      `Refusing to delete DNS record ${idOf("www")} from example.com without confirmation. Nothing was changed. Send confirm: true, or --confirm in the CLI.`,
      "Cloudflare refused this (its code 9005).",
    ]),
  );
  const log = JSON.stringify(rows);
  for (const text of [
    "shop.example.net",
    "The shop",
    "a private note",
    "Would",
    "192.0.2.",
  ]) {
    expect(log).not.toContain(text);
  }
  for (const secret of [
    SCIM_PASSWORD,
    SAAS_SECRET,
    "cf-access",
    "cf-refresh",
  ]) {
    expect(log + seen.join("\n")).not.toContain(secret);
  }
}, 60_000);

test("the records that this server and the home box need stay as they are", async () => {
  await connect(clients.createBrowser(OWNER));
  const machine = await clients.createSignedInMachine();
  await database.query(
    `insert into home_boxes (user_id, machine_id, address, access_id, encrypted_access_secret, encrypted_token)
     select $1, id, 'https://box.lab.example.com', 'id', 'sealed', 'sealed' from machines limit 1`,
    [OWNER],
  );
  const remove = (record: string, zone = "example.com") =>
    machine.run(
      ...["cloudflare", "delete-dns-record", "--confirm"],
      ...["--zone", zone, "--record", idOf(record)],
    );
  for (const [record, host, zone] of [
    ["tools", "tools.example.com", "example.com"],
    ["app", "tools.example.com", "example.org"],
    ["wild", "box.lab.example.com", "example.com"],
  ] as const) {
    const { exitCode, stderr } = await remove(record, zone);
    expect(exitCode).not.toBe(0);
    expect(stderr).toBe(
      `invalid_input: Agent Tools itself needs ${host}, and this would change a record it depends on. If you mean to, do it in Cloudflare's dashboard.\n`,
    );
  }
  expect(stack.cloudflare.state.changes).toEqual([]);

  // Without a home box, that wildcard is like any other record.
  await database.query("delete from home_boxes");
  expect((await remove("wild")).stderr).toBe("");
}, 30_000);
