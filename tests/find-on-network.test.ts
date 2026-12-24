import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomInt } from "node:crypto";
import { join } from "node:path";
import { catalog } from "@agent-tools/catalog";
import { seal } from "@agent-tools/internal";
import { Pool } from "pg";
import { buildEditedCli, startServe } from "./cli-binary";
import { createClients, type Fields, visible } from "./clients";
import { BESZEL_EMAIL, BESZEL_PASSWORD, startFakeBeszel } from "./fake-beszel";
import { OWNER } from "./fake-clerk";
import { startFakeCloudflare } from "./fake-cloudflare";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { KUMA_PASSWORD, KUMA_USERNAME, startFakeKuma } from "./fake-kuma";
import { type LocalStack, startLocalStack } from "./local-stack";
import { freePort } from "./postgres";

/**
 * Finding a service from the Connectors page, through the compiled `serve`.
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
  await clients.createBrowser(OWNER).submit("/home-box", "Check and save", {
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

/** Fills in a form on the Connectors page. Returns what the page then shows, and its address. */
async function submit(
  marker: string | string[],
  fields: Fields = {},
  from = "/connectors",
) {
  const browser = clients.createBrowser(OWNER);
  const { response } = await browser.submit(from, marker, fields);
  const path = response.headers.get("location") ?? "";
  const html = await (await browser.open(path)).text();
  return { path, html, text: visible(html) };
}

const find = (label: string) => submit(`>Find ${label} on my network<`);
const save = (service: string, fields: Fields, from?: string) =>
  submit([`value="${service}"`, ">Save<"], fields, from);
const signIn = (address: string, fields: Record<string, string>, from = "") =>
  submit([`value="${address}"`, ">Sign in and save<"], fields, from);

const listSystems = () => box.run("beszel", "list-systems");
const savedFields = async () =>
  (
    await database.query("select field from connector_fields order by field")
  ).rows.map(({ field }) => field);

test("find Beszel, sign in once, and it works", async () => {
  const found = await find("Beszel");
  expect(found.path).toContain("#beszel");
  expect(found.text).toContain(`Found at <strong>${beszel.address}</strong>.`);
  expect(found.text).not.toContain("self-signed, so nobody");
  expect(beszel.state.signIns).toBe(0);
  expect(await savedFields()).toEqual([]);

  const wrong = await signIn(
    beszel.address,
    { email: BESZEL_EMAIL, password: "wrong-password" },
    found.path,
  );
  expect(wrong.text).toContain(
    "Not saved. Beszel rejected the email and password.",
  );
  // The address and email stay filled in. The password is nowhere.
  expect(wrong.text).toContain(`Found at <strong>${beszel.address}</strong>.`);
  expect(wrong.html).toContain(`value="${BESZEL_EMAIL}"`);
  expect(`${wrong.path} ${wrong.html}`).not.toContain("wrong-password");
  expect(await savedFields()).toEqual([]);

  const right = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
  const done = await signIn(beszel.address, right, wrong.path);
  expect(done.text).toContain("Beszel works. Saved.");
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

test("what was saved keeps working until the new values are proven", async () => {
  const right = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
  await save("beszel", { address: beszel.address, ...right });
  const { path } = await find("Beszel");
  await signIn(beszel.address, { ...right, password: "wrong" }, path);
  expect((await listSystems()).stderr).toBe("");
});

test("Uptime Kuma is found, and its other settings come along", async () => {
  const { path, text } = await find("Uptime Kuma");
  expect(text).toContain(`Found at <strong>${kuma.address}</strong>.`);
  const user = { username: KUMA_USERNAME, password: KUMA_PASSWORD };
  const { text: refused } = await signIn(kuma.address, { ...user }, path);
  expect(refused).toContain("Uptime Kuma works. Saved.");
  // Beszel isn't on that port.
  expect(await savedFields()).toEqual(["address", "password", "username"]);
});

test("a chosen Home Assistant address is saved, and Connect does the rest", async () => {
  const { path, text } = await find("Home Assistant");
  expect(text).toContain(`Found at <strong>${assistant.address}</strong>.`);
  const used = await submit(`>Use ${assistant.address}<`, {}, path);
  expect(used.text).toContain("Saved.");
  const browser = clients.createBrowser(OWNER);
  const { approve } = assistant.signIn;
  expect(await clients.connect(browser, "Home Assistant", approve)).toContain(
    "Home Assistant is connected.",
  );
  expect((await box.run("assistant", "get-config")).stderr).toBe("");
});

test("nothing found, and nothing to search, say what to do", async () => {
  await kuma.stop();
  const { text } = await find("Uptime Kuma");
  expect(text).toContain(
    "Uptime Kuma wasn't found on the network of the machine at home. It may be on another one, or use another port. Type its address in instead.",
  );
  kuma = await startFakeKuma(undefined, at(3001));
  expect(text).not.toContain("Find Sonos on my network");

  cloudflare.state.tunnel = "down";
  expect((await find("Beszel")).text).toContain("Home Connection offline");
  cloudflare.state.tunnel = "up";
});

test("a new address never gets the password of the old one", async () => {
  const other = startFakeBeszel();
  const right = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
  await save("beszel", { address: beszel.address, ...right });
  const moved = { address: other.address, email: BESZEL_EMAIL };

  const refused = await save("beszel", moved);
  expect(refused.text).toContain(
    "Not saved. This is another address, and the password you saved for Beszel would go there. Enter it again, or tick the box below to have it forgotten.",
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
  await save("assistant", { address: assistant.address });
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
    "Not saved. This is another address, and the old key you saved for Home Assistant would go there. Tick the box below to have it forgotten, then connect.",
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
  const address = beszel.address;
  await save("beszel", { address, acceptSelfSigned: "yes" });
  expect(await savedFields()).toEqual(["acceptSelfSigned", "address"]);
  await save("beszel", { acceptSelfSigned: undefined });
  expect(await savedFields()).toEqual(["address"]);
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
  const { body } = await owner.submit(
    "/connectors",
    ">Find Beszel on my network<",
  );
  expect(searches()).toBe(before + 1);
  await fetch(`${stack.app}/connectors`, {
    method: "POST",
    redirect: "manual",
    headers: { authorization: `Bearer ${token}`, origin: stack.app },
    body,
  });
  for (const someone of ["user_stranger", undefined]) {
    const browser = clients.createBrowser(someone);
    await browser.open("/connectors", { method: "POST", body });
  }
  // Opening a page with what was found doesn't search again.
  await owner.open("/connectors");
  expect(searches()).toBe(before + 1);
});
