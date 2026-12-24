import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomInt } from "node:crypto";
import { join } from "node:path";
import { catalog } from "@agent-tools/catalog";
import { unseal } from "@agent-tools/internal";
import { Pool } from "pg";
import { buildEditedCli, startServe } from "./cli-binary";
import {
  ACCEPT_ADDRESS,
  BRING_KEY,
  CHECK_ADDRESS,
  createClients,
  type Fields,
  OPEN_ITS_PAGE,
  pageOf,
  SIGN_IN,
  visible,
} from "./clients";
import {
  BESZEL_CODE,
  BESZEL_EMAIL,
  BESZEL_PASSWORD,
  BESZEL_TOKEN,
  startFakeBeszel,
} from "./fake-beszel";
import { OWNER } from "./fake-clerk";
import { startFakeCloudflare } from "./fake-cloudflare";
import { startFakeConsole } from "./fake-console";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import {
  KUMA_CODE,
  KUMA_PASSWORD,
  KUMA_SLUG,
  KUMA_USERNAME,
  startFakeKuma,
} from "./fake-kuma";
import { PROTECT_KEY, PROTECT_LOGIN, startFakeProtect } from "./fake-protect";
import { startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
import { type LocalStack, startLocalStack } from "./local-stack";
import { freePort } from "./postgres";
import { saveField } from "./save-field";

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
let laptop: Awaited<ReturnType<typeof clients.createSignedInMachine>>;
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
      `export const ownNeighbours = async () => ["${HOST}"];
export const addressesIn = () => [];
`,
    );
    // Sonos asks the whole network where a speaker is, as soon as its page is open.
    const sonos = join(repo, "packages/sonos/client.ts");
    const code = await Bun.file(sonos).text();
    expect(code).toContain('"239.255.255.250"');
    await Bun.write(sonos, code.replace("239.255.255.250", "127.0.0.1"));
  });
  beszel = startFakeBeszel(at(8090));
  kuma = await startFakeKuma(undefined, at(3001));
  assistant = startFakeHomeAssistant(undefined, at(8123));
  const port = await freePort();
  cloudflare = startFakeCloudflare(port);
  const box = await clients.createSignedInMachine();
  serve = await startServe(cli, { home: box.home, port });
  const { rows } = await database.query("select id from machines");
  await clients
    .createBrowser(OWNER)
    .submit("/home-connection", "Check and save", {
      ...{ machineId: rows[0].id, address: cloudflare.address },
      ...{ accessId: "first.access", accessSecret: "first-secret" },
    });
  // The sign-in at home is only for Home Connection, so tools are called from another machine.
  laptop = await clients.createSignedInMachine();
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

const FIND_UNIFI = ">Find UniFi for me<";
const findButton = (label: string) => `>Find ${label} for me<`;
const find = (label: string) => submit(findButton(label), {}, pageOf(label));
/** Finds it, and says that it's theirs. */
async function choose(label: string) {
  const { path } = await find(label);
  return submit(ACCEPT_ADDRESS, {}, path);
}
/** Sends what's entered: to connect it, or as its settings once it is. */
const save = (
  service: string,
  fields: Fields,
  from = `/connectors/${service}`,
) =>
  follow(
    clients.saveSettings(clients.createBrowser(OWNER), service, fields, from),
  );
const signIn = (fields: Fields, from: string) => submit(SIGN_IN, fields, from);
const AT_BESZEL = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
const connectBeszel = async () =>
  signIn(AT_BESZEL, (await choose("Beszel")).path);

const listSystems = () => laptop.run("beszel", "list-systems");
const savedFields = async () =>
  (
    await database.query("select field from connector_fields order by field")
  ).rows.map(({ field }) => field);

/** Saves a value as it was before the page had no field for it any more. */
const saveOldField = (...field: [string, string, string]) =>
  saveField(database, stack, field);
const key = () => Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");

/** What's kept of a sign-in, as text. */
async function savedSignIn(service: string) {
  const { rows } = await database.query(
    "select encrypted_values from connections where service = $1",
    [service],
  );
  const [row] = rows;
  return (
    row && unseal(key(), `${OWNER}/connection/${service}`, row.encrypted_values)
  );
}

test("find Beszel, sign in once, and only its token is kept", async () => {
  const found = await find("Beszel");
  expect(found.path).toStartWith("/connectors/beszel?");
  expect(found.text).toContain("Beszel answers at ");
  expect(found.text).toContain(`>${beszel.address}</strong>`);
  expect(found.text).not.toContain("It made its own certificate");
  expect(found.html).not.toContain('name="password"');
  expect(await savedFields()).toEqual([]);

  const signIns = beszel.state.signIns;
  const chosen = await submit(ACCEPT_ADDRESS, {}, found.path);
  expect(chosen.text).toContain(
    "Your password goes to Beszel once and isn’t saved. Agent Tools keeps only the token that Beszel gives for it, encrypted. It lasts until you change your password, or until Home Connection was off for some days. Then this page asks you to sign in again.",
  );
  expect(beszel.state.signIns).toBe(signIns);

  const wrong = await signIn(
    { email: BESZEL_EMAIL, password: "wrong-password" },
    chosen.path,
  );
  expect(wrong.text).toContain("Not connected yet");
  expect(wrong.text).toContain("Beszel rejected the email and password.");
  // The address and email stay. The password is nowhere.
  expect(wrong.text).toContain(beszel.address);
  expect(wrong.html).toContain(`value="${BESZEL_EMAIL}"`);
  expect(await savedFields()).toEqual([]);

  // Another address in the form counts for nothing.
  const typed = { ...AT_BESZEL, address: kuma.address };
  const done = await signIn(typed, wrong.path);
  expect(done.text).toContain("Beszel is connected");
  expect(done.text).toContain("5 systems");
  expect(done.text).toContain("Next: Uptime Kuma");
  expect(await savedFields()).toEqual(["address"]);
  const kept = await savedSignIn("beszel");
  expect(kept).toContain(BESZEL_TOKEN);
  expect(kept).not.toContain(BESZEL_PASSWORD);
  expect((await listSystems()).stderr).toBe("");
  expect(beszel.state.signIns).toBe(signIns + 2);

  const everything = [
    ...[found, chosen, wrong, done].map(({ path, html }) => path + html),
    serve.output(),
    stack.log(),
  ].join("\n");
  for (const secret of [BESZEL_PASSWORD, BESZEL_TOKEN, "wrong-password"]) {
    expect(everything).not.toContain(secret);
  }
  expect(serve.output()).toContain("find beszel ok");
  expect(serve.output()).toContain("log-in beszel ok");
  expect(serve.output()).not.toContain(HOST);
});

test("with two-factor sign-in, a second step asks for the code", async () => {
  beszel.state.twoFactor = true;
  const { path, text } = await connectBeszel();
  expect(text).toContain("Enter the code");
  expect(text).toContain("Beszel just sent it to your email.");
  expect(text).not.toContain("Your password goes to Beszel");
  const wrong = await submit(">Go on<", { code: "000000" }, path);
  expect(wrong.text).toContain("That code is wrong, or it's too old.");
  expect(wrong.html).not.toContain("000000");
  expect(await savedFields()).toEqual([]);
  // As phones paste it.
  const code = { code: ` ${BESZEL_CODE} ` };
  const done = await submit(">Go on<", code, wrong.path);
  expect(done.text).toContain("Beszel is connected");
  beszel.state.twoFactor = false;

  kuma.state.twoFactor = true;
  const user = { username: KUMA_USERNAME, password: KUMA_PASSWORD };
  const chosen = await choose("Uptime Kuma");
  expect(chosen.text).toContain("Two-factor code");
  const without = await signIn(user, chosen.path);
  expect(without.text).toContain(
    "This Uptime Kuma user has two-factor sign-in",
  );
  const both = await signIn({ ...user, code: KUMA_CODE }, without.path);
  expect(both.text).toContain("Uptime Kuma is connected");
  kuma.state.twoFactor = false;
});

test("a sign-in that ended is asked for again on its page, at the same address", async () => {
  await connectBeszel();
  beszel.forgetTokens();
  expect((await listSystems()).stderr).toStartWith(
    "unauthorized: The sign-in at Beszel has ended.",
  );
  const page = await (
    await clients.createBrowser(OWNER).open(pageOf("Beszel"))
  ).text();
  expect(visible(page)).toContain("Beszel signed you out");
  const wrong = await signIn(
    { ...AT_BESZEL, password: "wrong" },
    pageOf("Beszel"),
  );
  expect(wrong.text).toContain("Beszel rejected the email and password.");
  const done = await signIn(AT_BESZEL, wrong.path);
  expect(done.text).toContain("Beszel is connected");
  expect(done.text).not.toContain("Beszel signed you out");
  expect((await listSystems()).stderr).toBe("");
});

test("the daily job renews a sign-in before it ends, and only then", async () => {
  beszel.state.tokenSeconds = 600;
  await connectBeszel();
  beszel.state.tokenSeconds = 7 * 24 * 3600;
  const cleanUp = () => fetch(`${stack.app}/api/clean-up`);
  const before = await savedSignIn("beszel");

  // Anyone may start it, so it leaves one alone that somebody else is renewing.
  const other = await database.connect();
  try {
    await other.query("begin");
    await other.query("select 1 from connections for update");
    const start = performance.now();
    expect((await cleanUp()).status).toBe(204);
    expect(performance.now() - start).toBeLessThan(5_000);
  } finally {
    await other.query("rollback");
    other.release();
  }
  expect(await savedSignIn("beszel")).toBe(before);

  expect((await cleanUp()).status).toBe(204);
  const renewed = await savedSignIn("beszel");
  expect(renewed).not.toBe(before);
  expect((await cleanUp()).status).toBe(204);
  expect(await savedSignIn("beszel")).toBe(renewed);
  expect((await listSystems()).stderr).toBe("");
});

test("a password from before goes on working, until a sign-in replaces it", async () => {
  await saveOldField("beszel", "address", beszel.address);
  await saveOldField("beszel", "email", BESZEL_EMAIL);
  await saveOldField("beszel", "password", BESZEL_PASSWORD);
  expect((await listSystems()).stderr).toBe("");
  const page = pageOf("Beszel");
  const old = await (await clients.createBrowser(OWNER).open(page)).text();
  expect(visible(old)).toContain(
    "Agent Tools still has the password you saved for Beszel.",
  );
  // It never goes to another address.
  const moved = await save("beszel", { address: kuma.address });
  expect(moved.text).toContain(
    "Not saved. This is another address, and the password you saved for Beszel would go there.",
  );
  await signIn(AT_BESZEL, page);
  expect(await savedFields()).toEqual(["address"]);
  expect((await listSystems()).stderr).toBe("");
});

test("Disconnect forgets the sign-in and everything entered", async () => {
  await connectBeszel();
  const gone = await submit(">Disconnect Beszel<", {}, pageOf("Beszel"));
  expect(gone.text).toContain("Beszel is disconnected.");
  expect(gone.html).toContain(findButton("Beszel"));
  expect(await savedFields()).toEqual([]);
  expect(await savedSignIn("beszel")).toBeUndefined();
});

test("Uptime Kuma without an account shows its public page, and more after a sign-in", async () => {
  const { path } = await choose("Uptime Kuma");
  const ONLY = ">Use only that<";
  const wrong = await submit(ONLY, { statusPage: "nope" }, path);
  expect(wrong.text).toContain('no status page called "nope"');
  expect(await savedFields()).toEqual([]);
  const less = await submit(ONLY, { statusPage: KUMA_SLUG }, wrong.path);
  expect(less.text).toContain("Uptime Kuma is connected");
  expect(less.text).toContain("Agents only see its status page now.");
  expect(await savedFields()).toEqual(["address", "statusPage"]);
  const summary = async () =>
    JSON.parse((await laptop.run("uptime-kuma", "get-summary")).stdout);
  expect(await summary()).toMatchObject({ monitors: { total: 3 } });

  const user = { username: KUMA_USERNAME, password: KUMA_PASSWORD };
  const more = await signIn(user, pageOf("Uptime Kuma"));
  expect(more.text).toContain("Uptime Kuma is connected");
  expect(more.text).not.toContain("Agents only see");
  expect(await savedFields()).toEqual(["address", "statusPage"]);
  expect(await summary()).toMatchObject({ monitors: { total: 4 } });
});

test("Home Assistant's own page comes after its address, and leads back", async () => {
  const chosen = await choose("Home Assistant");
  expect(chosen.text).toContain("Your password never comes here.");
  expect(await savedFields()).toEqual([]);
  const browser = clients.createBrowser(OWNER);
  const { response } = await browser.submit(chosen.path, OPEN_ITS_PAGE);
  const page = new URL(response.headers.get("location") ?? "");
  expect(page.origin).toBe(new URL(assistant.address).origin);
  expect(await savedFields()).toEqual(["address"]);

  // Whoever says no there is back at the same step.
  const state = page.searchParams.get("state") ?? "";
  const no = new URLSearchParams({ state, error: "access_denied" });
  const back = `${pageOf("Home Assistant")}/callback`;
  const refused = await follow(
    browser.open(`${back}?${no}`).then((response) => ({ response })),
  );
  expect(refused.text).toContain("Home Assistant was not connected");
  expect(refused.html).toContain(OPEN_ITS_PAGE);

  const again = await browser.submit(refused.path, OPEN_ITS_PAGE);
  const yes = assistant.signIn.approve(
    new URL(again.response.headers.get("location") ?? ""),
  );
  const done = await browser.open(yes.pathname + yes.search);
  const last = await browser.open(done.headers.get("location") ?? "");
  const text = visible(await last.text());
  expect(text).toContain("Home Assistant is connected");
  expect(text).toContain("Next: UniFi");
  expect((await laptop.run("assistant", "get-config")).stderr).toBe("");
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
  expect(sonos).not.toContain(findButton("Sonos"));

  const page = pageOf("Beszel");
  const { body } = await owner.submit(page, findButton("Beszel"));
  cloudflare.state.tunnel = "down";
  const { text: offline } = await follow(
    owner
      .open(page, { method: "POST", body })
      .then((response) => ({ response })),
  );
  expect(offline).toContain("Home Connection offline");
  // Its page leads to what has to be fixed first.
  const closed = await (await owner.open(page)).text();
  expect(closed).toContain(">Fix Home Connection<");
  cloudflare.state.tunnel = "up";
});

test("a new address never gets the key of the old one", async () => {
  const [first, other] = [startFakeUnifi(), startFakeUnifi()];
  const keyed = { apiKey: UNIFI_KEY };
  const getSite = async () => (await laptop.run("unifi", "get-site")).stderr;
  await save("unifi", { address: first.address, ...keyed });

  const refused = await save("unifi", { address: other.address });
  expect(refused.text).toContain(
    "Not saved. This is another address, and the API key you saved for UniFi would go there. Enter it again, or turn on the switch below to have it forgotten.",
  );
  expect(refused.html).toContain(`value="${other.address}"`);
  expect(await getSite()).toBe("");

  const moved = { address: other.address, ...keyed };
  expect((await save("unifi", moved, refused.path)).text).toContain("Saved.");
  await first.stop();
  expect(await getSite()).toBe("");

  const back = { address: first.address };
  const { path } = await save("unifi", back);
  await save("unifi", { ...back, forget: "yes" }, path);
  expect(await savedFields()).toEqual(["address"]);
  await other.stop();
});

test("another address is saved without the sign-in, which is asked for again", async () => {
  const other = startFakeBeszel();
  await connectBeszel();
  const moved = await save("beszel", { address: other.address });
  expect(moved.text).toContain("Beszel signed you out");
  expect((await listSystems()).stderr).toStartWith(
    "unauthorized: The Beszel address changed since you connected.",
  );
  expect(other.state).toMatchObject({ signIns: 0, renewals: 0 });
  await signIn(AT_BESZEL, moved.path);
  expect(other.state.signIns).toBe(1);
  expect((await listSystems()).stderr).toBe("");

  // Found on the network again.
  const LOOK = " on my network</span>";
  const { path, text } = await submit(LOOK, {}, pageOf("Beszel"));
  expect(text).toContain("Found on your home network.");
  const used = await submit(">Use this address<", {}, path);
  expect(used.text).toContain("Beszel signed you out");
  await signIn(AT_BESZEL, used.path);
  await other.stop();
  expect((await listSystems()).stderr).toBe("");
});

test("an old Home Assistant token is forgotten only when the user says so", async () => {
  const other = startFakeHomeAssistant();
  await clients.saveSettings(clients.createBrowser(OWNER), "assistant", {
    address: assistant.address,
  });
  // The page has no field for it any more.
  await saveOldField("assistant", "token", ASSISTANT_TOKEN);
  const getConfig = () => laptop.run("assistant", "get-config");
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
  await connectBeszel();
  await save("beszel", { acceptSelfSigned: "yes" });
  expect(await savedFields()).toEqual(["acceptSelfSigned", "address"]);
  await save("beszel", { acceptSelfSigned: undefined });
  expect(await savedFields()).toEqual(["address"]);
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
  const site = await laptop.run("unifi", "get-site");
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

test("Protect in three steps, with a key of its own", async () => {
  const protect = startFakeProtect();
  const page = pageOf("UniFi Protect");
  const typed = { address: protect.address };
  const chosen = await submit(CHECK_ADDRESS, typed, page);
  expect(chosen.html).toContain(
    `href="${protect.address}/protect/integrations/"`,
  );
  const wrong = await submit(BRING_KEY, { apiKey: "wrong-key" }, chosen.path);
  expect(wrong.text).toContain("Not connected yet");
  expect(wrong.text).toContain("Copy it again, or make a new one.");
  expect(await savedFields()).toEqual([]);
  const done = await submit(BRING_KEY, { apiKey: PROTECT_KEY }, wrong.path);
  expect(done.text).toContain("UniFi Protect is connected");
  expect(done.text).toContain("2 cameras");
  expect(await savedFields()).toEqual(["address", "apiKey"]);
  await protect.stop();
});

const USE_UNIFI = ">Use UniFi’s key<";
const keysOf = async (service: string) => {
  const { rows } = await database.query(
    "select field from connector_fields where service = $1 order by field",
    [service],
  );
  return rows.map(({ field }) => field);
};
const open = async (label: string) =>
  (await clients.createBrowser(OWNER).open(pageOf(label))).text();

test("one key for UniFi and Protect takes a press, and is tried first", async () => {
  const console = startFakeConsole();
  const { address, state } = console;
  expect(await open("UniFi Protect")).not.toContain(USE_UNIFI);
  await save("unifi", { address, apiKey: UNIFI_KEY });
  const offered = await open("UniFi Protect");
  expect(visible(offered)).toContain("UniFi is connected at ");
  expect(offered).toContain(USE_UNIFI);
  expect(offered).not.toContain(UNIFI_KEY);
  // Nothing went there before the press.
  expect(state.keysForProtect).toEqual([]);

  state.keysOpenBoth = false;
  const no = await submit(USE_UNIFI, {}, pageOf("UniFi Protect"));
  expect(no.text).toContain(
    "UniFi’s key doesn’t work for UniFi Protect. Make one for UniFi Protect instead.",
  );
  expect(no.html).toContain(`href="${address}/protect/integrations/"`);
  expect(await keysOf("protect")).toEqual([]);

  state.keysOpenBoth = true;
  const yes = await submit(USE_UNIFI, {}, pageOf("UniFi Protect"));
  expect(yes.text).toContain("UniFi Protect is connected");
  expect(await keysOf("protect")).toEqual(["address", "apiKey"]);
  expect(`${no.path}${no.html}${yes.path}${yes.html}`).not.toContain(UNIFI_KEY);

  // And the other way around.
  await submit(">Disconnect UniFi<", {}, pageOf("UniFi"));
  expect(await keysOf("unifi")).toEqual([]);
  const USE_PROTECT = ">Use UniFi Protect’s key<";
  const back = await submit(USE_PROTECT, {}, pageOf("UniFi"));
  expect(back.text).toContain("UniFi is connected");
  expect(await keysOf("unifi")).toEqual(["address", "apiKey"]);
  await console.stop();
});

test("a key is only offered for the same address, and adds to what was saved", async () => {
  const console = startFakeConsole();
  const { address } = console;
  const unifi = startFakeUnifi();
  // From before Protect took a key.
  await saveOldField("protect", "address", `${address}/`);
  await saveOldField("protect", "username", PROTECT_LOGIN.username);
  await saveOldField("protect", "password", PROTECT_LOGIN.password);
  await save("unifi", { address: unifi.address, apiKey: UNIFI_KEY });
  expect(await open("UniFi Protect")).not.toContain(USE_UNIFI);

  await save("unifi", { address, apiKey: UNIFI_KEY });
  const page = await open("UniFi Protect");
  expect(visible(page)).toContain("UniFi is connected at the same address.");
  const done = await submit(USE_UNIFI, {}, pageOf("UniFi Protect"));
  expect(done.text).toContain("UniFi Protect is connected");
  expect(done.html).not.toContain(USE_UNIFI);
  expect(await keysOf("protect")).toEqual([
    ...["address", "apiKey", "password", "username"],
  ]);

  // A console without Protect gets no key for it.
  await submit(">Disconnect UniFi Protect<", {}, pageOf("UniFi Protect"));
  await save("unifi", { address: unifi.address, apiKey: UNIFI_KEY });
  const none = await submit(USE_UNIFI, {}, pageOf("UniFi Protect"));
  expect(none.text).toContain("isn't UniFi Protect");
  expect(await keysOf("protect")).toEqual([]);
  await Promise.all([console.stop(), unifi.stop()]);
});

test("only the owner's button starts a search", async () => {
  const token = await laptop.token();
  const searches = () => serve.output().split(" find ").length;
  const before = searches();
  // No tool does, so neither the CLI nor MCP has a way.
  expect(catalog.filter(({ name }) => /find|discover/.test(name))).toEqual([]);
  const { tools } = await clients.callMcp(token, "beszel_find", {});
  expect(tools.filter(({ name }) => /find|discover/.test(name))).toEqual([]);
  expect((await laptop.run("beszel", "find")).exitCode).toBe(1);

  // An agent's token doesn't open the page, and neither does another user.
  const owner = clients.createBrowser(OWNER);
  const page = pageOf("Beszel");
  const { body } = await owner.submit(page, findButton("Beszel"));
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
