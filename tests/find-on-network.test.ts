import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomInt } from "node:crypto";
import { join } from "node:path";
import { catalog } from "@agent-tools/catalog";
import { seal } from "@agent-tools/internal";
import { Pool } from "pg";
import { buildEditedCli, startServe } from "./cli-binary";
import {
  ACCEPT_ADDRESS,
  BRING_KEY,
  CHECK_ADDRESS,
  createClients,
  type Fields,
  pageOf,
  visible,
} from "./clients";
import { BESZEL_EMAIL, BESZEL_PASSWORD, startFakeBeszel } from "./fake-beszel";
import { OWNER } from "./fake-clerk";
import { startFakeCloudflare } from "./fake-cloudflare";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { KUMA_PASSWORD, KUMA_USERNAME, startFakeKuma } from "./fake-kuma";
import { startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
import { type LocalStack, startLocalStack } from "./local-stack";
import { freePort } from "./postgres";

/**
 * Finding a service from its page, through the compiled `serve`.
 * That one is built to look at a single address of this machine, in place of
 * the network it's on: no test may look at a real one.
 */

/** A loopback address of its own, so the services' usual ports are free. */
const HOST = `127.${randomInt(80, 200)}.${randomInt(1, 255)}.${randomInt(2, 255)}`;
const at = (port: number) => ({ hostname: HOST, port });

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let cloudflare: ReturnType<typeof startFakeCloudflare>;
let serve: Awaited<ReturnType<typeof startServe>>;
let box: Awaited<ReturnType<typeof clients.createSignedInMachine>>;
let beszel: ReturnType<typeof startFakeBeszel>;
let kuma: Awaited<ReturnType<typeof startFakeKuma>>;
let assistant: ReturnType<typeof startFakeHomeAssistant>;

beforeAll(async () => {
  stack = await startLocalStack();
  database = new Pool({ connectionString: stack.databaseUrl });
  clients = await createClients(stack);
  const cli = await buildEditedCli(stack.folder, async (repo) => {
    const path = join(repo, "apps/cli/serve/own-network.ts");
    expect(await Bun.file(path).text()).toContain("function ownNeighbours()");
    await Bun.write(
      path,
      `export const ownNeighbours = async () => ["${HOST}"];\n`,
    );
  });
  beszel = startFakeBeszel(at(8090));
  kuma = await startFakeKuma(undefined, at(3001));
  assistant = startFakeHomeAssistant(undefined, at(8123));
  const port = await freePort();
  cloudflare = startFakeCloudflare(port);
  box = await clients.createSignedInMachine();
  serve = await startServe(cli, { home: box.home, port });
  const { rows } = await database.query("select id from machines");
  await clients
    .createBrowser(OWNER)
    .submit("/home-connection", "Check and save", {
      ...{ machineId: rows[0].id, address: cloudflare.address },
      ...{ accessId: "first.access", accessSecret: "first-secret" },
    });
}, 120_000);

afterAll(async () => {
  await serve.stop();
  await database.end();
  await Promise.all([
    ...[stack.stop(), cloudflare.stop(), assistant.stop()],
    ...[beszel.stop(), kuma.stop()],
  ]);
}, 20_000);

beforeEach(async () => {
  await database.query("delete from connector_fields");
  await database.query("delete from connections");
});

/** Fills in a form on a connector's page. Returns what the page then shows, and its address. */
const submit = (marker: string, fields: Fields, from: string) =>
  follow(clients.createBrowser(OWNER).submit(from, marker, fields));

async function follow(sent: Promise<{ response: Response }>) {
  const { response } = await sent;
  const path = response.headers.get("location") ?? "";
  const html = await (await clients.createBrowser(OWNER).open(path)).text();
  return { path, html, text: visible(html) };
}

const FIND = " on my network</span>";
const FIND_UNIFI = "Find UniFi for me";
const find = (label: string) => submit(FIND, {}, pageOf(label));
/** Sends what's entered: to connect it, or as its settings once it is. */
const save = (
  service: string,
  fields: Fields,
  from = `/connectors/${service}`,
) =>
  follow(
    clients.saveSettings(clients.createBrowser(OWNER), service, fields, from),
  );
const connect = (label: string, fields: Fields, from = pageOf(label)) =>
  submit(`>Connect ${label}<`, fields, from);

const listSystems = () => box.run("beszel", "list-systems");
const savedFields = async () =>
  (
    await database.query("select field from connector_fields order by field")
  ).rows.map(({ field }) => field);
const savedValues = async () =>
  (await database.query("select * from connector_fields order by field")).rows;

test("find Beszel, sign in once, and it works", async () => {
  const found = await find("Beszel");
  expect(found.path).toStartWith("/connectors/beszel?");
  expect(found.text).toContain("Found on your home network.");
  expect(found.html).toContain(`value="${beszel.address}"`);
  expect(found.text).not.toContain("self-signed, so nobody");
  expect(beszel.state.signIns).toBe(0);
  expect(await savedFields()).toEqual([]);

  const wrong = await connect(
    "Beszel",
    { email: BESZEL_EMAIL, password: "wrong-password" },
    found.path,
  );
  expect(wrong.text).toContain(
    "Not connected. Beszel rejected the email and password.",
  );
  // The address and email stay filled in. The password is nowhere.
  expect(wrong.html).toContain(`value="${beszel.address}"`);
  expect(wrong.html).toContain(`value="${BESZEL_EMAIL}"`);
  expect(`${wrong.path} ${wrong.html}`).not.toContain("wrong-password");
  expect(await savedFields()).toEqual([]);

  const right = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
  const done = await connect("Beszel", right, wrong.path);
  expect(done.text).toContain("Beszel is connected.");
  expect(await savedFields()).toEqual(["address", "email", "password"]);
  expect((await listSystems()).stderr).toBe("");

  const everything = [
    ...[found, wrong, done].map(({ path, html }) => path + html),
    serve.output(),
  ].join("\n");
  expect(everything).not.toContain(BESZEL_PASSWORD);
  expect(serve.output()).toContain("find beszel ok");
  expect(serve.output()).not.toContain(HOST);
});

test("what the service refuses is never saved, and what was saved stays", async () => {
  const right = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
  const wrong = { ...right, password: "wrong-password" };
  const REFUSED = "Not connected. Beszel rejected the email and password.";
  const typed = { address: beszel.address, ...wrong };
  expect((await connect("Beszel", typed)).text).toContain(REFUSED);
  expect(await savedFields()).toEqual([]);

  await connect("Beszel", { address: beszel.address, ...right });
  const before = await savedValues();
  expect(before).toHaveLength(3);
  const { path } = await find("Beszel");
  expect((await connect("Beszel", wrong, path)).text).toContain(REFUSED);
  expect(await savedValues()).toEqual(before);
  expect((await listSystems()).stderr).toBe("");
});

test("Uptime Kuma is found, and its other settings come along", async () => {
  const { path, text } = await find("Uptime Kuma");
  expect(text).toContain("Found on your home network.");
  const user = { username: KUMA_USERNAME, password: KUMA_PASSWORD };
  const done = await connect("Uptime Kuma", { ...user }, path);
  expect(done.text).toContain("Uptime Kuma is connected.");
  // Beszel isn't on that port.
  expect(await savedFields()).toEqual(["address", "password", "username"]);
});

test("Connect saves the Home Assistant address that was found, and goes there", async () => {
  const { path, text } = await find("Home Assistant");
  expect(text).toContain("Found on your home network.");
  const browser = clients.createBrowser(OWNER);
  const { response } = await browser.submit(path, ">Connect Home Assistant<");
  const signIn = new URL(response.headers.get("location") ?? "");
  expect(signIn.origin).toBe(new URL(assistant.address).origin);
  expect(await savedFields()).toEqual(["address"]);
  const back = assistant.signIn.approve(signIn);
  const done = await browser.open(back.pathname + back.search);
  const page = await browser.open(done.headers.get("location") ?? "");
  expect(visible(await page.text())).toContain("Home Assistant is connected.");
  expect((await box.run("assistant", "get-config")).stderr).toBe("");
});

test("nothing found, and nothing to search, say what to do", async () => {
  await kuma.stop();
  const { text } = await find("Uptime Kuma");
  expect(text).toContain(
    "Uptime Kuma wasn't found on the network of the machine at home. It may be on another one, or use another port. Type its address in instead.",
  );
  kuma = await startFakeKuma(undefined, at(3001));
  // Sonos needs no address.
  const owner = clients.createBrowser(OWNER);
  const sonos = await (await owner.open(pageOf("Sonos"))).text();
  expect(sonos).not.toContain(FIND);

  const page = pageOf("Beszel");
  const { body } = await owner.submit(page, FIND);
  cloudflare.state.tunnel = "down";
  const { text: offline } = await follow(
    owner
      .open(page, { method: "POST", body })
      .then((response) => ({ response })),
  );
  expect(offline).toContain("Home Connection offline");
  // Its page has nothing to fill in before that is fixed.
  const closed = await (await owner.open(page)).text();
  expect(closed).toContain(">Fix Home Connection<");
  expect(closed).not.toContain(FIND);
  cloudflare.state.tunnel = "up";
});

test("a new address never gets the password of the old one", async () => {
  const other = startFakeBeszel();
  const right = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
  await save("beszel", { address: beszel.address, ...right });
  const moved = { address: other.address, email: BESZEL_EMAIL };

  const refused = await save("beszel", moved);
  expect(refused.text).toContain(
    "Not saved. This is another address, and the password you saved for Beszel would go there. Enter it again, or turn on the switch below to have it forgotten.",
  );
  expect(refused.html).toContain(`value="${other.address}"`);
  expect((await listSystems()).stderr).toBe("");
  expect(other.state.signIns).toBe(0);

  const retyped = await save("beszel", { ...moved, ...right }, refused.path);
  expect(retyped.text).toContain("Saved.");
  expect((await listSystems()).stderr).toBe("");
  expect(other.state.signIns).toBeGreaterThan(0);

  const back = { address: beszel.address, email: BESZEL_EMAIL };
  const { path } = await save("beszel", back);
  await save("beszel", { ...back, forget: "yes" }, path);
  expect(await savedFields()).toEqual(["address", "email"]);
  // The same address keeps its password.
  await save("beszel", { ...back, password: BESZEL_PASSWORD });
  await save("beszel", back);
  expect(await savedFields()).toEqual(["address", "email", "password"]);
  await other.stop();
});

test("an old Home Assistant token is forgotten only when the user says so", async () => {
  const other = startFakeHomeAssistant();
  await clients.saveSettings(clients.createBrowser(OWNER), "assistant", {
    address: assistant.address,
  });
  // The page has no field for it any more.
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  await database.query(
    "insert into connector_fields (user_id, service, field, encrypted_value) values ($1, 'assistant', 'token', $2)",
    [OWNER, seal(key, `${OWNER}/assistant/token`, ASSISTANT_TOKEN)],
  );
  const getConfig = () => box.run("assistant", "get-config");
  expect((await getConfig()).stderr).toBe("");

  const refused = await save("assistant", { address: other.address });
  expect(refused.text).toContain(
    "Not saved. This is another address, and the old key you saved for Home Assistant would go there. Turn on the switch below to have it forgotten, then connect.",
  );
  expect((await getConfig()).stderr).toBe("");

  const moved = { address: other.address, forget: "yes" };
  await save("assistant", moved, refused.path);
  expect(await savedFields()).toEqual(["address"]);
  expect((await getConfig()).stderr).toStartWith("missing_key:");
  expect(other.seen).toEqual([]);
  await other.stop();
});

test("a switch can be turned off again", async () => {
  await save("beszel", {
    address: beszel.address,
    email: BESZEL_EMAIL,
    password: BESZEL_PASSWORD,
    acceptSelfSigned: "yes",
  });
  expect(await savedFields()).toContain("acceptSelfSigned");
  await save("beszel", { acceptSelfSigned: undefined });
  expect(await savedFields()).toEqual(["address", "email", "password"]);
});

test("UniFi in three steps: where it is, its key, and back with that", async () => {
  // With a certificate of its own, as a real one has.
  const unifi = startFakeUnifi({ hostname: HOST, tls: stack.clerk.tls });
  const page = pageOf("UniFi");
  const owner = clients.createBrowser(OWNER);
  const start = await (await owner.open(page)).text();
  expect(start).toContain(FIND_UNIFI);
  // Nothing about the key before it's known where that goes.
  expect(start).not.toContain('name="apiKey"');

  // Copied from the browser, with the page they were on.
  const typed = { address: `${unifi.address}/network/default/dashboard?a=b` };
  const seen = await submit(CHECK_ADDRESS, typed, page);
  expect(seen.text).toContain("UniFi answers at ");
  expect(seen.text).toContain(`>${unifi.address}</strong>`);
  expect(seen.text).toContain("Home Connection accepts it at this address.");
  expect(seen.html).not.toContain('name="apiKey"');

  const chosen = await submit(ACCEPT_ADDRESS, {}, seen.path);
  expect(chosen.text).toContain("Press Create New API Key");
  expect(chosen.text).toContain("Your browser will warn you first");
  const [link = ""] = chosen.html.match(/<a [^>]*integrations[^>]*>/) ?? [];
  expect(link).toContain(
    `href="${unifi.address}/network/default/integrations/"`,
  );
  expect(link).toContain('target="_blank"');
  // Which also means `noopener`.
  expect(link).toContain('rel="noreferrer"');

  const wrong = await submit(BRING_KEY, { apiKey: "wrong-key" }, chosen.path);
  expect(wrong.text).toContain("Not connected yet");
  expect(wrong.text).toContain("UniFi rejected the API key.");
  expect(wrong.text).toContain("Copy it again, or make a new one.");
  expect(wrong.text).toContain("Press Create New API Key");
  expect(await savedFields()).toEqual([]);

  const done = await submit(
    BRING_KEY,
    // Only what the steps ask for counts, and never another address.
    { apiKey: UNIFI_KEY, address: beszel.address, site: "elsewhere" },
    wrong.path,
  );
  expect(done.text).toContain("UniFi is connected");
  expect(done.text).toContain("121 connected devices");
  expect(done.text).toContain("Next: UniFi Protect");
  expect(await savedFields()).toEqual([
    "acceptSelfSigned",
    "address",
    "apiKey",
  ]);
  const site = await box.run("unifi", "get-site");
  expect([site.stderr, site.stdout]).toEqual(["", expect.any(String)]);

  const everything = [seen, chosen, wrong, done]
    .map(({ path, html }) => path + html)
    .join("\n");
  expect(everything).not.toContain(UNIFI_KEY);
  expect(everything).not.toContain("wrong-key");
  expect(serve.output()).toContain("look unifi ok");
  expect(serve.output()).not.toContain(HOST);
  await unifi.stop();
});

test("a key can't be entered for an address that nobody looked at", async () => {
  const page = pageOf("UniFi");
  const nothing = await submit(CHECK_ADDRESS, { address: `${HOST}:9` }, page);
  expect(nothing.text).toContain(
    `Nothing answers at https://${HOST}:9. Check that UniFi is on`,
  );
  const other = { address: beszel.address };
  const wrong = await submit(CHECK_ADDRESS, other, nothing.path);
  expect(wrong.text).toContain(
    `Something answers at ${beszel.address}, but it isn't UniFi.`,
  );
  const typo = await submit(CHECK_ADDRESS, { address: "my router" }, page);
  expect(typo.text).toContain(
    "That isn't an address. Type it like this: https://192.168.1.1",
  );
  for (const { html } of [nothing, wrong, typo]) {
    expect(html).not.toContain('name="apiKey"');
    expect(html).toContain('aria-invalid="true"');
  }

  // The form of the last step, with a draft that never got there.
  const unifi = startFakeUnifi();
  const here = await submit(CHECK_ADDRESS, { address: unifi.address }, page);
  const draft = new URL(nothing.path, stack.app).searchParams.get("draft");
  const early = await submit(
    BRING_KEY,
    { apiKey: UNIFI_KEY, draft: draft ?? "" },
    here.path,
  );
  expect(early.path).toBe(page);
  expect(await savedFields()).toEqual([]);
  await unifi.stop();
});

test("only the owner's button starts a search", async () => {
  const token = await box.token();
  const searches = () => serve.output().split(" find ").length;
  const before = searches();
  // No tool does, so neither the CLI nor MCP has a way.
  expect(catalog.filter(({ name }) => /find|discover/.test(name))).toEqual([]);
  const { tools } = await clients.callMcp(token, "beszel_find", {});
  expect(tools.filter(({ name }) => /find|discover/.test(name))).toEqual([]);
  expect((await box.run("beszel", "find")).exitCode).toBe(1);

  // An agent's token doesn't open the page, and neither does another user.
  const owner = clients.createBrowser(OWNER);
  const page = pageOf("Beszel");
  const { body } = await owner.submit(page, FIND);
  expect(searches()).toBe(before + 1);
  await fetch(`${stack.app}${page}`, {
    method: "POST",
    redirect: "manual",
    headers: { authorization: `Bearer ${token}`, origin: stack.app },
    body,
  });
  for (const someone of ["user_stranger", undefined]) {
    const browser = clients.createBrowser(someone);
    await browser.open(page, { method: "POST", body });
  }
  // Opening a page with what was found doesn't search again.
  await owner.open(page);
  expect(searches()).toBe(before + 1);
});
