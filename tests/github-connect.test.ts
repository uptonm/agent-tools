import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import { seal, unseal } from "@agent-tools/internal";
import { Pool } from "pg";
import { acceptAll } from "./accept-all";
import { createClients, factsOn, stateOn, visible } from "./clients";
import { addAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { REPO } from "./fake-github-data";
import { PERMISSIONS } from "./fake-github-server";
import { type LocalStack, startLocalStack } from "./local-stack";
import { switchAllOn, switchReposOn } from "./switch-repos-on";

/** GitHub from the Connect button to every tool. */

const PAGE = "/connectors/github";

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
  await database.query("delete from connections");
  await database.query("delete from connector_fields");
});

const createBrowser = (userId = OWNER) => clients.createBrowser(userId);

const see = async (path = PAGE, browser = createBrowser()) =>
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

const countConnections = async () =>
  (await database.query("select 1 from connections")).rowCount;

function registerApp() {
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  return { app, pem, appId: String(app.id) };
}

const deployWith = ({ appId, pem }: { appId: string; pem: string }) =>
  stack.deploy({ github: { appId, privateKey: pem } });

const keyOfServer = () => Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");

test("Connect finds an App that's installed already, and Disconnect only forgets it", async () => {
  const browser = createBrowser();
  const { app } = await clients.setUpGithub(browser);
  const page = await see();
  expect(page).toContain("Partially available");
  expect(page).toContain("Needs GitHub PAT");
  expect(stateOn(page)).not.toBe("Working");
  expect(factsOn(page)).toMatchObject({
    Account: "octo",
    App: app.slug,
    Repos: "None on",
  });
  // Each repo has a switch, and none is on before the owner turns it on.
  expect(page).toContain("No repo is on");
  expect(page).toContain(">octo/widgets<");
  expect(page).toContain("Disconnecting only forgets it here.");
  expect(page).toContain("https://github.com/settings/installations");

  const { response } = await browser.submit(PAGE, ">Disconnect GitHub");
  const back = new URL(response.headers.get("location") ?? "", stack.app);
  expect(await seeAt(back, browser)).toContain(
    "GitHub is disconnected here. The app is still installed on GitHub, until you remove it there.",
  );
  expect(app.isInstalled).toBe(true);
  expect(await countConnections()).toBe(0);
  // It isn't picked up again by looking at the page.
  expect(await see(PAGE, browser)).toContain(">Connect GitHub<");

  const machine = await clients.createSignedInMachine();
  expect((await machine.run("github", "get-repo")).stderr).toBe(
    "missing_key: GitHub isn't connected. Connect it on the Connectors page.\n",
  );
});

test("Connectors puts missing write grants first and takes the owner to reauthorize", async () => {
  const browser = createBrowser();
  const { app } = await clients.setUpGithub(browser);
  app.permissions = { ...PERMISSIONS, actions: "read" };
  app.requestedPermissions = PERMISSIONS;

  const overview = await see("/connectors", browser);
  expect(overview).toContain("Needs you");
  expect(overview).toContain("Needs reauthorization");
  expect(overview).toContain("Actions · read and write");
  expect(overview).toContain("3 tools blocked");
  expect(overview).toContain('href="/connectors/github#permissions"');
  expect(overview).not.toContain('id="working-connectors"');

  const release = await addAgent(database, "Release agent");
  const reviewer = await addAgent(database, "Reviews agent");
  await database.query(
    `with saved as (
       insert into agent_columns (agent_id, part, reads, writes, level) values
       ($1, 'github', 'allow', 'ask', 'ask'),
       ($2, 'github', 'allow', 'off', 'read') returning agent_id, part, level
     ), parts as (
       insert into agent_part_levels (agent_id, part, level, service_level)
       select agent_id, part, level, level from saved
     )
     insert into agent_levels (agent_id, service, level) select agent_id, part, level from saved`,
    [release, reviewer],
  );
  await database.query(
    `insert into activity (user_id, agent_id, tool, via, error_code, error_message, duration_ms) values
     ($1, $2, 'github_rerun_workflow', 'mcp', 'missing_key', 'Missing Actions permission', 125),
     ($1, $3, 'github_get_repo', 'mcp', null, null, 92),
     ($1, $3, 'linear_list_issues', 'mcp', null, null, 85)`,
    [OWNER, release, reviewer],
  );
  const detail = await see(PAGE, browser);
  expect(detail).toContain('id="permissions"');
  expect(detail).toContain("Restore access to 3 tools");
  expect(detail).toContain("Approve Actions (read and write) in GitHub.");
  for (const section of [
    "Permission changes",
    "Missing",
    "Granted",
    "Available",
    "Unlocks",
    "Recent calls",
    "Agent access",
    "Account",
  ]) {
    expect(detail).toContain(section);
  }
  expect(detail).toContain(
    `href="https://github.com/settings/installations/${app.id * 10}"`,
  );
  expect(stateOn(detail)).not.toBe("Working");
  const recent = detail.slice(
    detail.indexOf("Recent calls"),
    detail.indexOf("Agent access"),
  );
  expect(recent).toContain("Actions grant missing");
  expect(recent).toContain("Succeeded");
  expect(recent).not.toContain("List issues");
  const blocked = detail.slice(
    detail.indexOf("Blocked by missing grants"),
    detail.indexOf("Unaffected"),
  );
  expect(blocked).toContain("Release agent");
  expect(blocked).not.toContain("Reviews agent");
  expect(detail.slice(detail.indexOf("Unaffected"))).toContain("Reviews agent");

  app.requestedPermissions = { ...PERMISSIONS, administration: "write" };
  const broader = await see(PAGE, browser);
  expect(broader).toContain(
    "Actions (read and write) and Administration (read and write) together",
  );
  expect(broader).toContain("Review permissions");
  expect(broader).not.toContain(">Reauthorize<");

  app.permissions = PERMISSIONS;
  const restored = await see("/connectors", browser);
  expect(restored).toContain("Partially available");
  expect(restored).toContain("Needs GitHub PAT");
  expect(restored).toContain('href="/connectors/github#personal-access-token"');
  expect(restored).not.toContain('id="working-connectors"');
  expect(restored).not.toContain("Needs reauthorization");
});

test("without a Setup URL, the page picks up the installation when the user comes back", async () => {
  const { app, pem, appId } = registerApp();
  const browser = createBrowser();
  await deployWith({ appId, pem });

  const install = await connect(browser);
  expect(install.origin + install.pathname).toBe(
    `https://github.com/apps/${app.slug}/installations/new`,
  );
  // Back too early: nothing to pick up yet.
  expect(await see(PAGE, browser)).toContain(">Connect GitHub<");
  expect(stack.github.install(install)).toBeUndefined();

  // A browser that didn't press Connect isn't connected by looking.
  expect(await see()).toContain(">Connect GitHub<");
  expect(await countConnections()).toBe(0);
  expect(factsOn(await see(PAGE, browser)).Account).toBe("octo");
  expect(await countConnections()).toBe(1);

  // Once disconnected, it stays that way in this browser too.
  await browser.submit(PAGE, ">Disconnect GitHub");
  expect(await see(PAGE, browser)).toContain(">Connect GitHub<");

  // The App was removed on GitHub: the page says so and offers a way out.
  await connect(browser);
  app.isInstalled = false;
  const page = await see();
  expect(page).toContain("isn't installed there any more");
  expect(page).toContain(">Connect again<");
});

test("a public App isn't connected to", async () => {
  const { app, pem, appId } = registerApp();
  app.isInstalled = true;
  app.isPublic = true;
  const browser = createBrowser();
  await deployWith({ appId, pem });
  expect(await seeAt(await connect(browser), browser)).toContain(
    "This GitHub App is public",
  );
  expect(await countConnections()).toBe(0);
});

test("GitHub sends the user back when the App has a Setup URL", async () => {
  const { app, pem } = stack.github.register({
    permissions: PERMISSIONS,
    setupUrl: `${stack.app}/connectors/github/callback`,
  });
  await deployWith({ appId: String(app.id), pem });
  const browser = createBrowser();
  const installed = stack.github.install(await connect(browser));
  if (!installed) throw new Error("GitHub didn't come back.");
  const done = await seeAt(await goTo(browser, installed), browser);
  expect(done).toContain("GitHub is connected.");
  expect(factsOn(done).Account).toBe("octo");
});

test("a way back from GitHub that this browser didn't start is refused", async () => {
  const { app, pem, appId } = registerApp();
  const browser = createBrowser();
  await deployWith({ appId, pem });
  const install = await connect(browser);
  const alsoAsked = createBrowser();
  await connect(alsoAsked);
  app.isInstalled = true;
  const state = install.searchParams.get("state") ?? "";
  const callback = (query: string) =>
    new URL(`/connectors/github/callback?${query}`, stack.app);

  // Made-up installation IDs, without the state that this app gave out.
  const other = createBrowser();
  for (const [query, from] of [
    ["installation_id=1", other],
    ["installation_id=1&state=", other],
    // An attempt of its own doesn't make up for the state.
    ["installation_id=1", alsoAsked],
    [`installation_id=1&state=${state}`, other],
    [`installation_id=1&state=${state.slice(0, -4)}AAAA`, browser],
  ] as const) {
    const back = await goTo(from, callback(query));
    expect(await see(back.pathname + back.search, other)).toContain(
      "This sign-in was not started here",
    );
  }
  expect(await countConnections()).toBe(0);

  // With the right state, the ID in the address still doesn't matter.
  const right = await connect(browser);
  expect(right.pathname).toBe(PAGE);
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
});

test("spec addresses open in the reader and lead to a separate review", async () => {
  const browser = createBrowser();
  await clients.setUpGithub(browser);
  const names = ["plain", "home/v1.2", "100% ~2E & #1", "Küche/notes.md"];
  const files = names.map((name, index): [string, string] => [
    `docs/specs/${name}.md`,
    `# Spec ${index}\n`,
  ]);
  const { repos } = stack.github;
  const repo = repos.add("octo/basement", Object.fromEntries(files));
  expect(await see("/specs")).toContain("No repo is on");
  await switchReposOn(database, OWNER, repo);
  await database.query("update repo_looks set looked_at = '2026-01-01'");
  await see("/specs");
  await acceptAll(database);
  const index = (await see("/specs")).match(
    /<table\b[^>]*aria-label="Accepted specs"[^>]*>[\s\S]*?<\/table>/,
  )?.[0];
  expect(index).toBeDefined();
  const links = [...(index ?? "").matchAll(/href="(\/specs\/[^"]+)"/g)].map(
    ([, link = ""]) => link,
  );
  expect(links).toHaveLength(names.length);
  const byTitle = new Map<string, string>();
  for (const link of links) {
    const page = await see(link);
    const title = page.match(/<h1[^>]*>(Spec \d)<\/h1>/)?.[1] ?? "";
    byTitle.set(title, link);
  }
  expect([...byTitle.keys()].toSorted()).toEqual([
    "Spec 0",
    "Spec 1",
    "Spec 2",
    "Spec 3",
  ]);

  repo.push({ [files[2]?.[0] ?? ""]: "# Spec 2\n\nWith more.\n" });
  await database.query("update repo_looks set looked_at = '2026-01-01'");
  await see("/specs");
  const changed = byTitle.get("Spec 2") ?? "";
  const reader = await see(changed);
  expect(reader).not.toContain("With more.");
  expect(reader).not.toContain(">Accept change<");
  const review = reader.match(/href="(\/specs\/diffs\/[^"]+)"/)?.[1] ?? "";
  expect(review).toStartWith("/specs/diffs/");
  expect(await see("/specs")).toContain(`href="${review}"`);
  expect(await see(review)).toContain("With more.");
  // Older links continue to lead to the unaccepted GitHub version.
  const legacy = `/specs/${repo.id}/100%25%20~7E2E%20%26%20%231`;
  const githubVersion = await see(legacy);
  expect(githubVersion).toContain("With more.");
  expect(githubVersion).toContain(`href="${legacy}?review=1"`);
  await browser.submit(review, ">Accept change<", { read: "yes" });
  const page = await see(changed);
  expect(page).toContain("With more.");
  expect(page).not.toContain(">Accept change<");
  repos.clear();
});

test("the CLI and MCP have the tools for specs, with only what the owner approved", async () => {
  const browser = createBrowser();
  await clients.setUpGithub(browser);
  await database.query("delete from repo_looks; delete from repo_folders");
  const { repos } = stack.github;
  const path = "docs/specs/backups.md";
  const repo = repos.add("octo/basement", { [path]: "# Backups\n\nDaily.\n" });
  await switchReposOn(database, OWNER, repo);
  const machine = await clients.createSignedInMachine();
  const listSpecs = async () =>
    JSON.parse((await machine.run("specs", "list-specs")).stdout);
  expect(await listSpecs()).toMatchObject({
    specs: [],
    note: "1 spec is new in its repo and has yet to be approved.",
  });
  await browser.submit("/specs", ">Accept it<");
  expect(await see("/specs")).not.toContain(">Accept it<");
  const { specs } = await listSpecs();
  expect(specs).toMatchObject([{ title: "Backups", status: "approved" }]);

  repo.push({ [path]: "# Backups\n\nNever.\n" });
  await database.query("update repo_looks set looked_at = '2026-01-01'");
  const input = { spec: specs[0].spec };
  const { stdout } = await machine.run(
    "specs",
    "get-spec",
    "--spec",
    input.spec,
  );
  const told = JSON.parse(stdout);
  expect(told.spec).toMatchObject({
    status: "changed",
    approvedText: "# Backups\n\nDaily.\n",
  });
  expect(stdout).not.toContain("Never.");
  const token = await machine.token();
  const { text } = await clients.callMcp(token, "specs_get_spec", input);
  expect(JSON.parse(text)).toEqual(told);
  repos.clear();
});

test("every tool gives the same answer in the compiled CLI and over MCP", async () => {
  const browser = createBrowser();
  await clients.setUpGithub(browser);
  await browser.submit(PAGE, 'name="defaultRepo"', {
    defaultRepo: REPO,
  });
  expect(factsOn(await see()).Account).toBe("octo");

  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  // Nothing is on yet, and that's the same for both.
  const nothing = "not_allowed: No repo is switched on for Agent Tools";
  expect((await machine.run("github", "get-repo")).stderr).toStartWith(nothing);
  expect(
    (await clients.callMcp(token, "github_get_repo", {})).text,
  ).toStartWith(nothing);
  await switchAllOn(database, OWNER);
  expect(factsOn(await see()).Repos).toBe("35 on");
  const calls: [string, string[], object][] = [
    ["get-summary", ["--username", "mona"], { username: "mona" }],
    ["list-repos", ["--name", "repo-1"], { name: "repo-1" }],
    ["get-repo", [], {}],
    ["list-branches", ["--name", "e"], { name: "e" }],
    ["list-tags", [], {}],
    ["list-commits", ["--limit", "2"], { limit: 2 }],
    ["get-commit", ["--commit", "main"], { commit: "main" }],
    ["list-files", ["--recursive"], { recursive: true }],
    ["get-file", ["--path", "docs/setup.md"], { path: "docs/setup.md" }],
    ["list-prs", ["--state", "all"], { state: "all" }],
    ["get-pr", ["--pr", "#3"], { pr: "#3" }],
    ["get-pr-checks", ["--pr", "3"], { pr: "3" }],
    ["get-pr-diff", ["--pr", "3", "--name-only"], { pr: "3", nameOnly: true }],
    ["list-pr-files", ["--pr", "3", "--limit", "2"], { pr: "3", limit: 2 }],
    ["list-pr-reviews", ["--pr", "3"], { pr: "3" }],
    [
      "list-pr-threads",
      ["--pr", "3", "--unresolved-only"],
      { pr: "3", unresolvedOnly: true },
    ],
    ["list-workflows", [], {}],
    ["list-runs", ["--status", "failure"], { status: "failure" }],
    ["get-run", ["--run", "900"], { run: 900 }],
    ["get-run-log", ["--run", "900"], { run: 900 }],
    ["list-issues", ["--label", "bug"], { label: "bug" }],
    ["get-issue", ["--issue", "11"], { issue: "11" }],
    ["list-comments", ["--item", "11"], { item: "11" }],
    ["list-labels", [], {}],
    ["list-releases", ["--limit", "1"], { limit: 1 }],
    ["search-code", ["--query", "a b"], { query: "a b" }],
  ];
  const looks = github.tools.filter(({ effect }) => effect === "read");
  expect(calls).toHaveLength(looks.length);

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

  // One that changes something shows what it would do, and does it once it may.
  const change = { item: "12", add: "bug" };
  const flags = ["--item", "12", "--add", "bug"];
  const asked = await machine.run("github", "label-issue", ...flags);
  expect(asked.stderr).toContain("the labels from none to bug of issue #12");
  const refused = await clients.callMcp(token, "github_label_issue", change);
  expect(`${refused.text}\n`).toBe(asked.stderr);
  expect(stack.github.made).toEqual([]);
  const confirmed = await clients.callMcp(token, "github_label_issue", {
    ...change,
    confirm: true,
  });
  const labelled = await machine.run(
    "github",
    "label-issue",
    ...flags,
    "--confirm",
  );
  expect(labelled.stderr).toBe("");
  expect(JSON.parse(confirmed.text)).toEqual(JSON.parse(labelled.stdout));
  expect(stack.github.made).toHaveLength(2);

  // Refusals match too, and GitHub's own words don't reach the caller or the log.
  const pathless = await machine.run("github", "get-pr", "--pr", "99");
  const mcp = await clients.callMcp(token, "github_get_pr", { pr: "99" });
  expect(`${mcp.text}\n`).toBe(pathless.stderr);
  expect(pathless.stderr).toStartWith("not_found:");
  const { rows } = await database.query("select * from activity");
  expect(JSON.stringify(rows)).not.toContain("SECRET-DETAIL");
  expect(JSON.stringify(rows)).not.toContain("PRIVATE KEY");
}, 60_000);

test("personal tokens stay out of HTML, logs, approvals, Activity, App tools, MCP and the CLI", async () => {
  const browser = createBrowser();
  await clients.setUpGithub(browser);
  const grants = stack.github.personal;
  const expiry = new Date(grants.expiry).toISOString();
  const first = `ghp_${"SentinelA".repeat(4)}`;
  const second = `ghp_${"SentinelB".repeat(4)}`;
  const clean = (value: unknown) => {
    expect(JSON.stringify(value).includes("Sentinel")).toBe(false);
  };
  const page = async () => {
    const html = await (await browser.open(PAGE)).text();
    clean(html);
    return visible(html);
  };
  const submit = async (label: string, token: string) => {
    const { body, response } = await browser.submit(PAGE, `>${label}`, {
      token,
    });
    const location = response.headers.get("location");
    clean([location, await response.text()]);
    expect(location).toBeTruthy();
    const result = await (await browser.open(location ?? PAGE)).text();
    clean(result);
    return { html: visible(result), body };
  };
  const enrollment = await page();
  expect(enrollment).toContain('type="password"');
  expect(enrollment).toContain(grants.scopes);
  expect(enrollment).toContain("Agent Tools dual auth");
  expect(enrollment).toContain("Expiration is optional");
  expect(enrollment).not.toContain('name="expiry"');
  const added = await submit("Add token", first);
  expect(added.html).toContain("40 characters");
  expect(added.html).toContain(`Expires ${expiry}`);
  expect(added.html).toContain("Disconnect personal token");
  const version = async () =>
    (await database.query("select version from github_personal_tokens")).rows[0]
      ?.version;
  const initial = await version();
  expect(initial).toBeTruthy();
  const original = { ...grants };
  grants.scopes = grants.scopes.replace("write:packages, ", "");
  const rejected = await submit("Replace token", second);
  expect(rejected.html).toContain("select write:packages");
  expect(await version()).toBe(initial);
  Object.assign(grants, original, { expiry: "invalid" });
  const malformed = await submit("Replace token", second);
  expect(malformed.html).toContain("Token not saved");
  expect(await version()).toBe(initial);
  const legacy = seal(
    Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64"),
    `${OWNER}/github/personalMetadata/${initial}`,
    JSON.stringify({ name: "Agent Tools dual auth", length: "40", expiry }),
  );
  await database.query(
    "update github_personal_tokens set encrypted_metadata=$1 where version=$2",
    [legacy, initial],
  );
  expect(await page()).toContain("Token verification required");
  Object.assign(grants, original, { omitExpiry: true });
  const replacement = await submit("Replace token", second);
  expect(replacement.html).toContain("No expiry");
  expect(replacement.html).toContain("Verified scopes");
  expect(replacement.html).not.toContain("Token verification required");
  const current = await version();
  expect(current).toBeTruthy();
  expect(current).not.toBe(initial);
  const other = createBrowser("user_somebody_else");
  await other.open(PAGE, { method: "POST", body: replacement.body });
  expect(await version()).toBe(current);
  await switchAllOn(database, OWNER);
  const machine = await clients.createSignedInMachine();
  const cli = await machine.run("github", "get-repo", "--repo", REPO);
  const mcp = await clients.callMcp(await machine.token(), "github_get_repo", {
    repo: REPO,
  });
  clean([cli, mcp]);
  expect(cli.stderr).toBe("");
  expect(mcp.isError).toBe(false);
  for (const table of [
    "activity",
    "approvals",
    "connector_fields",
    "github_personal_tokens",
  ]) {
    clean((await database.query(`select * from ${table}`)).rows);
  }
  await browser.submit(PAGE, ">Disconnect personal token");
  expect(await version()).toBeUndefined();
  expect(await page()).toContain("Add token");
  await submit("Add token", first);
  await browser.submit(PAGE, ">Disconnect GitHub");
  expect(await version()).toBeUndefined();
  clean(stack.log());
}, 60000);
