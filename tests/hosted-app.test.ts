import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { catalog, connectors } from "@agent-tools/catalog";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Pool } from "pg";
import { CONNECTOR_CASES } from "./connector-cases";
import { CLI_CLIENT_ID, OWNER } from "./fake-clerk";
import { FAKE_KEY } from "./fake-linear";
import { startLocalStack } from "./local-stack";

const SIGNED_OUT =
  "signed_out: This machine is signed out. Run: agent-tools login\n";

let stack: Awaited<ReturnType<typeof startLocalStack>>;
let database: Pool;
/** The CLI as people get it: one compiled file. */
let cli: string;

beforeAll(async () => {
  stack = await startLocalStack();
  database = new Pool({ connectionString: stack.databaseUrl });
  cli = join(stack.folder, "agent-tools");
  const source = join(import.meta.dir, "../apps/cli/index.ts");
  await Bun.$`${process.execPath} build ${source} --compile --outfile ${cli}`.quiet();
}, 60_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

/** A machine of its own: a home folder and the real CLI, in its own process. */
async function createMachine() {
  const home = await mkdtemp(join(stack.folder, "machine-"));
  const start = (argv: string[], piped = "") =>
    Bun.spawn([cli, ...argv], {
      stdin: Buffer.from(piped),
      env: {
        PATH: process.env.PATH,
        HOME: home,
        NODE_EXTRA_CA_CERTS: stack.clerk.certificate,
      },
      stdout: "pipe",
      stderr: "pipe",
    });
  const finish = async (child: ReturnType<typeof start>) => ({
    exitCode: await child.exited,
    stderr: await new Response(child.stderr).text(),
  });

  async function run(argv: string[], piped?: string) {
    const child = start(argv, piped);
    const stdout = await new Response(child.stdout).text();
    return { stdout, ...(await finish(child)) };
  }

  return {
    loginFile: join(home, ".config/agent-tools/login.json"),
    run: (...argv: string[]) => run(argv),
    runWithInput: (piped: string, ...argv: string[]) => run(argv, piped),
    /** Runs `login` and answers Clerk's approval page once the code appears. */
    async login(answer: Parameters<typeof stack.clerk.decide>[1]) {
      const child = start(["login", "--app", stack.app]);
      let stdout = "";
      let isAnswered = false;
      for await (const chunk of child.stdout) {
        stdout += Buffer.from(chunk).toString();
        const code = stdout.match(/asks for a code: (\S+)\n/)?.[1];
        if (!code || isAnswered) continue;
        stack.clerk.decide(code, answer);
        isAnswered = true;
      }
      return { stdout, ...(await finish(child)) };
    },
    async token(): Promise<string> {
      return JSON.parse(await readFile(this.loginFile, "utf8")).token;
    },
  };
}

async function createSignedInMachine() {
  const machine = await createMachine();
  const { exitCode, stderr } = await machine.login({ approvedBy: OWNER });
  expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: "" });
  return machine;
}

/** A browser without JavaScript, signed in to Clerk as `userId`. */
function createBrowser(userId?: string) {
  const cookie = userId ? stack.clerk.sessionCookies(userId).join("; ") : "";
  const open = (path: string, init?: RequestInit) =>
    fetch(new URL(path, stack.app), {
      redirect: "manual",
      ...init,
      headers: { cookie, origin: stack.app, accept: "text/html" },
    });
  return {
    open,
    /** Fills in and sends the first form that contains `marker`. */
    async submit(path: string, marker: string, fields = {}) {
      const page = await (await open(path)).text();
      const forms = page.match(/<form.*?<\/form>/gs) ?? [];
      const form = forms.find((html) => html.includes(marker));
      if (!form) throw new Error(`No form with ${marker} on ${path}.`);
      const body = new FormData();
      for (const [input] of form.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) {
        const attribute = (name: string) =>
          input.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "";
        body.append(attribute("name"), attribute("value"));
      }
      for (const [name, value] of Object.entries(fields)) {
        body.append(name, String(value));
      }
      return { body, response: await open(path, { method: "POST", body }) };
    },
  };
}

const saveFields = (service: string, fields: Record<string, string>) =>
  createBrowser(OWNER).submit("/connectors", `value="${service}"`, fields);

const saveLinear = (fields: { apiKey?: string; defaultTeam?: string }) =>
  saveFields("linear", fields);

async function callMcp(
  token: string,
  input: Record<string, unknown>,
  name = "linear_list_my_issues",
) {
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/api/mcp", stack.app), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    }),
  );
  const { tools } = await client.listTools();
  const result = await client.callTool({ name, arguments: input });
  const [content] = result.content as { text: string }[];
  return { tools, isError: result.isError, text: content?.text ?? "" };
}

const countCalls = async (): Promise<number> =>
  (await database.query("select count(*)::int as n from activity")).rows[0].n;

test("sign in, call Linear through the hosted app, log it, revoke, refused", async () => {
  const machine = await createMachine();
  const listIssues = () =>
    machine.run("linear", "list-my-issues", "--limit", "2");

  expect((await listIssues()).stderr).toBe(SIGNED_OUT);

  const login = await machine.login({ approvedBy: OWNER });
  expect(login.stdout).toEndWith(`Signed in as ${hostname()}.\n`);

  // The machine keeps its own token and nothing else.
  const token = await machine.token();
  expect(JSON.parse(await readFile(machine.loginFile, "utf8"))).toEqual({
    app: stack.app,
    token: expect.stringMatching(/^atm_/),
  });
  expect((await stat(machine.loginFile)).mode & 0o777).toBe(0o600);

  expect((await listIssues()).stderr).toBe(
    "missing_key: No linear API key yet. Add it on the Connectors page.\n",
  );
  expect((await saveLinear({ apiKey: FAKE_KEY })).response.status).toBe(200);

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
  expect(mcp.tools).toHaveLength(catalog.length);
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
    "select user_id, tool, input, error_code from activity order by created_at",
  );
  const call = {
    user_id: OWNER,
    tool: "linear_list_my_issues",
    input: { limit: 2 },
  };
  expect(rows).toEqual([
    { ...call, error_code: "missing_key" },
    { ...call, error_code: null },
    { ...call, error_code: null },
  ]);
  const page = await (await createBrowser(OWNER).open("/activity")).text();
  expect(page).toContain("linear_list_my_issues");

  // Neither secret can be read out of the database.
  const { rows: stored } = await database.query(
    `select encrypted_value as value from connector_fields
     union all select token_hash from machines`,
  );
  expect(stored).toHaveLength(2);
  for (const { value } of stored) {
    expect(value).not.toContain(FAKE_KEY);
    expect(Buffer.from(value, "base64").toString()).not.toContain(FAKE_KEY);
    expect(value).not.toContain(token);
  }

  await createBrowser(OWNER).submit("/machines", ">Revoke<");
  expect(await listIssues()).toEqual({
    exitCode: 1,
    stdout: "",
    stderr: SIGNED_OUT,
  });
  await expect(callMcp(token, {})).rejects.toThrow("Signed out");
  expect(await countCalls()).toBe(3);
});

test("the CLI and MCP report bad input and a rejected key the same way", async () => {
  const machine = await createSignedInMachine();
  const token = await machine.token();
  await saveLinear({ apiKey: "wrong-key" });

  const badInput = await machine.run(
    "linear",
    "list-my-issues",
    "--limit",
    "0",
  );
  expect(badInput.stderr).toStartWith("invalid_input:");
  const rejected = await machine.run("linear", "list-my-issues");
  expect(rejected.stderr).toBe(
    "unauthorized: api.linear.app rejected the key.\n",
  );

  for (const [cli, input] of [
    [badInput, { limit: 0 }],
    [rejected, {}],
  ] as const) {
    const mcp = await callMcp(token, input);
    expect(mcp.isError).toBe(true);
    expect(`${mcp.text}\n`).toBe(cli.stderr);
  }
  await saveLinear({ apiKey: FAKE_KEY });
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

test.each(CONNECTOR_CASES)(
  "every $service tool gives the CLI and MCP the same answer",
  async ({ service, fields, secrets, privateText = [], calls }) => {
    const connector = connectors.find((each) => each.service === service);
    const names = connector?.tools.map(({ name }) => name);
    expect(Object.keys(calls).toSorted()).toEqual(names?.toSorted() ?? []);

    const machine = await createSignedInMachine();
    const token = await machine.token();
    await saveFields(service, fields);
    const seen: string[] = [];

    for (const [name, input] of Object.entries(calls)) {
      const [, ...action] = name.split("_");
      const flags = Object.entries(input).flatMap(([key, value]) => {
        const flag = `--${key.replace(/[A-Z]/g, (x) => `-${x.toLowerCase()}`)}`;
        return value === true ? [flag] : [flag, String(value)];
      });
      const command = [service, action.join("-"), ...flags];
      const isRead =
        connector?.tools.find((tool) => tool.name === name)?.effect === "read";
      if (!isRead) {
        const refused = await machine.run(...command);
        expect(refused.stderr).toStartWith("confirmation_required:");
        const { text } = await callMcp(token, input, name);
        expect(`${text}\n`).toBe(refused.stderr);
        command.push("--confirm");
      }
      const viaCli = await machine.run(...command);
      expect({ name, stderr: viaCli.stderr }).toEqual({ name, stderr: "" });
      const confirmed = isRead ? input : { ...input, confirm: true };
      const viaMcp = await callMcp(token, confirmed, name);
      expect(viaMcp.isError).toBe(false);
      const [fromMcp, fromCli] = [viaMcp.text, viaCli.stdout].map((text) =>
        JSON.parse(text),
      );
      // A change happens twice, so only its shape is the same.
      if (isRead) expect(fromMcp).toEqual(fromCli);
      else expect(Object.keys(fromMcp)).toEqual(Object.keys(fromCli));
      seen.push(viaCli.stdout);
    }

    const { stdout } = await machine.run("status");
    const statuses: { service: string }[] = JSON.parse(stdout);
    expect(statuses.find((each) => each.service === service)).toMatchObject({
      status: { ok: true },
    });

    const page = await createBrowser(OWNER).open("/connectors");
    seen.push(stdout, await page.text());
    const { rows } = await database.query(
      "select activity::text as row from activity union all select connector_fields::text from connector_fields",
    );
    const stored = rows.map(({ row }) => row).join("\n");
    for (const text of privateText) expect(stored).not.toContain(text);
    seen.push(stored);
    for (const secret of secrets) expect(seen.join("\n")).not.toContain(secret);
  },
);

test("a connector's settings are shown, its secrets never, and both are checked", async () => {
  const machine = await createSignedInMachine();
  const openPage = async () =>
    (await createBrowser(OWNER).open("/connectors")).text();
  const status = async () => {
    const { stdout, exitCode } = await machine.run("status");
    return { exitCode, ...JSON.parse(stdout)[0] };
  };

  // An empty secret keeps the saved one.
  await saveLinear({ defaultTeam: "OPS" });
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
  expect(page).toContain("Working. ");
  expect(page).not.toContain(FAKE_KEY);

  const { stdout } = await machine.run("linear", "list-issues");
  expect(JSON.parse(stdout).issues).toMatchObject([{ identifier: "OPS-1" }]);

  await saveLinear({ defaultTeam: "NOPE" });
  expect(await status()).toMatchObject({
    exitCode: 1,
    status: { ok: false, error: { code: "not_found" } },
  });
  expect(await openPage()).toContain("Not working. ");

  // An empty setting removes it.
  await saveLinear({ defaultTeam: "" });
  expect((await status()).status.output.defaultTeam).toBeNull();
});

test.each([
  ["denied", "signed_out: Sign-in was denied.\n"],
  ["expired", "signed_out: The code expired. Run: agent-tools login\n"],
  [
    { approvedBy: "user_stranger" },
    "signed_out: That account can't use this app.\n",
  ],
] as const)(
  "a sign-in that is %p leaves the machine signed out",
  async (answer, stderr) => {
    const machine = await createMachine();
    expect(await machine.login(answer)).toMatchObject({ exitCode: 1, stderr });
    expect(await Bun.file(machine.loginFile).exists()).toBe(false);
  },
);

test.each(["jwt", "opaque"] as const)(
  "only a token from the CLI's own sign-in can add a machine: %s",
  async (format) => {
    const statusFor = async (token: string) => {
      const response = await fetch(`${stack.app}/api/machines`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: "agent", system: "linux" }),
      });
      return response.status;
    };
    const { issueToken } = stack.clerk;
    const good = issueToken(CLI_CLIENT_ID, OWNER, format);

    expect(await statusFor(good)).toBe(200);
    expect(await statusFor(`${good.slice(0, -4)}AAAA`)).toBe(401);
    expect(await statusFor(issueToken("an-agent", OWNER, format))).toBe(401);
    expect(
      await statusFor(issueToken(CLI_CLIENT_ID, "user_stranger", format)),
    ).toBe(401);
  },
);

test("a browser session can't add a machine or call a tool", async () => {
  const [session] = stack.clerk.sessionCookies(OWNER);
  const headers = {
    cookie: session ?? "",
    authorization: `Bearer ${session?.replace("__session=", "")}`,
  };
  for (const path of ["/api/machines", "/api/tools/linear_list_my_issues"]) {
    const response = await fetch(`${stack.app}${path}`, {
      method: "POST",
      headers,
      body: "{}",
    });
    expect(response.status).toBe(401);
  }
});

test.each(["/connectors", "/machines", "/activity"])(
  "%s is only for the owner",
  async (path) => {
    const signedOut = await createBrowser().open(path);
    expect(signedOut.headers.get("location")).toContain("/sign-in");

    const stranger = await createBrowser("user_stranger").open(path);
    expect(stranger.headers.get("location")).toBe("/not-allowed");
  },
);

test("a stranger can't revoke by replaying the owner's form", async () => {
  const machine = await createSignedInMachine();
  const owner = createBrowser(OWNER);
  const { body } = await owner.submit("/machines", ">Revoke<");
  const again = await createSignedInMachine();
  const { rows } = await database.query(
    "select id from machines where revoked_at is null order by created_at desc limit 1",
  );
  body.set("id", rows[0].id);

  const stranger = createBrowser("user_stranger");
  await stranger.open("/machines", { method: "POST", body });

  expect((await machine.run("--help")).stderr).toBe(SIGNED_OUT);
  expect((await again.run("--help")).exitCode).toBe(0);
});

test("an encrypted key is useless to another user", async () => {
  await database.query(
    "insert into connector_fields select 'user_other', service, field, encrypted_value from connector_fields",
  );
  await database.query("update machines set user_id = 'user_other'");
  const machine = await createSignedInMachine();
  await database.query("update machines set user_id = 'user_other'");

  const { stderr } = await machine.run("linear", "list-my-issues");
  expect(stderr).toBe("internal: The hosted app failed. Its logs say why.\n");
});

test("long text and files are not kept in the log", async () => {
  const machine = await createSignedInMachine();
  await fetch(new URL("/api/tools/linear_list_my_issues", stack.app), {
    method: "POST",
    headers: { authorization: `Bearer ${await machine.token()}` },
    body: JSON.stringify({ note: "x".repeat(5_000), limit: 2 }),
  });
  const { rows } = await database.query(
    "select input from activity order by created_at desc limit 1",
  );
  expect(rows[0].input).toEqual({
    note: `${"x".repeat(100)}... (5000 characters)`,
    limit: 2,
  });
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
