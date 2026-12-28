import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { createAgents } from "./agent";
import { createAgent } from "./agent-client";
import { startServe } from "./cli-binary";
import { createClients, machinePage, stateOn, visible } from "./clients";
import { APP_HOST, CLERK_OWNER, OWNER, startFakeClerk } from "./fake-clerk";
import { startFakeCloudflare } from "./fake-cloudflare";
import { startFakeHomeAssistant } from "./fake-home-assistant";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { T3_CODE_ADDRESS } from "./fake-t3-code";
import { ENVIRONMENT } from "./fake-t3-code-data";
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
/** An agent on a machine, with a sign-in of its own. */
let codex: Awaited<ReturnType<typeof clients.createSignedInAgent>>;
let registered: ReturnType<typeof createAgent>;
let described: ReturnType<typeof createAgent>;
let muse: Awaited<ReturnType<Awaited<ReturnType<typeof createAgents>>>>;
let development: LocalStack["clerk"];
let production: LocalStack["clerk"];

const apps = { linear: LINEAR_APP };
const owner = () => clients.createBrowser(OWNER);
const see = async (path: string, browser = owner()) =>
  visible(await (await browser.open(path)).text());
const whereTo = async (browser: ReturnType<typeof owner>) =>
  (await browser.open("/machines")).headers.get("location");
const workerPage = `${machinePage("workshop")}&${new URLSearchParams({ environment: ENVIRONMENT })}`;

const REGISTERED = { name: "Registers itself" };
/** Its ID is the address of a document, so it's the same at every instance. */
const DESCRIBED = {
  callback: "https://claude.ai/api/mcp/auth_callback",
  document: "https://claude.example/agent.json",
};
const CHANGE = { title: "From an agent", team: "ENG", confirm: true };

const agentRow = async (clientId: string) =>
  (
    await database.query("select * from agents where client_id = $1", [
      clientId,
    ])
  ).rows[0];
const disconnectedAt = async (clientId: string) =>
  (await agentRow(clientId)).disconnected_at;

/** Presses a button on an agent's page. */
async function press(button: string, clientId: string) {
  const { id } = await agentRow(clientId);
  await owner().submit(`/agents/${id}`, `>${button}<`);
}

async function expectNoChange(agent: ReturnType<typeof createAgent>) {
  const { text } = await agent.call("linear_create_issue", CHANGE);
  expect(text).toStartWith("not_allowed:");
}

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
  await clients.saveSettings(browser, "t3-code", { address: T3_CODE_ADDRESS });
  await clients.connect(browser, "T3 Code", stack.t3Code.approve);
  await browser.submit(workerPage, ">Cordon<");
  await database.query(
    "insert into queue_machines (user_id, environment, name, is_primary, capacity) values ($1, $2, 'workshop', true, 0), ($1, 'studio-laptop', 'Studio laptop', false, 3)",
    [OWNER, ENVIRONMENT],
  );
  await database.query(
    "insert into notification_sounds (user_id, reason, muted) values ($1, 'test', true)",
    [OWNER],
  );
  await database.query(
    "insert into worker_task_origins (user_id, issue_id, run_id) values ($1, $2, $3)",
    [OWNER, "example-issue", "636de54c-9df2-4d04-bb7f-9321628cbeda"],
  );
  await database.query(
    "insert into queue_admissions (user_id, issue_id, version, repo, approved_at, queued_at) values ($1, 'example-issue', 'v1', 'github.com/octo/widgets', now(), now())",
    [OWNER],
  );
  await database.query(
    "insert into queue_pressure (user_id, bucket, at, machine, model) values ($1, now(), now(), 1, 0)",
    [OWNER],
  );
  await clients.connectLinear(browser);
  await clients.saveSettings(browser, "vercel", {
    token: FAKE_VERCEL_TOKEN,
    team: FAKE_VERCEL_TEAM,
  });
  const { rows } = await database.query(
    "select id from machines order by created_at desc limit 1",
  );
  await browser.submit("/home-connection", "Check and save", {
    machineId: rows[0].id,
    address: cloudflare.address,
    accessId: "first.access",
    accessSecret: "first-secret",
  });
  const { address, signIn } = assistant;
  await clients.saveSettings(browser, "assistant", { address });
  await clients.connect(browser, "Home Assistant", signIn.approve);
  muse = await (await createAgents(stack, database, apps))(["linear"]);
  // An agent that asked from a machine, and that the owner allowed. It only reads.
  codex = await clients.createSignedInAgent("codex", {
    "reads:linear": "allow",
    "writes:linear": "off",
  });

  // Two agents that signed in at Clerk, and that the owner allowed. By
  // default they'd change things in Linear without asking. These only read.
  for (const { agents } of [development, production]) {
    const all = { registration: true, documents: true, audience: true };
    Object.assign(agents.settings, all);
    agents.addClient({
      id: DESCRIBED.document,
      redirectUris: [DESCRIBED.callback],
      isDocument: true,
    });
  }
  registered = createAgent(stack, REGISTERED);
  described = createAgent(stack, DESCRIBED);
  for (const agent of [registered, described]) {
    await agent.signIn();
    await agent.call("linear_list_teams");
    await press("Allow", agent.clientId);
    const { id } = await agentRow(agent.clientId);
    // Set up a read-only legacy inheritance fixture. Saved agents now
    // expose individual tools, but still honor their earlier columns.
    const { rows } = await database.query(
      "select tool from agent_tools where agent_id=$1 and starts_with(tool,'linear_')",
      [id],
    );
    await owner().submit(`/agents/${id}`, 'name="toolList"', {
      toolList: undefined,
      "writes:linear": "off",
      ...Object.fromEntries(rows.map(({ tool }) => [`tool:${tool}`, ""])),
    });
    expect((await agent.call("linear_list_teams")).isError).toBeFalsy();
    await expectNoChange(agent);
  }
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
  await checkTheAgentOnAMachine();

  for (const [service, button] of [
    ["linear", "Disconnect Linear"],
    ["assistant", "Disconnect Home Assistant"],
  ] as const) {
    const page = await see(`/connectors/${service}`);
    expect(page).toContain(button);
    // Home Assistant has no permissions to pick from.
    expect(page.includes("New tools may need more permissions")).toBe(
      service === "linear",
    );
  }
  const machine = await see(machinePage());
  expect(machine).toContain(">Revoke<");
  expect(machine).not.toContain(">Cordon<");
  expect(await see(workerPage)).toContain(">Undrain<");
  expect(stateOn(await see("/home-connection"))).toStartWith("Online");
  expect(await see("/agents")).toContain("Muse");

  const waiting = await askToComment("Asked before the owner looks");
  expect(await see("/approvals")).toContain("Asked before the owner looks");
  await owner().submit("/approvals", [">Approve<", waiting]);
  expect(await muse.answer(waiting)).toMatchObject({ ok: true });

  const { rows: tables } = await database.query(
    "select table_name from information_schema.columns where column_name = 'user_id' and table_schema = 'public'",
  );
  // With `agent_sign_ins`, which has that agent's row, `said_separate`, for the owner's word about a machine, and `connection_picks`, for the repos that are on.
  const names = tables.map(({ table_name }) => table_name);
  expect(names).toContain("agent_sign_ins");
  expect(names).toContain("said_separate");
  expect(names).toContain("connection_picks");
  expect(names).toContain("github_personal_tokens");
  expect(names).toContain("approval_answers");
  expect(names).toContain("artifact_provisioning");
  expect(names).toContain("artifact_shares");
  expect(names).toContain("machine_cordons");
  expect(names).toContain("queue_machines");
  expect(names).toContain("machine_drains");
  expect(names).toContain("notifications");
  expect(names).toContain("notification_sounds");
  expect(names).toContain("agent_access_events");
  expect(names).toContain("sign_in_pauses");
  expect(names).toContain("worker_task_origins");
  expect(names).toContain("daemons");
  expect(names).toContain("queue_admissions");
  expect(names).toContain("queue_pressure");
  expect(tables).toHaveLength(43);
  const { rows: cordons } = await database.query(
    "select user_id, environment from machine_cordons",
  );
  expect(cordons).toEqual([{ user_id: OWNER, environment: ENVIRONMENT }]);
  for (const { table_name } of tables) {
    const { rows } = await database.query(
      `select distinct user_id from ${table_name}`,
    );
    expect(rows.every(({ user_id }) => user_id === OWNER)).toBe(true);
  }
  const { rows: signIns } = await database.query(
    "select user_id, name from agent_sign_ins",
  );
  expect(signIns).toEqual([{ user_id: OWNER, name: "codex" }]);
}

/**
 * Its sign-in is its own token, and nothing about it asks Clerk. So it calls
 * what it may, as itself and with what the owner picked, wherever Clerk is.
 */
async function checkTheAgentOnAMachine() {
  expect(await codex.run("who")).toMatchObject({
    exitCode: 0,
    stdout: expect.stringMatching(
      /^This call is from codex on boris, as .+\.\n$/,
    ),
  });
  const list = await codex.run("linear", "list-teams");
  expect(list).toMatchObject({ exitCode: 0, stderr: "" });
  expect(JSON.parse(list.stdout).teams.length).toBeGreaterThan(0);
  const change = await codex.run(
    ...["linear", "create-issue", "--title", "From the agent on a machine"],
    ...["--team", "ENG", "--confirm"],
  );
  expect(change.exitCode).toBe(1);
  expect(change.stdout).toBe("");
}

/** The machines don't notice, but no one can sign in, or connect another machine. */
async function checkNobodyGetsIn() {
  for (const userId of [OWNER, "user_stranger"]) {
    const browser = clients.createBrowser(userId);
    for (const path of ["/machines", "/device"]) {
      const { headers } = await browser.open(path);
      expect(headers.get("location")).toBe("/not-allowed");
    }
  }
  expect((await laptop.run("linear", "list-teams")).exitCode).toBe(0);
  await checkTheAgentOnAMachine();
}

/** Whoever comes new: a machine that the owner connects, and an agent, which asks Clerk. */
async function checkSigningInWorks(name: string) {
  const machine = await clients.createSignedInMachine();
  expect((await machine.run("linear", "list-teams")).exitCode).toBe(0);

  Object.assign(stack.clerk.agents.settings, {
    registration: true,
    audience: true,
  });
  const agent = createAgent(stack, { name });
  await agent.signIn();
  expect((await agent.call("linear_list_teams")).isError).toBe(true);
  expect(await see("/agents")).toContain(name);
  await press("Allow", agent.clientId);
  expect((await agent.call("linear_list_teams")).isError).toBeFalsy();
}

/**
 * Loads each part of the built app in a process of its own, as Vercel does, and
 * says which secret keys Clerk's code gets there. Here, all parts share one
 * process, so one that forgets to choose the key could go unnoticed.
 */
async function keysInEachPart(settings: Record<string, string | undefined>) {
  const app = join(import.meta.dir, "../apps/mcp");
  const paths = join(app, ".next/server/app-paths-manifest.json");
  const pages: Record<string, string> = await Bun.file(paths).json();
  const parts = ["middleware.js", ...Object.values(pages)];
  const keys: Record<string, string[]> = {};
  const loadNext = async (): Promise<void> => {
    const part = parts.pop();
    if (!part) return;
    const child = Bun.spawn(["node", "../../tests/load-built.cjs", part], {
      cwd: app,
      env: { PATH: process.env.PATH, NODE_ENV: "production", ...settings },
      stderr: "pipe",
    });
    const output = await new Response(child.stdout).text();
    if (!output) throw new Error(await new Response(child.stderr).text());
    keys[part] = [...new Set<string>(JSON.parse(output))];
    return loadNext();
  };
  await Promise.all([loadNext(), loadNext(), loadNext(), loadNext()]);
  return keys;
}

/** The parts that load Clerk's code: what asks it, and every page, for the layout. */
const withClerk = (keys: Record<string, string[]>) =>
  Object.entries(keys).filter(
    ([part, seen]) =>
      seen.length > 0 ||
      /^middleware|(?<!_global-error)\/page\.js$|api\/(mcp|machines)\/route/.test(
        part,
      ),
  );

let askedBefore: string;
let browserFromBefore: ReturnType<typeof owner>;

test("at the development instance, it all works", async () => {
  await checkEverythingWorks();
  await checkSigningInWorks("Came before the move");
  expect(development.wrongKeys()).toBe(0);
  askedBefore = await askToComment("Asked before the move");
  browserFromBefore = owner();
  expect(await whereTo(browserFromBefore)).toBeNull();
}, 60_000);

test("each part of the app has the key of its own instance, and never the other one instead", async () => {
  const { CLERK_SECRET_KEY, CLERK_DEVELOPMENT_SECRET_KEY } = development.env;
  for (const [settings, key] of [
    [
      { CLERK_SECRET_KEY, CLERK_DEVELOPMENT_SECRET_KEY },
      CLERK_DEVELOPMENT_SECRET_KEY,
    ],
    [{ CLERK_SECRET_KEY }, ""],
  ] as const) {
    const parts = withClerk(await keysInEachPart(settings));
    expect(parts.length).toBeGreaterThan(15);
    for (const part of parts) expect(part).toEqual([part[0], [key]]);
  }

  // Nobody gets in without it.
  await stack.changeSettings({ CLERK_DEVELOPMENT_SECRET_KEY: undefined });
  for (const path of ["/machines", "/connectors", "/device"]) {
    const answer = await owner().open(path);
    expect(answer.status).toBe(500);
    expect(await answer.text()).not.toContain("Revoke");
  }
  expect((await laptop.run("linear", "list-teams")).exitCode).toBe(0);
  expect(development.wrongKeys()).toBe(0);
}, 60_000);

test("at the production instance, the owner has another ID and still has everything", async () => {
  await stack.switchClerk(production);
  await checkEverythingWorks();

  // A sign-in from before doesn't count, and leads to a new one instead of an error.
  expect(await whereTo(browserFromBefore)).toContain("/sign-in?");
  // What was already waiting can still be approved.
  await owner().submit("/approvals", [">Approve<", askedBefore]);
  expect(await muse.answer(askedBefore)).toMatchObject({ ok: true });

  await checkSigningInWorks("Came after the move");

  const { CLERK_SECRET_KEY, CLERK_DEVELOPMENT_SECRET_KEY } = production.env;
  const parts = withClerk(
    await keysInEachPart({ CLERK_SECRET_KEY, CLERK_DEVELOPMENT_SECRET_KEY }),
  );
  for (const part of parts) expect(part).toEqual([part[0], [CLERK_SECRET_KEY]]);
  expect(production.wrongKeys()).toBe(0);

  const stranger = clients.createBrowser("user_stranger");
  expect(await whereTo(stranger)).toBe("/not-allowed");
}, 60_000);

test("a machine that's signed in needs nothing, and one that isn't says what to do", async () => {
  const list = () => laptop.run("linear", "list-teams");
  expect((await list()).exitCode).toBe(0);

  const { rows } = await database.query(
    "select id from machines order by created_at limit 1",
  );
  await owner().submit(machinePage(), [`value="${rows[0].id}"`, ">Revoke<"]);
  expect(await list()).toEqual({
    exitCode: 1,
    stdout: "",
    stderr: "signed_out: This machine is signed out. Run: agent-tools login\n",
  });
  // Exactly that command. The machine still knows which app it uses.
  expect((await laptop.login(clients.connectMachine, [])).exitCode).toBe(0);
  expect((await list()).exitCode).toBe(0);
}, 60_000);

test("an agent that registered itself is refused, and starts over once it's added again", async () => {
  // It goes back to the instance it knows, and doesn't ask the owner by itself.
  await expect(registered.call("linear_list_teams")).rejects.toThrow("401");

  const again = createAgent(stack, REGISTERED);
  await again.signIn();
  // It waits like any new one, and then gets the defaults.
  const { isError, text } = await again.call("linear_list_teams");
  expect(isError).toBe(true);
  expect(text).toContain("The owner hasn't allowed this agent yet");
  await press("Allow", again.clientId);
  expect((await again.call("linear_list_teams")).isError).toBeFalsy();
  const change = await again.call("linear_create_issue", CHANGE);
  expect(change.isError).toBeFalsy();

  // The old entry is still there, and can be disconnected.
  const { clientId } = registered;
  expect(clientId).not.toBe(again.clientId);
  expect(await disconnectedAt(clientId)).toBeNull();
  await press("Disconnect", clientId);
  expect(await disconnectedAt(clientId)).toBeInstanceOf(Date);
  expect((await again.call("linear_list_teams")).isError).toBeFalsy();
}, 60_000);

test("an agent that a document describes keeps its permissions once it's added again", async () => {
  await expect(described.call("linear_list_teams")).rejects.toThrow("401");

  const again = createAgent(stack, DESCRIBED);
  await again.signIn();
  expect(again.clientId).toBe(described.clientId);
  // Without another press.
  expect((await again.call("linear_list_teams")).isError).toBeFalsy();
  await expectNoChange(again);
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
