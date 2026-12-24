import { afterAll, beforeAll, expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import { Pool } from "pg";
import { createClients, findForm, githubFields, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { REPO } from "./fake-github-data";
import { PERMISSIONS } from "./fake-github-server";
import { type LocalStack, startLocalStack } from "./local-stack";

let stack: LocalStack;
let database: Pool;

let clients: Awaited<ReturnType<typeof createClients>>;

const createBrowser = (userId?: string) => clients.createBrowser(userId);

beforeAll(async () => {
  stack = await startLocalStack();
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

const openPage = async (path = "/connectors") =>
  (await createBrowser(OWNER).open(path)).text();
const see = async (path?: string) => visible(await openPage(path));

const saveApp = async (fields: Record<string, string | File>) => {
  const { response } = await createBrowser(OWNER).submit(
    "/connectors",
    'name="keyFile"',
    githubFields(fields),
  );
  const page = await response.text();
  expect(page).not.toContain("PRIVATE KEY");
  return visible(page);
};

const forgetApp = () =>
  database.query("delete from connector_fields where service = 'github'");

const savedFields = async (): Promise<string[]> => {
  const { rows } = await database.query(
    "select field from connector_fields where service = 'github' order by field",
  );
  return rows.map(({ field }) => field);
};

test("an App made by hand is checked first, saved from a file, and never shown", async () => {
  await forgetApp();
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  const appId = String(app.id);

  expect(await saveApp({ appId: "abc", pastedKey: pem })).toContain(
    "The App ID is a number.",
  );
  expect(await saveApp({ appId })).toContain(
    "Choose the key's file, or paste it.",
  );
  const refused = await saveApp({ appId: "424242", pastedKey: pem });
  expect(refused).toContain("GitHub rejected the App's ID or private key.");
  // What was typed stays. The key isn't sent back.
  expect(refused).toContain('value="424242"');
  expect(await savedFields()).toEqual([]);

  const keyFile = new File([pem], "app.2026-01-01.private-key.pem");
  const before = await saveApp({ appId, keyFile });
  expect(before).toContain(`${app.slug} isn't installed.`);
  expect(await savedFields()).toEqual(["appId", "privateKey"]);

  // Its installation is found without being asked for.
  app.isInstalled = true;
  const page = await see();
  expect(page).toContain(`Working. ${app.slug} can read 35 repos.`);
  expect(page).toContain(REPO);
  expect(page).toContain(`https://github.com/settings/apps/${app.slug}`);
  const source = await openPage();
  expect(source).not.toContain("PRIVATE KEY");
  expect(source).not.toContain(pem.split("\n")[1]);

  // 35 repos, 30 on a page.
  expect(page).toContain("octo/repo-28");
  expect(page).not.toContain("octo/repo-29");
  expect(await see("/connectors?repos=2")).toContain("octo/repo-33");

  // A wrong key doesn't replace one that works.
  const other = stack.github.register({ permissions: PERMISSIONS });
  await saveApp({ appId, pastedKey: other.pem });
  expect(await see()).toContain("Working.");

  const { rows } = await database.query(
    "select encrypted_value as value from connector_fields where service = 'github'",
  );
  for (const { value } of rows) {
    const bytes = Buffer.from(value, "base64").toString();
    expect(bytes).not.toContain("PRIVATE KEY");
  }
});

test("one button makes the App, installs it, and comes back", async () => {
  await forgetApp();
  const { action, hidden } = findForm(await openPage(), 'name="manifest"');
  const manifest = Object.fromEntries(hidden).manifest ?? "";
  expect(JSON.parse(manifest)).toMatchObject({
    public: false,
    default_permissions: PERMISSIONS,
    hook_attributes: { active: false },
  });

  const browser = createBrowser(OWNER);
  const goTo = async (url: URL) => {
    const response = await browser.open(url.pathname + url.search);
    return new URL(response.headers.get("location") ?? "", stack.app);
  };

  const created = stack.github.createFromManifest(action, manifest);
  expect(created.origin).toBe(stack.app);
  const install = await goTo(created);
  expect(await savedFields()).toEqual(["appId", "privateKey"]);
  const installed = stack.github.install(install);
  const back = await goTo(installed);
  expect(back.pathname + back.search).toBe("/connectors");
  expect(await see()).toContain("Working.");

  // The code works once. A second try keeps the App that was made.
  const retried = await goTo(created);
  const after = await see(retried.pathname + retried.search);
  expect(after).toContain("GitHub didn't hand over the new App.");
  expect(after).toContain("Working.");
});

test("a way back from GitHub that this app didn't start is refused", async () => {
  await forgetApp();
  const { action, hidden } = findForm(await openPage(), 'name="manifest"');
  const manifest = Object.fromEntries(hidden).manifest ?? "";
  const state = new URL(action).searchParams.get("state") ?? "";
  const attacker = stack.github.createFromManifest(action, manifest);
  const code = attacker.searchParams.get("code") ?? "";

  const owner = createBrowser(OWNER);
  const altered = `${state.slice(0, -4)}AAAA`;
  for (const path of [
    `/connectors/github/created?code=${code}`,
    `/connectors/github/created?code=${code}&state=`,
    `/connectors/github/created?code=${code}&state=${altered}`,
    "/connectors/github/installed?installation_id=1",
    // Made for the first step, so it doesn't work for the second.
    `/connectors/github/installed?installation_id=1&state=${state}`,
  ]) {
    const response = await owner.open(path);
    const back = response.headers.get("location") ?? "";
    expect(back).toStartWith("/connectors?notice=");
    expect(await see(back)).toContain("come from a button on this page");
  }

  // The state is right, but the browser isn't the owner's.
  for (const browser of [createBrowser(), createBrowser("user_stranger")]) {
    const path = `/connectors/github/created?code=${code}&state=${state}`;
    const response = await browser.open(path);
    expect(response.status).not.toBe(200);
    expect(response.headers.get("location") ?? "").not.toContain("github.com");
  }
  expect(await savedFields()).toEqual([]);
});

test("every tool gives the same answer in the compiled CLI and over MCP", async () => {
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  app.isInstalled = true;
  await saveApp({ appId: String(app.id), pastedKey: pem });
  await createBrowser(OWNER).submit("/connectors", 'name="defaultRepo"', {
    defaultRepo: REPO,
  });
  // That form doesn't show the App, and must not touch it either.
  expect(await savedFields()).toEqual(["appId", "defaultRepo", "privateKey"]);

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
