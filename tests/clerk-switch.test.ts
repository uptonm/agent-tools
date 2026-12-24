import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { createAgents } from "./agent";
import { createAgent } from "./agent-client";
import { startServe } from "./cli-binary";
import { createClients, visible } from "./clients";
import { APP_HOST, CLERK_OWNER, OWNER, startFakeClerk } from "./fake-clerk";
import { startFakeCloudflare } from "./fake-cloudflare";
import { startFakeHomeAssistant } from "./fake-home-assistant";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { FAKE_VERCEL_TEAM, FAKE_VERCEL_TOKEN } from "./fake-vercel";
import { type LocalStack, startLocalStack } from "./local-stack";
import { freePort } from "./postgres";

/**
 * The move from Clerk's development instance to its production instance, where
 * the owner gets another ID. The tests run in order, on data that was saved
 * before the move: there, a move that's only half made, and back again.
 */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let cloudflare: ReturnType<typeof startFakeCloudflare>;
let assistant: ReturnType<typeof startFakeHomeAssistant>;
let serve: Awaited<ReturnType<typeof startServe>>;
let laptop: Awaited<ReturnType<typeof clients.createSignedInMachine>>;
let muse: Awaited<ReturnType<Awaited<ReturnType<typeof createAgents>>>>;
let development: LocalStack["clerk"];
let production: LocalStack["clerk"];

const apps = { linear: LINEAR_APP };
const owner = () => clients.createBrowser(OWNER);
const see = async (path: string, browser = owner()) =>
  visible(await (await browser.open(path)).text());
const whereTo = async (browser: ReturnType<typeof owner>) =>
  (await browser.open("/machines")).headers.get("location");

const askToComment = (body: string) =>
  muse.ask("linear_comment_on_issue", { issue: "ENG-18", body });

beforeAll(async () => {
  stack = await startLocalStack(apps, { isDevelopment: true });
  development = stack.clerk;
  production = startFakeClerk(await mkdtemp(join(stack.folder, "clerk-")));
  database = new Pool({ connectionString: stack.databaseUrl });
  clients = await createClients(stack);
  assistant = startFakeHomeAssistant();
  const port = await freePort();
  cloudflare = startFakeCloudflare(port);

  // One of everything that's saved under the owner's ID or encrypted with it.
  laptop = await clients.createSignedInMachine();
  const box = await clients.createSignedInMachine();
  serve = await startServe(clients.cli, { home: box.home, port });
  const browser = owner();
  await clients.connectLinear(browser);
  await clients.saveSettings(browser, "vercel", {
    token: FAKE_VERCEL_TOKEN,
    team: FAKE_VERCEL_TEAM,
  });
  const { rows } = await database.query(
    "select id from machines order by created_at desc limit 1",
  );
  await browser.submit("/home-box", "Check and save", {
    machineId: rows[0].id,
    address: cloudflare.address,
    accessId: "first.access",
    accessSecret: "first-secret",
  });
  const { address, signIn } = assistant;
  await clients.saveSettings(browser, "assistant", { address });
  await clients.connect(browser, "Home Assistant", signIn.approve);
  muse = await (await createAgents(stack, database, apps))(["linear"]);
}, 120_000);

afterAll(async () => {
  await serve.stop();
  await database.end();
  const other = stack.clerk === development ? production : development;
  await Promise.all([
    stack.stop(),
    other.stop(),
    cloudflare.stop(),
    assistant.stop(),
  ]);
}, 20_000);

/** What was saved before still opens, on every way in, and it's all still one owner's. */
async function checkEverythingWorks() {
  for (const command of [
    ["linear", "list-teams"],
    ["vercel", "list-projects"],
    ["assistant", "get-config"],
  ]) {
    const { exitCode, stderr } = await laptop.run(...command);
    expect({ command, exitCode, stderr }).toMatchObject({ exitCode: 0 });
  }

  const page = await see("/connectors");
  expect(page).toContain("Disconnect Linear");
  expect(page).toContain("Disconnect Home Assistant");
  expect(await see("/machines")).toContain(">Revoke<");
  expect(await see("/home-box")).toContain("<h2>Online</h2>");
  expect(await see("/agents")).toContain("Muse");

  const waiting = await askToComment("Asked before the owner looks");
  expect(await see("/approvals")).toContain("Asked before the owner looks");
  await owner().submit("/approvals", [">Approve<", waiting]);
  expect(await muse.answer(waiting)).toMatchObject({ ok: true });

  const { rows: tables } = await database.query(
    "select table_name from information_schema.columns where column_name = 'user_id' and table_schema = 'public'",
  );
  expect(tables).toHaveLength(10);
  for (const { table_name } of tables) {
    const { rows } = await database.query(
      `select distinct user_id from ${table_name}`,
    );
    expect(rows.every(({ user_id }) => user_id === OWNER)).toBe(true);
  }
}

/** The machines don't notice, but no one can sign in. */
async function checkNobodyGetsIn() {
  for (const userId of [OWNER, "user_stranger"]) {
    const browser = clients.createBrowser(userId);
    expect(await whereTo(browser)).toBe("/not-allowed");
    const machine = await clients.createMachine();
    const { exitCode } = await machine.login({ approvedBy: userId });
    expect(exitCode).not.toBe(0);
  }
  expect((await laptop.run("linear", "list-teams")).exitCode).toBe(0);
}

let askedBefore: string;
let browserFromBefore: ReturnType<typeof owner>;

test("at the development instance, it all works", async () => {
  await checkEverythingWorks();
  askedBefore = await askToComment("Asked before the move");
  browserFromBefore = owner();
  expect(await whereTo(browserFromBefore)).toBeNull();
}, 60_000);

test("at the production instance, the owner has another ID and still has everything", async () => {
  await stack.switchClerk(production);
  await checkEverythingWorks();

  // A sign-in from before doesn't count, and leads to a new one instead of an error.
  expect(await whereTo(browserFromBefore)).toContain("/sign-in?");
  // What was already waiting can still be approved.
  await owner().submit("/approvals", [">Approve<", askedBefore]);
  expect(await muse.answer(askedBefore)).toMatchObject({ ok: true });

  const machine = await clients.createSignedInMachine();
  expect((await machine.run("linear", "list-teams")).exitCode).toBe(0);
  Object.assign(production.agents.settings, {
    registration: true,
    audience: true,
  });
  const agent = createAgent(stack, { name: "Came after the move" });
  await agent.signIn();
  expect((await agent.call("linear_list_teams")).isError).toBeFalsy();
  expect(await see("/agents")).toContain("Came after the move");

  const stranger = clients.createBrowser("user_stranger");
  expect(await whereTo(stranger)).toBe("/not-allowed");
}, 60_000);

test("without the owner's new ID, nobody gets in, and the log says why", async () => {
  await stack.changeSettings({ CLERK_OWNER_ID: undefined });
  await checkNobodyGetsIn();
  expect(stack.log()).toContain(
    `Refused ${CLERK_OWNER}. CLERK_OWNER_ID is missing, so nobody can get in.`,
  );
}, 60_000);

test("with the owner's old ID in its place, only that ID would get in, and nobody has it there", async () => {
  await stack.changeSettings({ CLERK_OWNER_ID: OWNER });
  expect(await whereTo(owner())).toBe("/not-allowed");
  expect(stack.log()).toContain(
    `Refused ${CLERK_OWNER}, who isn't the user in CLERK_OWNER_ID.`,
  );
}, 60_000);

test("when the app doesn't know its own address, no page opens", async () => {
  await stack.changeSettings({ VERCEL_PROJECT_PRODUCTION_URL: undefined });
  for (const browser of [owner(), clients.createBrowser()]) {
    expect((await browser.open("/machines")).status).toBe(500);
  }
  expect(stack.log()).toContain("VERCEL_PROJECT_PRODUCTION_URL is missing.");
}, 60_000);

test("back at the development instance, it all still works, and the new ID is nobody", async () => {
  // CLERK_OWNER_ID is still there, as when somebody only puts the old keys back.
  await stack.switchClerk(development);
  expect(stack.env).toMatchObject({
    CLERK_OWNER_ID: CLERK_OWNER,
    VERCEL_PROJECT_PRODUCTION_URL: APP_HOST,
  });
  await checkEverythingWorks();
  const other = clients.createBrowser(CLERK_OWNER);
  expect(await whereTo(other)).toBe("/not-allowed");
}, 60_000);
