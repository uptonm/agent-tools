import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFile, stat } from "node:fs/promises";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { Pool } from "pg";
import { checkConnectorCase } from "./check-connector-case";
import {
  createClients,
  findForm,
  machinePage,
  stateOn,
  visible,
  waysOn,
} from "./clients";
import { appsOfCases, CONNECTOR_CASES } from "./connector-cases";
import { addAgent } from "./discord-agent";
import { EVERY_MACHINE_TOOL } from "./every-part";
import { OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

const SIGNED_OUT =
  "signed_out: This machine is signed out. Run: agent-tools login\n";

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;

const createMachine = () => clients.createMachine();
const createSignedInMachine = () => clients.createSignedInMachine();
const createBrowser = (userId?: string) => clients.createBrowser(userId);
const callMcp = (
  token: string,
  input: Record<string, unknown>,
  name = "linear_list_my_issues",
) => clients.callMcp(token, name, input);

beforeAll(async () => {
  stack = await startLocalStack({ linear: LINEAR_APP, ...appsOfCases() });
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
}, 60_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

const saveDefaultTeam = (defaultTeam: string) =>
  createBrowser(OWNER).submit("/connectors/linear", 'name="defaultTeam"', {
    defaultTeam,
  });

const connectLinear = (options?: { isRemoved: boolean }) =>
  clients.connectLinear(createBrowser(OWNER), options);

const disconnectLinear = () =>
  createBrowser(OWNER).submit("/connectors/linear", ">Disconnect Linear");

const countCalls = async (): Promise<number> =>
  (await database.query("select count(*)::int as n from activity")).rows[0].n;

test("sign in, call Linear through the hosted app, log it, revoke, refused", async () => {
  const machine = await createMachine();
  const listIssues = () =>
    machine.run("linear", "list-my-issues", "--limit", "2");

  expect((await listIssues()).stderr).toBe(SIGNED_OUT);

  const login = await machine.login();
  expect(login.stdout).toEndWith(
    `Signed in as ${hostname()}.\nA call from here counts as you, with no limits.\n`,
  );

  // The machine keeps its own token and nothing else.
  const token = await machine.token();
  expect(JSON.parse(await readFile(machine.loginFile, "utf8"))).toEqual({
    app: stack.app,
    token: expect.stringMatching(/^atm_/),
  });
  expect((await stat(machine.loginFile)).mode & 0o777).toBe(0o600);

  expect((await listIssues()).stderr).toBe(
    "missing_key: Linear isn't connected. Connect it on the Connectors page.\n",
  );
  await connectLinear();

  const { stdout, exitCode } = await listIssues();
  expect(exitCode).toBe(0);
  const output = JSON.parse(stdout);
  expect(output.issues).toHaveLength(2);
  expect(output.hasMore).toBe(true);

  // MCP runs the same tool through the same path.
  const mcp = await callMcp(token, { limit: 2 });
  expect(JSON.parse(mcp.text)).toEqual(output);
  const hintsOf = (name: string) =>
    mcp.tools.find((tool) => tool.name === name)?.annotations;
  // Every machine tool from the services available on this deployment.
  expect(mcp.tools.map(({ name }) => name)).toEqual(
    EVERY_MACHINE_TOOL.map(({ name }) => name).filter(
      (name) => !/^(google|github|cloudflare)_/.test(name),
    ),
  );
  expect(hintsOf("artifacts_provision_r2")).toBeUndefined();
  expect(hintsOf("machines_set_cordon")).toBeUndefined();
  expect(hintsOf("linear_list_my_issues")).toEqual({
    readOnlyHint: true,
    destructiveHint: false,
  });
  expect(hintsOf("linear_create_issue")).toEqual({
    readOnlyHint: false,
    destructiveHint: false,
  });
  expect(hintsOf("linear_update_issue")).toEqual({
    readOnlyHint: false,
    destructiveHint: true,
  });

  const { rows } = await database.query(
    "select user_id, via, tool, input, error_code from activity order by created_at",
  );
  const call = {
    user_id: OWNER,
    tool: "linear_list_my_issues",
    input: { limit: 2 },
  };
  expect(rows).toEqual([
    { ...call, via: "cli", error_code: "missing_key" },
    { ...call, via: "cli", error_code: null },
    { ...call, via: "mcp", error_code: null },
  ]);
  const page = await (await createBrowser(OWNER).open("/activity")).text();
  expect(visible(page)).toContain("listed</span> my issues");
  expect(waysOn(page)).toEqual(["MCP", "CLI", "CLI"]);

  // None of the secrets can be read out of the database.
  const { rows: stored } = await database.query(
    `select encrypted_values as value from connections
     union all select token_hash from machines`,
  );
  expect(stored).toHaveLength(2);
  for (const { value } of stored) {
    const texts = [value, Buffer.from(value, "base64").toString()];
    for (const secret of [LINEAR_APP.clientSecret, "lin_", token]) {
      expect(texts.join("\n")).not.toContain(secret);
    }
  }

  await createBrowser(OWNER).submit(machinePage(), ">Revoke<");
  expect(await listIssues()).toEqual({
    exitCode: 1,
    stdout: "",
    stderr: SIGNED_OUT,
  });
  await expect(callMcp(token, {})).rejects.toThrow("Signed out");
  expect(await countCalls()).toBe(3);
});

test("nothing that a caller sends changes which way its call came in", async () => {
  const token = await (await createSignedInMachine()).token();
  const callAs = async (path: string, claim: string, body: object) => {
    const response = await fetch(new URL(`${path}?via=${claim}`, stack.app), {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "user-agent": claim,
        via: `1.1 ${claim}`,
        "x-via": claim,
        // As an MCP client sends it.
        ...(claim === "mcp" && { "mcp-protocol-version": "2025-06-18" }),
      },
      body: JSON.stringify(body),
    });
    expect(await response.text()).toContain("No such tool.");
    const { rows } = await database.query(
      "select via from activity order by created_at desc limit 1",
    );
    return rows[0].via;
  };

  const mcp = { via: "mcp" };
  expect(await callAs("/api/tools/no_such_tool", "mcp", mcp)).toBe("cli");
  const params = { name: "no_such_tool", arguments: { via: "cli" } };
  const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params };
  expect(await callAs("/api/mcp", "cli", call)).toBe("mcp");
});

test("Activity shows only one way in on request, and never guesses one", async () => {
  await database.query("delete from activity");
  const machine = await createSignedInMachine();
  const token = await machine.token();
  await callMcp(token, { limit: 2 });
  await machine.run("linear", "list-my-issues");
  await machine.run("linear", "list-my-issues");
  const see = async (path: string) =>
    (await createBrowser(OWNER).open(path)).text();
  const ledger = await see("/activity");
  expect(waysOn(ledger)).toEqual(["CLI", "MCP"]);
  expect(ledger).toContain("3 calls");
  expect(ledger).toContain("2 reads · my issues");
  const burst = ledger.match(/href="(\/activity\/[^"]+\?burst=[^"]+)"/)?.[1];
  expect(burst).toBeDefined();
  expect(waysOn(await see(burst ?? ""))).toEqual(["CLI", "CLI"]);
  expect(waysOn(await see("/activity?via=mcp"))).toEqual(["MCP"]);
  expect(waysOn(await see("/activity?via=cli"))).toEqual(["CLI"]);
  expect(waysOn(await see("/activity?via=other"))).toHaveLength(2);

  // From before it was kept.
  await database.query("update activity set via = null where via = 'mcp'");
  const all = await see("/activity");
  expect(visible(all).match(/listed<\/span> my issues/g)).toHaveLength(1);
  expect(waysOn(all)).toEqual(["CLI"]);
  expect(await see("/activity?via=mcp")).toContain("No calls over MCP");
});

test("Activity finds what a machine changed behind any number of reads, and says what it was", async () => {
  await database.query("delete from activity");
  const machine = await createSignedInMachine();
  const comment = (...flags: string[]) =>
    machine.run(
      ...["linear", "comment-on-issue", "--issue", "ENG-18"],
      ...["--body", "Privately", ...flags],
    );
  expect(await comment("--confirm")).toMatchObject({ exitCode: 0 });
  await comment();
  await machine.run("linear", "list-my-issues");
  await database.query(
    `insert into activity (user_id, machine_id, via, tool, duration_ms)
     select user_id, machine_id, via, tool, 1 from activity, generate_series(1, 150)
     where tool = 'linear_list_my_issues'`,
  );
  const see = async (path: string) =>
    visible(await (await createBrowser(OWNER).open(path)).text());
  expect(await see("/activity")).not.toContain("commented");
  const { rows } = await database.query(
    "select id from activity where tool = 'linear_comment_on_issue' and error_code is null",
  );
  const detail = await see(`/activity/${rows[0].id}`);
  expect(detail).toContain("Recorded inputs");
  expect(detail).toContain("ENG-18");
  expect(detail).toContain("(9 characters)");
  expect(detail).not.toContain("Privately");
  for (const path of [
    "/activity?show=changes",
    "/activity?show=changes&via=cli",
  ]) {
    const page = await see(path);
    // The one that only heard what would happen isn't a change.
    expect(page.match(/commented/g)).toHaveLength(1);
    expect(page).toContain("ENG-18");
    expect(page).toContain("The last 100 changes.");
    expect(page).not.toContain("Privately");
  }
  expect(await see("/activity?show=changes&via=mcp")).toContain(
    "No changes over MCP",
  );
  expect(await see("/activity?show=other")).toContain("The last 100 calls.");
});

test("Activity opens a failed merge and takes the owner to its approval and checks", async () => {
  await database.query("delete from activity");
  const agent = await addAgent(database, "Queue worker");
  const approval = crypto.randomUUID();
  const failed = crypto.randomUUID();
  const older = crypto.randomUUID();
  const other = crypto.randomUUID();
  const repo = "uptonm/agent-tools";
  await database.query(
    `insert into approvals (id, user_id, agent_id, service, tool, digest, connection, status, created_at)
     values ($1, $2, $3, 'github', 'github_merge_pr', 'sample', 'github', 'done', now() - interval '2 minutes')`,
    [approval, OWNER, agent],
  );
  await database.query(
    `insert into activity (id, user_id, agent_id, via, tool, approval_id, input, duration_ms, created_at, error_code, error_message)
     values ($1, $4, $5, 'mcp', 'github_merge_pr', $6, $7, 2200, now() - interval '1 minute', 'upstream', 'A required browser check was still pending.'),
            ($2, $4, $5, 'mcp', 'github_get_pr_checks', null, $7, 120, now() - interval '3 minutes', null, null),
            ($3, $4, $5, 'mcp', 'github_get_pr_checks', null, $8, 130, now() - interval '4 minutes', null, null)`,
    [
      failed,
      older,
      other,
      OWNER,
      agent,
      approval,
      { repo, pr: "347" },
      { repo, pr: "3470" },
    ],
  );
  const browser = createBrowser(OWNER);
  const detail = await (await browser.open(`/activity/${failed}`)).text();
  expect(visible(detail)).toContain(
    "A required browser check was still pending.",
  );
  expect(visible(detail)).toContain("+2.2 s");
  expect(detail).toContain(`href="/approvals/${approval}"`);
  const checks = detail.match(
    /href="(\/activity\?connector=github[^"]+)"/,
  )?.[1];
  expect(checks).toBeDefined();
  const matches = await (
    await browser.open(checks?.replaceAll("&amp;", "&") ?? "")
  ).text();
  expect(matches).toContain(`href="/activity/${older}?`);
  expect(matches).not.toContain(`href="/activity/${other}?`);

  const waiting = crypto.randomUUID();
  const request = crypto.randomUUID();
  await database.query(
    `insert into approvals (id, user_id, agent_id, service, tool, digest, connection)
     values ($1, $2, $3, 'github', 'github_merge_pr', 'another sample', 'github')`,
    [request, OWNER, agent],
  );
  await database.query(
    `insert into activity (id, user_id, agent_id, via, tool, approval_id, duration_ms, error_code)
     values ($1, $2, $3, 'mcp', 'github_merge_pr', $4, 60, 'approval_required')`,
    [waiting, OWNER, agent, request],
  );
  const pending = await (await browser.open(`/activity/${waiting}`)).text();
  expect(visible(pending)).toContain("Review approval");
  expect(pending).toContain(`href="/approvals/${request}"`);
  expect(visible(pending)).not.toContain("Call recorded");
});

test("today's MCP clients get the same tools and answers as older ones", async () => {
  const token = await (await createSignedInMachine()).token();
  const older = await callMcp(token, { limit: 2 });

  const client = new Client(
    { name: "test", version: "0.0.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/api/mcp", stack.app), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  const { tools } = await client.listTools();
  expect(tools).toEqual(older.tools as typeof tools);
  const call = (name: string, input: Record<string, unknown>) =>
    client.callTool({ name, arguments: input });
  expect(await call("linear_list_my_issues", { limit: 2 })).toMatchObject({
    isError: false,
    content: older.content,
  });

  // 3 MB is the largest file a tool takes, and base64 makes it a third longer.
  const text = "a".repeat(4 * 1024 * 1024);
  const refused = "invalid_input: No such tool.";
  expect(await call("no_such_tool", { text })).toMatchObject({
    content: [{ text: refused }],
  });
  expect(await callMcp(token, { text }, "no_such_tool")).toMatchObject({
    text: refused,
  });
  await client.close();
});

test("the CLI and MCP report bad input and a sign-in that ended the same way", async () => {
  const machine = await createSignedInMachine();
  const token = await machine.token();
  await disconnectLinear();
  await connectLinear({ isRemoved: true });

  const badInput = await machine.run(
    "linear",
    "list-my-issues",
    "--limit",
    "0",
  );
  expect(badInput.stderr).toStartWith("invalid_input:");
  const rejected = await machine.run("linear", "list-my-issues");
  expect(rejected.stderr).toBe(
    "unauthorized: Linear doesn't accept this sign-in. Connect Linear again on the Connectors page.\n",
  );

  for (const [cli, input] of [
    [badInput, { limit: 0 }],
    [rejected, {}],
  ] as const) {
    const mcp = await callMcp(token, input);
    expect(mcp.isError).toBe(true);
    expect(`${mcp.text}\n`).toBe(cli.stderr);
  }
  await disconnectLinear();
  await connectLinear();
});

test("a write needs confirmation over the CLI and MCP, and takes piped text", async () => {
  const machine = await createSignedInMachine();
  const token = await machine.token();
  const flags = ["--title", "From the CLI", "--team", "ENG", "--description"];
  const create = (...more: string[]) =>
    machine.runWithInput(
      "Piped\n",
      "linear",
      "create-issue",
      ...flags,
      ...more,
    );

  const refused = await create("-");
  expect(refused.stderr).toStartWith("confirmation_required:");
  const viaMcp = await callMcp(
    token,
    { title: "From the CLI", team: "ENG" },
    "linear_create_issue",
  );
  expect(`${viaMcp.text}\n`).toBe(refused.stderr);

  const created = await create("-", "--confirm");
  expect(created.stderr).toBe("");
  const { identifier } = JSON.parse(created.stdout).issue;
  const read = await callMcp(token, { issue: identifier }, "linear_get_issue");
  expect(JSON.parse(read.text).issue).toMatchObject({
    title: "From the CLI",
    description: "Piped",
  });
});

test("the CLI and MCP get a call's answer when the log can't be written", async () => {
  const machine = await createSignedInMachine();
  const token = await machine.token();
  const comment = (issue: string) =>
    machine.run(
      ...["linear", "comment-on-issue", "--issue", issue],
      ...["--body", "Privately", "--confirm"],
    );
  const viaMcp = (issue: string) =>
    callMcp(
      token,
      { issue, body: "Privately", confirm: true },
      "linear_comment_on_issue",
    );
  const before = await countCalls();
  const logged = stack.log().length;
  await database.query(`
    create function refuse() returns trigger language plpgsql as
      $$ begin raise exception 'No: %', new; end $$;
    create trigger refuse before insert on activity
      for each row execute function refuse()`);
  try {
    const worked = await comment("ENG-18");
    expect(worked).toMatchObject({ stderr: "", exitCode: 0 });
    expect(await viaMcp("ENG-18")).toMatchObject({ isError: false });
    const failed = await comment("ENG-999");
    expect(failed.stderr).toStartWith("not_found:");
    expect(`${(await viaMcp("ENG-999")).text}\n`).toBe(failed.stderr);
  } finally {
    await database.query("drop function refuse cascade");
  }
  expect(await countCalls()).toBe(before);
  const log = stack.log().slice(logged);
  for (const outcome of ["ok", "not_found"]) {
    const line = `Not saved: linear_comment_on_issue (${outcome}) in the activity log. Error: P0001.\n`;
    expect(log.split(line)).toHaveLength(3);
  }
  for (const text of ["ENG-", "Privately", token, OWNER]) {
    expect(log).not.toContain(text);
  }

  // Postgres refuses this character, and the entry is there all the same.
  const answer = await fetch(new URL("/api/tools/x%00y", stack.app), {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: "{}",
  });
  expect(await answer.json()).toMatchObject({
    error: { message: "No such tool." },
  });
  expect((await callMcp(token, {}, "x\0y")).text).toBe(
    "invalid_input: No such tool.",
  );
  const { rows } = await database.query(
    "select via from activity where tool = 'x\ufffdy' order by created_at",
  );
  expect(rows).toEqual([{ via: "cli" }, { via: "mcp" }]);
}, 20_000);

test("Clerk refuses the site's key, a wrong environment and a rejected key before storage", async () => {
  const browser = createBrowser(OWNER);
  for (const developmentKey of [
    "sk_test_fake",
    "sk_live_fake",
    "pk_test_fake",
    "sk_test_wrongHalf",
    "sk_test_rejected",
  ]) {
    const { response } = await clients.saveSettings(browser, "clerk", {
      developmentKey,
    });
    const location = response.headers.get("location") ?? "";
    expect(location).not.toContain(developmentKey);
    expect(await (await browser.open(location)).text()).not.toContain(
      developmentKey,
    );
    expect(
      (
        await database.query(
          "select 1 from connector_fields where service='clerk'",
        )
      ).rowCount,
    ).toBe(0);
  }
});
test.each(CONNECTOR_CASES)(
  "every $service tool gives the CLI and MCP the same answer",
  async (connectorCase) => {
    // The tests above need it connected, and its case connects it as a user does.
    if (connectorCase.service === "linear") await disconnectLinear();
    await checkConnectorCase(clients, database, connectorCase);
  },
);

test("a connector's settings are shown, its secrets never, and both are checked", async () => {
  const machine = await createSignedInMachine();
  const openPage = async () =>
    (await createBrowser(OWNER).open("/connectors/linear")).text();
  const status = async () => {
    const { stdout, exitCode } = await machine.run("status");
    return { exitCode, ...JSON.parse(stdout)[0] };
  };

  await connectLinear();
  await saveDefaultTeam("OPS");
  expect(await status()).toMatchObject({
    exitCode: 0,
    service: "linear",
    status: {
      ok: true,
      output: { organization: "Example", defaultTeam: "OPS" },
    },
  });
  const page = await openPage();
  expect(page).toContain('value="OPS"');
  expect(stateOn(page)).toBe("Working");
  expect(page).not.toContain("lin_");

  const { stdout } = await machine.run("linear", "list-issues");
  expect(JSON.parse(stdout).issues).toMatchObject([{ identifier: "OPS-1" }]);

  await saveDefaultTeam("NOPE");
  expect(await status()).toMatchObject({
    exitCode: 1,
    status: { ok: false, error: { code: "not_found" } },
  });
  expect(stateOn(await openPage())).toBe("Not working");

  // An empty setting removes it.
  await saveDefaultTeam("");
  expect((await status()).status.output.defaultTeam).toBeNull();
});

test("a browser session can't call a tool", async () => {
  const [session] = stack.clerk.sessionCookies(OWNER);
  const response = await fetch(`${stack.app}/api/tools/linear_list_my_issues`, {
    method: "POST",
    headers: {
      cookie: session ?? "",
      authorization: `Bearer ${session?.replace("__session=", "")}`,
    },
    body: "{}",
  });
  expect(response.status).toBe(401);
});

const APP = join(import.meta.dir, "../apps/mcp/app");

/** Every address that opens in a browser, found by its file. So a new page is tried as well. */
const PAGES = [...new Bun.Glob("**/{page.tsx,route.ts}").scanSync(APP)]
  // The first only leads to another one, four have nothing of the owner's, and the API checks tokens of its own.
  .filter(
    (file) =>
      !/^(page\.tsx|api\/|(not-allowed|renew|terms|privacy)\/)/.test(file),
  )
  .map((file) =>
    `/${dirname(file)}`
      .replace(/\/\([^/]+\)/g, "")
      .replace("[service]", "linear")
      .replace(/\[(?:\.{3})?\w+\]/g, crypto.randomUUID()),
  );

test("somebody else is told whose account this is, and can sign out", async () => {
  const response = await createBrowser("user_stranger").open("/not-allowed");
  const page = await response.text();
  expect(page).toContain("<h1>This account can&#x27;t use Agent Tools</h1>");
  expect(page).toContain("user_stranger");
  expect(page).toContain(">Sign out<");
  expect(page).not.toContain(">Sign in<");
});

test("the same page offers to sign in to somebody who isn't", async () => {
  const page = await (await createBrowser().open("/not-allowed")).text();
  expect(page).toContain("<h1>You aren&#x27;t signed in</h1>");
  expect(page).toMatch(/<a href="\/"[^>]*>Sign in</);
  expect(page).not.toContain(">Sign out<");
});

const PUBLIC_PAGES = [
  ["/terms", "Terms", "There is nothing to buy"],
  ["/privacy", "Privacy", "Keys for those services are saved encrypted"],
] as const;

/** Signed in, and leads to /renew on every page that isn't public. */
const visitFromAnotherSite = () =>
  clients.createBrowser(OWNER, "https://home.example.com");

test.each([
  ["nobody", () => createBrowser()],
  ["a stranger who's signed in", () => createBrowser("user_stranger")],
  ["the owner", () => createBrowser(OWNER)],
  ["a session made for another site", visitFromAnotherSite],
] as const)(
  "the public pages open for %s, and show the same to everyone",
  async (_, visit) => {
    for (const [path, title, words] of PUBLIC_PAGES) {
      const response = await visit().open(path);
      expect([path, response.status]).toEqual([path, 200]);
      const page = await response.text();
      for (const hint of [OWNER, "user_stranger", "Sign out", "mailto:"]) {
        expect(page).not.toContain(hint);
      }
      expect(page.match(/<h1[^>]*>[^<]*/g)).toEqual([`<h1>${title}`]);
      expect(page).toContain(words);
      expect(page.match(/<a [^>]*>/g)).toEqual([
        '<a href="https://uptonm.dev" class="ls-link">',
      ]);
      // It was made before anyone asked.
      const built = join(APP, `../.next/server/app${path}.html`);
      const textOf = (html: string) => html.match(/<main>.*<\/main>/s)?.[0];
      expect(textOf(page)).toBeDefined();
      expect(textOf(page)).toBe(textOf(await Bun.file(built).text()));
    }
  },
);

test("no address that only starts like a public page is one", async () => {
  for (const path of [
    "/terms/more",
    "/terms-more",
    "/privacy/more",
    "/privacy-more",
    "/Privacy",
    "/connectors?to=/privacy",
  ]) {
    const { headers } = await visitFromAnotherSite().open(path);
    expect([path, headers.get("location")]).toEqual([
      path,
      expect.stringContaining("/renew?to="),
    ]);
  }
});

/** Where a new session says it's from after signing in: the page where that happens. */
const signInSite = () =>
  new URL(stack.clerk.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL).origin;

/**
 * Other sites and other people use the same Clerk instance. So its signature
 * alone says nothing: it has to be the owner, signed in at this very site.
 */
test.each([
  ["nobody", () => createBrowser(), "/sign-in", "/sign-in"],
  [
    "another user",
    () => createBrowser("user_stranger"),
    "/not-allowed",
    "/not-allowed",
  ],
  [
    "a person signed in as the owner",
    () => clients.createBrowser(OWNER, undefined, { claims: { act: {} } }),
    "/not-allowed",
    "/not-allowed",
  ],
  [
    "an agent signed in as the owner",
    () => clients.createBrowser(OWNER, undefined, { claims: { agt: {} } }),
    "/not-allowed",
    "/not-allowed",
  ],
  [
    "the owner, signed in at another site",
    () => clients.createBrowser(OWNER, "https://home.example.com"),
    "&ask=1",
    "/sign-in",
  ],
  [
    "the owner, signed in at our address without encryption",
    () => clients.createBrowser(OWNER, "http://tools.example.com"),
    "&ask=1",
    "/sign-in",
  ],
  [
    "the owner, signed in at an address that starts like our sign-in page's",
    () => clients.createBrowser(OWNER, `${signInSite()}.evil.example`),
    "&ask=1",
    "/sign-in",
  ],
] as const)(
  "no page opens for %s",
  async (_, visit, pageLeadsTo, buttonLeadsTo) => {
    const machine = await createSignedInMachine();
    // The button is on the machine's own page.
    const { hidden } = findForm(
      await (await createBrowser(OWNER).open(machinePage())).text(),
      ">Revoke<",
    );
    const body = new FormData();
    for (const [name, value] of hidden) body.append(name, value);

    const browser = visit();
    // Naming another site as the host makes no difference.
    const headers = { "x-forwarded-host": "home.example.com" };
    const visits: [string, Parameters<typeof browser.open>[1]?][] = [
      ...PAGES.map((path): [string] => [path]),
      ["/machines", { headers }],
      [machinePage(), { headers }],
      [machinePage(), { method: "POST", body }],
    ];
    expect(PAGES).toContain("/machines");
    for (const [path, init] of visits) {
      const answer = await browser.open(path, init);
      const location = answer.headers.get("location");
      const leadsTo = init?.method ? buttonLeadsTo : pageLeadsTo;
      expect([path, location]).toEqual([
        path,
        expect.stringContaining(leadsTo),
      ]);
      expect(await answer.text()).not.toContain("<h1>");
    }
    expect((await machine.run("--help")).exitCode).toBe(0);
  },
);

const RENEWED = "renewed=1";

/** What Clerk makes when a page is opened, and not by a script on it. */
const FROM_CLERK_ITSELF = [
  ["that names no site", () => null],
  ["that names our sign-in page", signInSite],
] as const;

describe.each(FROM_CLERK_ITSELF)("a session %s", (_, madeFor) => {
  test("opens nothing, and gets one chance to become a better one", async () => {
    for (const path of PAGES) {
      // Without what an answer sets, as in a browser that keeps no cookies.
      const visit = async (address: string) => {
        const browser = clients.createBrowser(OWNER, madeFor());
        const answer = await browser.open(address);
        expect(await answer.text()).not.toContain("<h1>");
        const { pathname, search } = new URL(
          answer.headers.get("location") ?? "",
          stack.app,
        );
        return `${pathname}${decodeURIComponent(search)}`;
      };
      const asked = `${path}?page=2`;
      expect(await visit(`${asked}&__clerk_db_jwt=once`)).toBe(
        `/renew?to=${asked}`,
      );
      // It came back, and is no better.
      expect(await visit(`${asked}&${RENEWED}`)).toBe("/renew?failed=1");
    }
  });

  test("gets that only for opening a page: a button does nothing, not even later", async () => {
    const machine = await createSignedInMachine();
    const page = await (await createBrowser(OWNER).open(machinePage())).text();
    const body = new FormData();
    for (const [name, value] of findForm(page, ">Revoke<").hidden) {
      body.append(name, value);
    }
    const browser = clients.createBrowser(OWNER, madeFor());
    for (const init of [
      { method: "POST", body },
      { headers: { "sec-fetch-dest": "empty" } },
    ]) {
      const answer = await browser.open(machinePage(), init);
      expect(answer.headers.get("location")).toContain("/sign-in");
      expect(answer.headers.get("location")).not.toContain("renew");
    }
    browser.renewSession();
    await browser.open(`/machines?${RENEWED}`);
    expect((await browser.open("/machines")).status).toBe(200);
    expect((await machine.run("--help")).exitCode).toBe(0);
  });
});

test("with a better session it goes on, and the mark is gone", async () => {
  const browser = clients.createBrowser(OWNER, null);
  browser.renewSession();
  const answer = await browser.open(`/activity?page=2&${RENEWED}`);
  expect(answer.headers.get("location")).toEndWith("/activity?page=2");
  expect((await browser.open("/activity?page=2")).status).toBe(200);

  const { headers } = await browser.open(`/.//evil.example/?${RENEWED}`);
  const leadsTo = new URL(headers.get("location") ?? "/", stack.app);
  expect(leadsTo.origin).toBe(stack.app);
});

test.each([
  ["/activity?page=2", "/activity?page=2"],
  ["https://evil.example/", "/"],
  ["//evil.example/", "/"],
  ["/\\evil.example/", "/"],
  ["/\t/evil.example/", "/"],
  ["/\n/evil.example/", "/"],
  ["/.//evil.example/", "/evil.example/"],
  ["https://tools.example.com@evil.example/", "/"],
  ["http://tools.example.com/activity", "/"],
  ["javascript:alert(1)", "/"],
  ["/renew", "/"],
  ["/renew?to=/renew", "/"],
])("a fresh session for %j leads to %s, whoever asks", async (to, leadsTo) => {
  const address = `/renew?${new URLSearchParams({ to })}`;
  const [forNobody, ...others] = await Promise.all(
    [
      createBrowser(),
      createBrowser(OWNER),
      createBrowser("user_stranger"),
      clients.createBrowser(OWNER, null),
    ].map(async (browser) => (await browser.open(address)).text()),
  );
  const code = forNobody?.replaceAll('\\"', '"');
  expect(code?.match(/"page":"([^"]*)"/)?.[1]).toBe(leadsTo);
  expect(others).toEqual(others.map(() => forNobody ?? ""));
});

test("the ID token that an agent gets isn't a sign-in", async () => {
  const token = stack.clerk.issueIdToken("an-agent", OWNER);
  const ways: Record<string, string>[] = [
    { authorization: `Bearer ${token}` },
    { cookie: `__session=${token}; __client_uat=1` },
  ];
  for (const headers of ways) {
    const { headers: answer } = await createBrowser().open("/machines", {
      headers,
    });
    expect(answer.get("location")).toContain("/sign-in");
  }
});

/**
 * The code of every action in a file. Whatever has "use server" can be called
 * by anyone, so this throws at one it can't read, instead of leaving it out.
 */
function actionsIn(code: string): string[] {
  const marks = code.match(/["'`]use server["'`]/g)?.length ?? 0;
  if (marks === 0) return [];
  // For a whole file, every export is an action. Else it's one function, at the top level.
  const isWholeFile = code.startsWith('"use server";\n');
  const [, ...actions] = code.split(
    isWholeFile ? /^export async function /m : /^ {2}"use server";$/m,
  );
  const expected = isWholeFile ? code.match(/^export\b/gm)?.length : marks;
  if (actions.length !== expected || (isWholeFile && marks > 1)) {
    throw new Error("This has an action that the test can't read.");
  }
  return actions.map((action) => action.split(/^}/m)[0] ?? "");
}

test("every button's action asks for the owner itself", async () => {
  const root = join(import.meta.dir, "..");
  let count = 0;
  for (const file of new Bun.Glob(
    "{apps,packages}/**/*.{ts,tsx,mts,js,jsx,mjs}",
  ).scanSync(root)) {
    if (file.includes("node_modules/")) continue;
    const code = await readFile(join(root, file), "utf8");
    try {
      for (const action of actionsIn(code)) {
        expect(action).toContain("await requireOwner()");
        count += 1;
      }
    } catch (cause) {
      throw new Error(`${file} may let a stranger in.`, { cause });
    }
  }
  expect(count).toBeGreaterThan(0);
});

test.each([
  ["an arrow function", '"use server";\nexport const pay = async () => {};\n'],
  ["the default", '"use server";\nexport default async function pay() {}\n'],
  ["in a list", '"use server";\nasync function pay() {}\nexport { pay };\n'],
  [
    "below a comment",
    '// Pays.\n"use server";\nexport async function pay() {}',
  ],
  ["in other quotes", "'use server';\nexport async function pay() {}\n"],
  [
    "in a component",
    'const pay = () => {\n  return () => {\n    "use server";',
  ],
])("an action that's %s doesn't slip past that", (_, code) => {
  expect(() => actionsIn(code)).toThrow("can't read");
});

test("the install metadata, icons and link preview are served without signing in", async () => {
  const page = await (await createBrowser().open("/not-allowed")).text();
  const tags = page.match(/<(?:link|meta)[^>]*>/g) ?? [];
  /** The address in the first tag with these words. */
  const addressIn = (words: string) =>
    tags
      .find((tag) => tag.includes(words))
      ?.match(/(?:href|content)="([^"]+)"/)?.[1] ?? "";
  const open = async (address: string) => {
    const { pathname, search } = new URL(address, stack.app);
    const response = await fetch(new URL(pathname + search, stack.app), {
      redirect: "manual",
    });
    expect([address, response.status]).toEqual([address, 200]);
    return response;
  };
  for (const [words, type] of [
    ['href="/favicon.ico', "image/x-icon"],
    ['type="image/svg+xml"', "image/svg+xml"],
    ['rel="apple-touch-icon"', "image/png"],
    ['property="og:image"', "image/png"],
  ] as const) {
    const { headers } = await open(addressIn(words));
    expect(headers.get("content-type")).toBe(type);
  }
  expect(addressIn('property="og:title"')).toBe("Agent Tools");
  expect(addressIn('property="og:description"')).toBe(
    "One set of tools for every agent.",
  );
  const manifest = await (await open(addressIn('rel="manifest"'))).json();
  expect(manifest).toMatchObject({
    start_url: "/",
    display: "standalone",
    background_color: "#121213",
    theme_color: "#121213",
    icons: [
      { sizes: "192x192", type: "image/png" },
      { sizes: "512x512", type: "image/png" },
      { sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  });
  expect(tags.filter((tag) => tag.includes('name="viewport"'))).toEqual([
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"/>',
  ]);
  expect(tags.filter((tag) => tag.includes('name="theme-color"'))).toEqual([
    '<meta name="theme-color" content="#f9f9fa" media="(prefers-color-scheme: light)"/>',
    '<meta name="theme-color" content="#121213" media="(prefers-color-scheme: dark)"/>',
  ]);
  expect(addressIn('name="apple-mobile-web-app-capable"')).toBe("yes");
  expect(addressIn('name="apple-mobile-web-app-status-bar-style"')).toBe(
    "black-translucent",
  );
  for (const { src, type } of manifest.icons) {
    expect((await open(src)).headers.get("content-type")).toBe(type);
  }
});

test("no other site can show our pages in a frame, or press a button on them", async () => {
  const machine = await createSignedInMachine();
  const owner = createBrowser(OWNER);
  const list = await owner.open("/machines");
  const page = await owner.open(machinePage());
  for (const { headers } of [list, page]) {
    expect(headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
  }

  const body = new FormData();
  for (const [name, value] of findForm(await page.text(), ">Revoke<").hidden) {
    body.append(name, value);
  }
  // On our own domain, so the browser would send the owner's cookies along.
  const headers = { origin: "https://other.example.com" };
  for (const path of [machinePage(), "/machines"]) {
    await owner.open(path, { method: "POST", body, headers });
  }
  expect((await machine.run("--help")).exitCode).toBe(0);
  await owner.open(machinePage(), { method: "POST", body });
  expect((await machine.run("--help")).stderr).toBe(SIGNED_OUT);
});

test("a stranger can't revoke by replaying the owner's form", async () => {
  const machine = await createSignedInMachine();
  const owner = createBrowser(OWNER);
  const { body } = await owner.submit(machinePage(), ">Revoke<");
  const again = await createSignedInMachine();
  const { rows } = await database.query(
    "select id from machines where revoked_at is null order by created_at desc limit 1",
  );
  body.set("id", rows[0].id);

  const stranger = createBrowser("user_stranger");
  for (const path of [machinePage(), "/machines"]) {
    await stranger.open(path, { method: "POST", body });
  }

  expect((await machine.run("--help")).stderr).toBe(SIGNED_OUT);
  expect((await again.run("--help")).exitCode).toBe(0);
});

test("an encrypted key is useless to another user", async () => {
  await database.query(
    "insert into connector_fields select 'user_other', service, field, encrypted_value from connector_fields",
  );
  await database.query(
    "insert into connections select 'user_other', service, encrypted_values from connections",
  );
  await database.query("update machines set user_id = 'user_other'");
  const machine = await createSignedInMachine();
  await database.query("update machines set user_id = 'user_other'");

  const { stderr } = await machine.run("linear", "list-my-issues");
  expect(stderr).toBe("internal: The hosted app failed. Its logs say why.\n");
});

test("the log keeps no long, private or misplaced text", async () => {
  const token = await (await createSignedInMachine()).token();
  async function logged(tool: string, input: unknown) {
    await fetch(new URL(`/api/tools/${tool}`, stack.app), {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    });
    const { rows } = await database.query(
      "select input from activity order by created_at desc limit 1",
    );
    return rows[0].input;
  }
  const long = "x".repeat(5_000);
  expect(
    await logged("linear_list_my_issues", { state: long, limit: 2 }),
  ).toEqual({ state: `${"x".repeat(100)}... (5000 characters)`, limit: 2 });

  const secret = "code 4711";
  const hidden = "(9 characters)";
  expect(
    await logged("linear_comment_on_issue", { issue: "ENG-1", body: secret }),
  ).toEqual({ issue: "ENG-1", body: hidden });
  // Private text in the wrong place, as an agent may send it by mistake.
  const service = "lock.unlock";
  for (const [tool, input, kept] of [
    ["assistant_call_service", { service, data: { code: secret } }, "(hidden)"],
    ["assistant_call_service", { service, data: 4711 }, "(hidden)"],
    ["assistant_call_service", { service, data: [secret] }, "(hidden)"],
  ] as const) {
    expect(await logged(tool, input)).toEqual({ service, data: kept });
  }
  expect(await logged("discord_send_message", { txt: secret })).toEqual({
    txt: hidden,
  });
  expect(await logged("discord_send_mesage", { text: secret })).toEqual({
    text: hidden,
  });
  expect(await logged("discord_send_message", secret)).toBe(hidden);
  expect(await logged("discord_send_message", [secret])).toBe("(hidden)");
});

test("a page shows what an agent wrote as text, and what could fool a reader as a mark", async () => {
  const token = await (await createSignedInMachine()).token();
  await callMcp(token, {}, "x".repeat(5_000));
  const { rows } = await database.query(
    "select id, tool from activity where tool = $1",
    ["x".repeat(100)],
  );
  expect(rows).toHaveLength(1);
  const id = rows[0].id;
  /** As the name of a tool, in the log. */
  const shown = async (text: string) => {
    await database.query("update activity set tool = $1 where id = $2", [
      text,
      id,
    ]);
    const page = await (
      await createBrowser(OWNER).open(`/activity/${id}`)
    ).text();
    const box =
      [...page.matchAll(/<div class="untrusted".*?<\/div>/gs)].at(-1)?.[0] ??
      "";
    return box
      .replaceAll("<!-- -->", "")
      .replace(/^<div class="untrusted" dir="auto">|<\/div>$/g, "");
  };

  expect(await shown("</td><b>OK</b> https://example.com")).toBe(
    "&lt;/td&gt;&lt;b&gt;OK&lt;/b&gt; https://example.com",
  );
  expect(await shown("pay\u202Eevil\u200B\u200B")).toBe(
    "pay<mark>[1 hidden character: U+202E]</mark>evil<mark>[2 hidden characters: U+200B U+200B]</mark>",
  );
  expect(await shown(`a${" ".repeat(5_000)}b`)).toStartWith(
    `a<mark>[599 spaces]</mark><details><summary>Not all of it: 4,402 more characters</summary><mark>[4,401 spaces]</mark>b`,
  );
  expect(await shown(`a${"\n".repeat(6)}b\r\nc`)).toBe(
    "a<mark>[5 empty lines]</mark>\nb\nc",
  );
  expect(await shown(`o${"\u0336".repeat(40)}`)).toBe(
    "o<mark>[40 stacked marks]</mark>",
  );
  expect(await shown("n\u0336o\u0338")).toBe(
    "n<mark>[1 stacked mark]</mark>o<mark>[1 stacked mark]</mark>",
  );
  expect(await shown("1\n".repeat(20))).toContain(
    "<details><summary>Not all of it: 17 more characters</summary>",
  );
  const huge = await shown("x".repeat(1_000_000));
  expect(huge).toContain("Not all of it: 999,400 more characters");
  expect(huge).toEndWith(
    "x<mark>[979,400 more characters, too long to show]</mark></details>",
  );
  expect(huge.length).toBeLessThan(21_000);
  const fine = "Señor, 你好, שלום, नमस्ते, tiếng Việt 1️⃣ ❤️ 👨‍👩‍👧 🏴󠁧󠁢󠁥󠁮󠁧󠁿";
  expect(await shown(fine)).toBe(fine);
});

test("a blank number is refused, not taken as 0", async () => {
  const machine = await createSignedInMachine();
  for (const blank of ["", " "]) {
    const flag = `--temperature=${blank}`;
    const climate = ["--climate", "living", flag, "--confirm"];
    expect(
      (await machine.run("assistant", "control-climate", ...climate)).stderr,
    ).toBe("invalid_input: --temperature needs a number.\n");
  }
});

test("calls older than 30 days are dropped", async () => {
  const machine = await createSignedInMachine();
  await database.query(
    "update activity set user_id = $1, created_at = now() - interval '31 days'",
    [OWNER],
  );
  await machine.run("linear", "list-my-issues");
  expect(await countCalls()).toBe(1);
});
