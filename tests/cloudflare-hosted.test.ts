import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { cloudflare } from "@agent-tools/cloudflare";
import { Pool } from "pg";
import { createClients, factsOn, stateOn, visible } from "./clients";
import { CLOUDFLARE_CASES } from "./cloudflare-cases";
import { OWNER } from "./fake-clerk";
import { idOf, SAAS_SECRET, SCIM_PASSWORD } from "./fake-cloudflare-data";
import { CLOUDFLARE_CLIENT, Refusal } from "./fake-cloudflare-server";
import { PAGES_SECRET } from "./fake-cloudflare-sites-data";
import { type LocalStack, startLocalStack } from "./local-stack";
import type { ToolCase } from "./tool-case";

/** Cloudflare from an empty server to every tool: its client, the Connect button, the CLI and MCP. */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;

type Browser = ReturnType<typeof clients.createBrowser>;

beforeAll(async () => {
  stack = await startLocalStack({ cloudflare: CLOUDFLARE_CLIENT });
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  stack.cloudflare.reset();
  await database.query("delete from connections");
  await database.query(
    "delete from connector_fields where service = 'cloudflare'",
  );
  await database.query("delete from activity");
});

const seeAt = async (browser: Browser, path = "/connectors/cloudflare") =>
  visible(await (await browser.open(path)).text());

/** Opens one address of ours, and returns the page it leads to. */
async function follow(browser: Browser, url: URL) {
  const response = await browser.open(url.pathname + url.search);
  const next = new URL(response.headers.get("location") ?? "", stack.app);
  return seeAt(browser, next.pathname + next.search);
}

const pressConnect = (browser: Browser) =>
  clients.pressConnect(browser, "Cloudflare");

async function connect(browser: Browser) {
  const page = await pressConnect(browser);
  return follow(browser, stack.cloudflare.approve(page));
}

const savedConnection = async () =>
  (await database.query("select * from connections")).rows[0];

test("Connect, and Disconnect ends the sign-in at Cloudflare", async () => {
  const browser = clients.createBrowser(OWNER);
  const page = await pressConnect(browser);
  expect(page.origin).toBe("https://dash.cloudflare.com");
  const back = stack.cloudflare.approve(page);
  const connected = await follow(browser, back);
  expect(connected).toContain("Cloudflare is connected.");
  expect(stateOn(connected)).toBe("Working");
  expect(factsOn(connected)).toMatchObject({
    Account: "Example Home",
    Zones: "2 zones",
  });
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
  await browser.submit("/connectors/cloudflare", ">Disconnect Cloudflare");
  expect(await savedConnection()).toBeUndefined();
  expect(stack.cloudflare.activeGrants()).toEqual([]);
});

test("a sign-in that this browser didn't start, or that lacks a permission, isn't kept", async () => {
  const browser = clients.createBrowser(OWNER);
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

test("retry after an abandoned consent page and finish after a deployment", async () => {
  const browser = clients.createBrowser(OWNER);
  const path = "/connectors/cloudflare";
  await connect(browser);
  await browser.submit(path, 'name="provisionArtifacts"', {
    provisionArtifacts: "yes",
  });
  // Turn off provisioning before disconnecting, as after provisioning storage.
  await browser.submit(path, 'name="provisionArtifacts"', {
    provisionArtifacts: undefined,
  });
  await browser.submit(path, ">Disconnect Cloudflare");

  const abandoned = await pressConnect(browser);
  expect(await seeAt(browser)).toContain(
    "If the sign-in page stopped responding, press Connect again.",
  );
  expect(await savedConnection()).toBeUndefined();

  const retry = await pressConnect(browser);
  const scopes = retry.searchParams.get("scope")?.split(" ");
  expect(scopes).toContain("workers-r2.read");
  expect(scopes).not.toContain("account-api-tokens.write");
  expect(scopes).not.toContain("workers-r2-bucket-item.write");

  await stack.deploy({ cloudflare: CLOUDFLARE_CLIENT });
  const stale = await follow(browser, stack.cloudflare.approve(abandoned));
  expect(stale).toContain("This sign-in does not match the latest attempt.");
  expect(await savedConnection()).toBeUndefined();

  const callback = stack.cloudflare.approve(retry);
  expect(await follow(browser, callback)).toContain("Cloudflare is connected.");
  const saved = await savedConnection();
  expect(saved).toBeDefined();
  expect(await follow(browser, callback)).toContain("was not started here");
  expect(await savedConnection()).toEqual(saved);
  expect(stack.cloudflare.activeGrants()).toHaveLength(1);
}, 30_000);

test("a reconnect refusal shows the OAuth error and requested scope without copying callback text", async () => {
  const browser = clients.createBrowser(OWNER);
  const connectorPath = "/connectors/cloudflare";
  await connect(browser);
  const previous = await savedConnection();
  expect(previous).toBeDefined();
  await browser.submit(connectorPath, 'name="provisionArtifacts"', {
    provisionArtifacts: "yes",
  });
  const page = await clients.pressConnect(
    browser,
    "Cloudflare",
    ">Connect again<",
  );
  const scope = "workers-r2-bucket-item.write";
  expect(page.searchParams.get("scope")?.split(" ")).toContain(scope);

  const clientSecret = stack.cloudflare.app.clientSecret;
  const privateEmail = "fake-owner@example.test";
  const unknownScope = "private-account.internal";
  const description = `Invalid scope '${scope}'. Client secret ${clientSecret}, owner ${privateEmail}, other scope ${unknownScope}.`;
  const callback = new URL(page.searchParams.get("redirect_uri") ?? "");
  callback.search = new URLSearchParams({
    state: page.searchParams.get("state") ?? "",
    error: "invalid_scope",
    error_description: description,
  }).toString();
  const refused = await follow(browser, callback);
  expect(refused).toContain(
    "Cloudflare was not connected (invalid_scope). Check that the OAuth client allows the requested permissions.",
  );
  expect(refused).toContain(`Reported scopes: ${scope}.`);
  for (const privateText of [clientSecret, privateEmail, unknownScope])
    expect(refused).not.toContain(privateText);
  expect(await savedConnection()).toEqual(previous);

  const retry = await clients.pressConnect(
    browser,
    "Cloudflare",
    ">Connect again<",
  );
  expect(await follow(browser, stack.cloudflare.approve(retry))).toContain(
    "Cloudflare is connected.",
  );
  expect(await savedConnection()).not.toEqual(previous);
});

/** One call of every tool, as the CLI gets it. */
const CALLS: [command: string, input: ToolCase["input"]][] = [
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
  ...CLOUDFLARE_CASES.map(({ tool, input }): (typeof CALLS)[number] => [
    tool.replace("cloudflare_", "").replaceAll("_", "-"),
    input,
  ]),
];

test("every tool works in the compiled CLI and over MCP, through a refresh, and logs no answers", async () => {
  await connect(clients.createBrowser(OWNER));
  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  expect(CALLS).toHaveLength(cloudflare.tools.length);

  // Every call finds its token too old, so each one refreshes.
  stack.cloudflare.state.expiresIn = 1;
  const seen: string[] = [];
  for (const [command, input = {}] of CALLS) {
    // No call finds what the one before it did, so each can be about the same things.
    stack.cloudflare.restore();
    const name = `cloudflare_${command.replaceAll("-", "_")}`;
    const flags = Object.entries(input).map(
      ([key, value]) =>
        `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}=${value}`,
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
    const sent = stack.cloudflare.state.changes.length;
    // Cloudflare may quote the record. The caller sees that, and the log doesn't.
    const quote = "shop.example.net isn't valid.";
    stack.cloudflare.state.refusal = new Refusal(400, 9005, quote);
    expect((await run("--confirm")).stderr).toBe(
      `invalid_input: Cloudflare refused this (its code 9005).\nCloudflare says: ${quote}\n`,
    );
    const { stderr } = await run();
    expect(stderr).toStartWith("confirmation_required: Refusing to ");
    expect(stderr).toMatch(/\n(Now|Would) ?/);
    const mcp = await clients.callMcp(token, name, input);
    expect(`${mcp.text}\n`).toBe(stderr);
    expect(mcp.tools.find((each) => each.name === name)?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: true,
    });
    expect(stack.cloudflare.state.changes).toHaveLength(sent);
    const done = await run("--confirm");
    expect({ name, stderr: done.stderr }).toEqual({ name, stderr: "" });
    seen.push(done.stdout);
    expect(stack.cloudflare.state.changes).toHaveLength(sent + 1);
  }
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
    PAGES_SECRET,
    "cf-access",
    "cf-refresh",
  ]) {
    expect(log + seen.join("\n")).not.toContain(secret);
  }
}, 180_000);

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
