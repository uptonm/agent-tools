import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { join } from "node:path";
import { github } from "@agent-tools/github";
import { seal, unseal } from "@agent-tools/internal";
import { Pool } from "pg";
import { createClients, findForm, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { REPO } from "./fake-github-data";
import { PERMISSIONS } from "./fake-github-server";
import { type LocalStack, startLocalStack } from "./local-stack";

/** GitHub from an empty server to every tool: its App, the Connect button, and the move of an App saved the old way. */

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
  await database.query("delete from server_apps");
  await database.query("delete from connections");
  await database.query("delete from connector_fields");
});

const createBrowser = (userId = OWNER) => clients.createBrowser(userId);

const see = async (path = "/connectors", browser = createBrowser()) =>
  visible(await (await browser.open(path)).text());

/** Follows one address in a browser. Returns where it leads. */
async function goTo(browser: Browser, url: URL) {
  const response = await browser.open(url.pathname + url.search);
  return new URL(response.headers.get("location") ?? "", stack.app);
}

const seeAt = (url: URL, browser?: Browser) =>
  see(url.pathname + url.search, browser);

/** Presses Connect, and returns what the page then says or where GitHub's page is. */
const connect = (browser: Browser) => clients.pressConnect(browser, "GitHub");

const count = async (table: "server_apps" | "connections") =>
  (await database.query(`select count(*)::int as n from ${table}`)).rows[0].n;

function registerApp() {
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  return { app, pem, appId: String(app.id) };
}

const keyOfServer = () => Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");

test("the server's App is checked first, saved from a file, and never shown", async () => {
  const { app, pem, appId } = registerApp();
  const save = async (fields: Record<string, string | File>) => {
    const page = await clients.saveGithubApp(createBrowser(), fields);
    expect(page).not.toContain("PRIVATE KEY");
    return page;
  };
  expect(await see()).toContain("This server has no GitHub app yet.");

  expect(visible(await save({ appId: "abc", privateKey: pem }))).toContain(
    "Not saved. The App ID is a number.",
  );
  expect(visible(await save({ appId }))).toContain("Add the private key.");
  const refused = await save({ appId: "424242", privateKey: pem });
  expect(visible(refused)).toContain(
    "GitHub rejected the App's ID or private key.",
  );
  // What was typed stays, but not the key.
  expect(refused).toContain('value="424242"');
  expect(await count("server_apps")).toBe(0);

  const privateKeyFile = new File([pem], "app.2026-01-01.private-key.pem");
  await save({ appId, privateKeyFile });
  const setup = await see("/server-setup");
  expect(setup).toContain("Set up. Saved ");
  expect(setup).not.toContain(appId);
  expect(await see()).toContain("Not connected.");

  // An empty field keeps what is saved, and a wrong key doesn't replace a good one.
  const other = registerApp();
  expect(visible(await save({ privateKey: other.pem }))).toContain(
    "GitHub rejected the App's ID or private key.",
  );
  app.isInstalled = true;
  await connect(createBrowser());
  expect(await see()).toContain(`Working. octo, ${app.slug}, 35 repos`);

  const { rows } = await database.query("select * from server_apps");
  const [{ encrypted_values }] = rows;
  expect(Buffer.from(encrypted_values, "base64").toString()).not.toContain(
    "PRIVATE KEY",
  );
  // Neither the user's label nor another service's opens it.
  const key = keyOfServer();
  expect(unseal(key, "server/app/github", encrypted_values)).toContain(appId);
  for (const label of [`${OWNER}/connection/github`, "server/app/google"]) {
    expect(() => unseal(key, label, encrypted_values)).toThrow();
  }
});

test("Connect finds an App that's installed already, and Disconnect only forgets it", async () => {
  const browser = createBrowser();
  const { app } = await clients.setUpGithub(browser);
  const page = await see();
  expect(page).toContain(`Working. octo, ${app.slug}, 35 repos`);
  expect(page).toContain("Only forgets it here.");
  expect(page).toContain("https://github.com/settings/installations");

  const { response } = await browser.submit(
    "/connectors",
    ">Disconnect GitHub",
  );
  const back = new URL(response.headers.get("location") ?? "", stack.app);
  expect(await seeAt(back, browser)).toContain(
    "GitHub is disconnected here. The app is still installed on GitHub, until you remove it there.",
  );
  expect(app.isInstalled).toBe(true);
  expect(await count("connections")).toBe(0);
  expect(await count("server_apps")).toBe(1);
  // It isn't picked up again by looking at the page.
  expect(await see("/connectors", browser)).toContain("Not connected.");

  const machine = await clients.createSignedInMachine();
  expect((await machine.run("github", "get-repo")).stderr).toBe(
    "missing_key: GitHub isn't connected. Connect it on the Connectors page.\n",
  );
  await database.query("delete from server_apps");
  expect((await machine.run("github", "get-repo")).stderr).toBe(
    "missing_key: This server has no GitHub app yet. The owner adds it on the Server setup page.\n",
  );
});

test("without a Setup URL, the page picks up the installation when the user comes back", async () => {
  const { app, pem, appId } = registerApp();
  const browser = createBrowser();
  await clients.saveGithubApp(browser, { appId, privateKey: pem });

  const install = await connect(browser);
  expect(install.origin + install.pathname).toBe(
    `https://github.com/apps/${app.slug}/installations/new`,
  );
  // Back too early: nothing to pick up yet.
  expect(await see("/connectors", browser)).toContain("Not connected.");
  expect(stack.github.install(install)).toBeUndefined();

  // A browser that didn't press Connect isn't connected by looking.
  expect(await see()).toContain("Not connected.");
  expect(await count("connections")).toBe(0);
  expect(await see("/connectors", browser)).toContain("Working. octo");
  expect(await count("connections")).toBe(1);

  // Once disconnected, it stays that way in this browser too.
  await browser.submit("/connectors", ">Disconnect GitHub");
  expect(await see("/connectors", browser)).toContain("Not connected.");

  // The App was removed on GitHub: the page says so and offers a way out.
  await connect(browser);
  app.isInstalled = false;
  const page = await see();
  expect(page).toContain("isn't installed there any more");
  expect(page).toContain("Reconnect GitHub");
});

test("a public App isn't connected to", async () => {
  const { app, pem, appId } = registerApp();
  app.isInstalled = true;
  app.isPublic = true;
  const browser = createBrowser();
  await clients.saveGithubApp(browser, { appId, privateKey: pem });
  expect(await seeAt(await connect(browser), browser)).toContain(
    "This GitHub App is public",
  );
  expect(await count("connections")).toBe(0);
});

test("one button makes the App, a second one connects it", async () => {
  const browser = createBrowser();
  const page = await (await browser.open("/server-setup")).text();
  const { action, hidden } = findForm(page, 'name="manifest"');
  const manifest = Object.fromEntries(hidden).manifest ?? "";
  expect(JSON.parse(manifest)).toMatchObject({
    public: false,
    default_permissions: PERMISSIONS,
    hook_attributes: { active: false },
    setup_url: `${stack.app}/connectors/github/callback`,
  });

  const created = stack.github.createFromManifest(action, manifest);
  expect(await seeAt(await goTo(browser, created), browser)).toContain(
    "The GitHub app is ready. Now press Connect GitHub.",
  );
  const installed = stack.github.install(await connect(browser));
  if (!installed) throw new Error("GitHub didn't come back.");
  const done = await seeAt(await goTo(browser, installed), browser);
  expect(done).toContain("GitHub is connected.");
  expect(done).toContain("Working. octo");

  // The code works once. A second try keeps the App that was made.
  const again = await seeAt(await goTo(browser, created), browser);
  expect(again).toContain("GitHub didn't hand over the new app.");
  expect(again).toContain("Working. octo");
});

test("a way back from GitHub that this browser didn't start is refused", async () => {
  const { app, pem, appId } = registerApp();
  const browser = createBrowser();
  await clients.saveGithubApp(browser, { appId, privateKey: pem });
  const install = await connect(browser);
  app.isInstalled = true;
  const state = install.searchParams.get("state") ?? "";
  const callback = (query: string) =>
    new URL(`/connectors/github/callback?${query}`, stack.app);

  // Made-up installation IDs, without the state that this app gave out.
  const other = createBrowser();
  for (const [query, from] of [
    ["installation_id=1", other],
    ["installation_id=1&state=", other],
    [`installation_id=1&state=${state}`, other],
    [`installation_id=1&state=${state.slice(0, -4)}AAAA`, browser],
  ] as const) {
    const back = await goTo(from, callback(query));
    expect(await see(back.pathname + back.search, other)).toContain(
      "This sign-in was not started here",
    );
  }
  expect(await count("connections")).toBe(0);

  // With the right state, the ID in the address still doesn't matter.
  const right = await connect(browser);
  expect(right.pathname).toBe("/connectors");
  const { rows } = await database.query(
    "select encrypted_values from connections",
  );
  expect(
    unseal(
      keyOfServer(),
      `${OWNER}/connection/github`,
      rows[0].encrypted_values,
    ),
  ).toBe(JSON.stringify({ installationId: String(app.id * 10) }));

  // Making an App needs a state from Server setup.
  const page = await (await browser.open("/server-setup")).text();
  const { action, hidden } = findForm(page, 'name="manifest"');
  const manifest = Object.fromEntries(hidden).manifest ?? "";
  const created = stack.github.createFromManifest(action, manifest);
  const code = created.searchParams.get("code") ?? "";
  const before = await database.query("select * from server_apps");
  for (const query of [
    `code=${code}`,
    `code=${code}&state=${state}`,
    `code=${code}&state=${created.searchParams.get("state")?.slice(0, -4)}AAAA`,
  ]) {
    const url = new URL(`/server-setup/github/created?${query}`, stack.app);
    expect(await seeAt(await goTo(browser, url), browser)).toContain(
      "That didn't come from a button on Server setup",
    );
  }
  // The state is right, but the browser isn't the owner's.
  for (const stranger of [
    clients.createBrowser(),
    createBrowser("user_stranger"),
  ]) {
    const { pathname, search } = await goTo(stranger, created);
    expect(pathname + search).not.toContain("notice");
  }
  expect((await database.query("select * from server_apps")).rows).toEqual(
    before.rows,
  );
});

test("an App saved the old way is moved by the deploy, once, and keeps working", async () => {
  const move = async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        `--preload=${join(import.meta.dir, "fake-github.ts")}`,
        "db/move-github-app.ts",
      ],
      {
        cwd: join(import.meta.dir, "../apps/mcp"),
        env: {
          ...process.env,
          ...stack.env,
          FAKE_GITHUB_URL: stack.github.url,
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const output = await new Response(child.stdout).text();
    const errors = await new Response(child.stderr).text();
    expect(output + errors).not.toContain("PRIVATE KEY");
    return { exitCode: await child.exited, output };
  };
  const NOTHING = { exitCode: 0, output: "GitHub App: Nothing to move.\n" };
  expect(await move()).toEqual(NOTHING);

  const { app, pem, appId } = registerApp();
  app.isInstalled = true;
  const old = { appId, privateKey: pem, defaultRepo: REPO };
  for (const [field, value] of Object.entries(old)) {
    const sealed = seal(keyOfServer(), `${OWNER}/github/${field}`, value);
    await database.query(
      "insert into connector_fields (user_id, service, field, encrypted_value) values ($1, 'github', $2, $3)",
      [OWNER, field, sealed],
    );
  }

  // GitHub doesn't answer well: the deploy stops, and nothing is half done.
  stack.github.goDown(1);
  expect((await move()).exitCode).not.toBe(0);
  expect(await count("server_apps")).toBe(0);

  const DONE = { exitCode: 0, output: "GitHub App: Moved and connected.\n" };
  expect(await move()).toEqual(DONE);
  const machine = await clients.createSignedInMachine();
  const repo = await machine.run("github", "get-repo");
  expect(JSON.parse(repo.stdout).content.nameWithOwner).toBe(REPO);
  expect(await see()).toContain(`Working. octo, ${app.slug}`);
  const { rows } = await database.query(
    "select field from connector_fields order by field",
  );
  expect(rows.map(({ field }) => field)).toEqual(Object.keys(old).toSorted());

  // Later deploys don't connect someone who disconnected, or bring back an old App.
  await createBrowser().submit("/connectors", ">Disconnect GitHub");
  expect(await move()).toEqual(NOTHING);
  expect(await see()).toContain("Not connected.");
}, 30_000);

test("every tool gives the same answer in the compiled CLI and over MCP", async () => {
  const browser = createBrowser();
  await clients.setUpGithub(browser);
  await browser.submit("/connectors", 'name="defaultRepo"', {
    defaultRepo: REPO,
  });
  expect(await see()).toContain("Working. octo");

  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  const calls: [string, string[], object][] = [
    ["get-summary", ["--username", "mona"], { username: "mona" }],
    ["get-repo", [], {}],
    ["list-prs", ["--state", "all"], { state: "all" }],
    ["get-pr", ["--pr", "#3"], { pr: "#3" }],
    ["get-pr-checks", ["--pr", "3"], { pr: "3" }],
    ["get-pr-diff", ["--pr", "3", "--name-only"], { pr: "3", nameOnly: true }],
    ["list-runs", ["--status", "failure"], { status: "failure" }],
    ["get-run", ["--run", "900"], { run: 900 }],
    ["list-issues", ["--label", "bug"], { label: "bug" }],
    ["get-issue", ["--issue", "11"], { issue: "11" }],
    ["list-releases", ["--limit", "1"], { limit: 1 }],
    ["search-code", ["--query", "a b"], { query: "a b" }],
  ];
  expect(calls).toHaveLength(github.tools.length);

  for (const [command, flags, input] of calls) {
    const { stdout, stderr } = await machine.run("github", command, ...flags);
    expect(stderr).toBe("");
    const name = `github_${command.replaceAll("-", "_")}`;
    const mcp = await clients.callMcp(token, name, { ...input });
    expect(mcp.isError).toBe(false);
    expect(JSON.parse(mcp.text)).toEqual(JSON.parse(stdout));
    const tool = mcp.tools.find((each) => each.name === name);
    expect(tool?.annotations).toEqual({
      readOnlyHint: true,
      destructiveHint: false,
    });
  }

  // Refusals match too, and GitHub's own words don't reach the caller or the log.
  const pathless = await machine.run("github", "get-pr", "--pr", "99");
  const mcp = await clients.callMcp(token, "github_get_pr", { pr: "99" });
  expect(`${mcp.text}\n`).toBe(pathless.stderr);
  expect(pathless.stderr).toStartWith("not_found:");
  const { rows } = await database.query("select * from activity");
  expect(JSON.stringify(rows)).not.toContain("SECRET-DETAIL");
  expect(JSON.stringify(rows)).not.toContain("PRIVATE KEY");
}, 60_000);
