import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { hostname } from "node:os";
import { dirname } from "node:path";
import { machineNameOf } from "@agent-tools/internal";
import { Pool } from "pg";
import { codeIn, createClients, findForm, visible } from "./clients";
import { CLI_CLIENT_ID, OWNER } from "./fake-clerk";
import { type LocalStack, startLocalStack } from "./local-stack";

/** How a machine gets in: it asks, and the owner says yes on the page /device. */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;

beforeAll(async () => {
  stack = await startLocalStack();
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
}, 60_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  // With the agents: a machine that was connected without a pick is Unnamed's, and that agent's sign-in names the machine.
  await database.query(
    "truncate machine_requests, wrong_machine_codes, agents, machines cascade",
  );
});

const owner = () => clients.createBrowser(OWNER);
const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const count = async (table: string): Promise<number> =>
  (await database.query(`select count(*)::int as n from ${table}`)).rows[0].n;

/** Lets time pass for every request that was made. */
const wait = (minutes: number) =>
  database.query(
    "update machine_requests set created_at = created_at - $1::interval",
    [`${minutes} minutes`],
  );

const post = (body: unknown, headers: Record<string, string> = {}) =>
  fetch(`${stack.app}/api/machines`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

/** Asks as the CLI does, from an address that Vercel would name. */
async function ask({
  address = "203.0.113.1",
  ...machine
}: Record<string, unknown> = {}) {
  const token = `atm_${randomBytes(32).toString("base64url")}`;
  const response = await post(
    { tokenHash: hashOf(token), name: "laptop", system: "linux", ...machine },
    { "x-real-ip": String(address) },
  );
  const answer = await response.text();
  const code: string = response.ok ? JSON.parse(answer).code : "";
  return { token, code, answer, status: response.status };
}

const checkAnswer = (token: string) =>
  fetch(`${stack.app}/api/machines`, {
    headers: { authorization: `Bearer ${token}` },
  });
const answerFor = async (token: string): Promise<string> =>
  (await (await checkAnswer(token)).json()).answer;

/** Everything the hosted app saved about machines. */
async function saved(): Promise<string> {
  const tables = ["machine_requests", "machines", "activity"];
  const rows = await Promise.all(
    tables.map((table) => database.query(`select * from ${table}`)),
  );
  return JSON.stringify(rows.map((each) => each.rows));
}

test("a machine gets in with a token of its own, and nobody else ever sees it", async () => {
  const machine = await clients.createMachine();
  let [code, page, connectedAt] = ["", "", 0];
  const login = await machine.login(async (shown) => {
    code = shown;
    page = await clients.connectMachine(code);
    connectedAt = Date.now();
  });
  // It asks often enough to notice at once.
  expect(Date.now() - connectedAt).toBeLessThan(5_000);

  expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}-[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
  expect(login).toEqual({
    exitCode: 0,
    stderr: "",
    stdout: `Open ${stack.app}/device?user_code=${code}
Check that the page shows this code: ${code}
The page asks what this sign-in counts as: "Unnamed", or "Count it as me".
Waiting for you to connect this machine...
Signed in as ${hostname()}.
A call from here counts as you, with no limits.
`,
  });
  expect(page).toContain("<h1>Connected, as you</h1>");
  expect((await machine.run("--help")).exitCode).toBe(0);

  const token = await machine.token();
  expect(token).toMatch(/^atm_[\w-]{43}$/);
  expect(await saved()).toContain(hashOf(token));
  for (const place of [await saved(), stack.log(), page, login.stdout]) {
    expect(place).not.toContain(token);
  }
  expect(stack.log()).not.toContain(code);
  expect(await readdir(dirname(machine.loginFile))).toEqual(["login.json"]);
  const { rows } = await database.query("select name from machines");
  expect(rows).toEqual([{ name: machineNameOf(hostname()) }]);
}, 20_000);

test("neither the code nor any answer gives a stranger something to use", async () => {
  const { token, code, answer } = await ask();
  // Not the request's ID either, which leads the owner past the comparison.
  expect(JSON.parse(answer)).toEqual({ code });
  for (const guess of [code, hashOf(token), "atm_", undefined]) {
    const response = await fetch(`${stack.app}/api/machines`, {
      headers: guess ? { authorization: `Bearer ${guess}` } : {},
    });
    expect([guess, response.status, await response.text()]).toEqual(
      guess === "atm_"
        ? [guess, 200, '{"answer":"expired"}']
        : [guess, 401, "Signed out"],
    );
  }

  await clients.connectMachine(code);
  const response = await checkAnswer(token);
  expect(await response.text()).toBe('{"answer":"connected"}');
});

test("a code from a link is only shown, until the owner says that it matches", async () => {
  const { token, code } = await ask({ name: "Somebody's laptop" });
  const link = `/device?user_code=${code.toLowerCase().replace("-", "")}`;
  const page = visible(await (await owner().open(link)).text());
  expect(page).toContain("<h1>Does this match your machine?</h1>");
  expect(page).toContain(code);
  expect(page).not.toContain("Somebody's laptop");
  expect(page).not.toContain('value="connected"');

  const matches = await owner().submit(link, 'name="matches"', {
    matches: "yes",
  });
  const question = matches.response.headers.get("location") ?? "";
  expect(question).toMatch(/^\/device\?request=[0-9a-f-]{36}$/);
  const asked = visible(await (await owner().open(question)).text());
  expect(asked).toContain("<h1>Connect Agent Tools CLI?</h1>");
  expect(asked).toContain("Somebody's laptop");
  expect(asked).toContain("Linux");
  expect(asked).toContain("Less than a minute ago");
  expect(asked).toContain(code);
  await wait(3);
  expect(await (await owner().open(question)).text()).toContain(
    "3 minutes ago",
  );
  // None of that was a yes.
  expect(await answerFor(token)).toBe("waiting");

  const noMatch = await owner().submit(link, 'name="matches"', {
    matches: "no",
  });
  const outcome = noMatch.response.headers.get("location") ?? "";
  expect(await (await owner().open(outcome)).text()).toContain(
    "<h1>Nothing was connected</h1>",
  );
  expect(await answerFor(token)).toBe("denied");
  expect(await count("machines")).toBe(0);
});

test("a link for Home Connection leads on to it, with the new machine", async () => {
  const LEADS_ON = "Go on to Home Connection";
  /** Connects a machine from its link. Returns the page after that. */
  async function follow(query: string, answer = "connected") {
    const browser = owner();
    const { code } = await ask({ name: "box" });
    const link = `/device?user_code=${code}${query}`;
    const question = await browser.submit(link, 'name="matches"', {
      matches: "yes",
    });
    const asked = question.response.headers.get("location") ?? "";
    expect(await (await browser.open(asked)).text()).not.toContain(LEADS_ON);
    // "Count it as me", which the page offers second. For Home Connection there's nothing to pick.
    const { response } = await browser.submit(asked, 'name="answer"', {
      answer,
      as: "owner",
    });
    const outcome = response.headers.get("location") ?? "";
    return visible(await (await browser.open(outcome)).text());
  }
  for (const query of [
    "",
    "&for=",
    "&for=home-box",
    "&for=Home-Connection",
    "&for=//evil.example",
    "&for=home-connection&for=home-connection",
  ]) {
    const page = await follow(query);
    expect([query, page.includes("<h1>Connected, as you</h1>")]).toEqual([
      query,
      true,
    ]);
    expect([query, page.includes(LEADS_ON)]).toEqual([query, false]);
  }
  const denied = await follow("&for=home-connection", "denied");
  expect(denied).toContain("<h1>Nothing was connected</h1>");
  expect(denied).not.toContain(LEADS_ON);

  const page = await follow("&for=home-connection");
  expect(page).toContain(LEADS_ON);
  const { rows } = await database.query(
    "select id from machines order by created_at desc limit 1",
  );
  expect(page).toContain(`href="/home-connection?machine=${rows[0].id}"`);
});

test.each([
  [
    "denies",
    (code: string) => clients.answerMachine(code, "denied"),
    "signed_out: You chose not to connect this machine.\n",
  ],
  [
    "lets expire",
    () => wait(11),
    "signed_out: The code expired. Run: agent-tools login\n",
  ],
] as const)(
  "a machine that the owner %s stays as it was",
  async (_, answer, stderr) => {
    const machine = await clients.createMachine();
    expect(await machine.login(answer)).toMatchObject({ exitCode: 1, stderr });
    expect(await readdir(dirname(machine.loginFile))).toEqual([]);

    // One that was signed in keeps that.
    await machine.login();
    const before = await machine.token();
    expect((await machine.login(answer)).stderr).toBe(stderr);
    expect(await machine.token()).toBe(before);
    expect((await machine.run("--help")).exitCode).toBe(0);
    expect(await readdir(dirname(machine.loginFile))).toEqual(["login.json"]);
  },
  20_000,
);

test("each request is answered once, whoever presses, and however often", async () => {
  const { token, code } = await ask();
  const [first, second] = [owner(), owner()];
  const question = await clients.enterCode(code, first);
  expect(await clients.enterCode(code, second)).toBe(question);
  const form = findForm(
    await (await first.open(question)).text(),
    'name="answer"',
  );
  const press = (
    answer: string,
    browser = first,
    init: { headers?: Record<string, string> } = {},
  ) => {
    const body = new FormData();
    for (const [name, value] of form.hidden) body.append(name, value);
    body.append("answer", answer);
    body.append("as", "owner");
    return browser.open(question, { method: "POST", body, ...init });
  };
  const presses = await Promise.all(
    Array.from({ length: 12 }, (_, turn) =>
      press("connected", turn % 2 ? first : second),
    ),
  );
  expect(new Set(presses.map(({ status }) => status))).toEqual(new Set([303]));
  expect(await count("machines")).toBe(1);

  // Too late to change that here. Revoking is on the Machines page.
  await press("denied");
  expect(await answerFor(token)).toBe("connected");
  // The code still finds it, and only says what became of it.
  const again = await clients.enterCode(code);
  expect(await (await first.open(again)).text()).toContain(
    "<h1>Connected, as you</h1>",
  );

  const other = await ask();
  await clients.answerMachine(other.code, "denied");
  form.hidden.splice(
    form.hidden.findIndex(([name]) => name === "id"),
    1,
    ["id", (await clients.enterCode(other.code)).slice(-36)],
  );
  await press("connected");
  expect(await answerFor(other.token)).toBe("denied");
  expect(await count("machines")).toBe(1);
});

test("an answer after ten minutes connects nothing, and the page says so", async () => {
  const { token, code } = await ask();
  const browser = owner();
  const question = await clients.enterCode(code, browser);
  const { hidden } = findForm(
    await (await browser.open(question)).text(),
    'name="answer"',
  );
  await wait(9.9);
  expect(await answerFor(token)).toBe("waiting");
  await wait(0.2);
  expect(await answerFor(token)).toBe("expired");

  const body = new FormData();
  for (const [name, value] of hidden) body.append(name, value);
  body.append("answer", "connected");
  await browser.open(question, { method: "POST", body });
  expect(await count("machines")).toBe(0);
  for (const address of [question, await clients.enterCode(code)]) {
    const page = visible(await (await browser.open(address)).text());
    expect(page).toContain("This code expired. Run the command again.");
    expect(page).not.toContain('value="connected"');
  }
  await wait(10);
  await ask();
  expect(await (await browser.open(question)).text()).toContain(
    "This code is too old. Run the command again, unless your machine is connected.",
  );
});

test("nobody but the owner can answer, and no other site can do it for them", async () => {
  const { token, code } = await ask();
  const browser = owner();
  const linked = `/device?user_code=${code}`;
  const question = await clients.enterCode(code, browser);
  const formsOn = async (path: string, marker: string) => {
    const page = await browser.open(path);
    expect(page.headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
    return findForm(await page.text(), marker).hidden;
  };
  const presses = [
    [linked, await formsOn(linked, 'name="matches"'), ["matches", "no"]],
    [question, await formsOn(question, 'name="answer"'), ["answer", "denied"]],
    [
      question,
      await formsOn(question, 'name="answer"'),
      ["answer", "connected"],
    ],
  ] as const;
  const send = (
    [path, hidden, [name, value]]: (typeof presses)[number],
    who: ReturnType<typeof owner>,
    headers?: Record<string, string>,
  ) => {
    const body = new FormData();
    for (const field of hidden) body.append(...field);
    body.append(name, value);
    return who.open(path, { method: "POST", body, headers });
  };

  const site = "https://home.example.com";
  const others = {
    nobody: () => clients.createBrowser(),
    "another user": () => clients.createBrowser("user_stranger"),
    "the owner's session of another of our sites": () =>
      clients.createBrowser(OWNER, site),
    "the owner's session that names no site": () =>
      clients.createBrowser(OWNER, null),
  };
  for (const [who, visit] of Object.entries(others)) {
    for (const path of [linked, question]) {
      const page = await (await visit().open(path)).text();
      expect([who, page.includes("laptop")]).toEqual([who, false]);
      expect([who, page.includes("<form")]).toEqual([who, false]);
    }
    for (const press of presses) await send(press, visit());
    expect([who, await answerFor(token)]).toEqual([who, "waiting"]);
  }

  // Our own domain, so the browser sends the owner's cookies along.
  for (const origin of [site, "null", "https://evil.example"]) {
    for (const press of presses) await send(press, owner(), { origin });
    expect([origin, await answerFor(token)]).toEqual([origin, "waiting"]);
  }
  // Nor does opening an address.
  for (const query of ["answer=connected", "matches=yes"]) {
    await owner().open(`${question}&${query}`);
    await owner().open(`${linked}&${query}`);
  }
  expect(await answerFor(token)).toBe("waiting");
  expect(await count("machines")).toBe(0);

  // The very same form works for the owner.
  await send(presses[2], owner());
  expect(await answerFor(token)).toBe("connected");
});

test.each(["jwt", "opaque"] as const)(
  "nothing that Clerk issues can add a machine: %s",
  async (format) => {
    const { issueToken, sessionCookies } = stack.clerk;
    const tokens = [
      issueToken(CLI_CLIENT_ID, OWNER, { format }),
      issueToken("an-agent", OWNER, { format }),
      sessionCookies(OWNER)[0]?.replace("__session=", "") ?? "",
    ];
    for (const token of tokens) {
      const headers = { authorization: `Bearer ${token}` };
      // As a CLI up to v29 asked for its own token.
      const old = await post({ name: "laptop", system: "linux" }, headers);
      expect(old.status).toBe(400);
      expect((await checkAnswer(token)).status).toBe(401);
    }
    expect(await count("machines")).toBe(0);
    expect(await count("machine_requests")).toBe(0);
  },
);

test("strangers who ask all the time can't push the owner's request out", async () => {
  const mine = await ask({ address: "198.51.100.7" });
  // All of these are one network: an IPv6 customer often gets this much.
  const theirs: Awaited<ReturnType<typeof ask>>[] = [];
  for (let i = 0; i < 12; i++) {
    const address = `2001:db8:77:${i.toString(16)}::${i + 1}`;
    theirs.push(await ask({ address }));
  }
  expect(await count("machine_requests")).toBe(11);
  expect(await answerFor(mine.token)).toBe("waiting");
  const answers = await Promise.all(
    theirs.map(({ token }) => answerFor(token)),
  );
  // Only their own oldest ones went.
  expect(answers).toEqual([
    "expired",
    "expired",
    ...Array.from({ length: 10 }, () => "waiting"),
  ]);
  // The network next to it has a share of its own.
  await ask({ address: "2001:db8:78::1" });
  expect(await count("machine_requests")).toBe(12);

  // What nobody can do from one network, saved directly.
  await database.query(
    "insert into machine_requests (code, token_hash, name, system, network, created_at) select n, n, 'x', 'x', n, now() - interval '9 minutes' from generate_series(1, 10500) n",
  );
  await ask({ address: "192.0.2.1" });
  expect(await count("machine_requests")).toBe(10_000);
  expect(await answerFor(mine.token)).toBe("waiting");
  expect(await clients.connectMachine(mine.code)).toContain(
    "<h1>Connected, as you</h1>",
  );
  // It doesn't say where anybody is.
  expect(await saved()).not.toMatch(/198\.51|2001:db8/);
});

test("old requests are deleted when somebody asks, and once a day", async () => {
  const cleanUps = [() => ask(), () => stack.runDailyJobs()] as const;
  for (const cleanUp of cleanUps) {
    const { code } = await ask();
    await wait(21);
    await cleanUp();
    expect(await saved()).not.toContain(code);
  }
});

test("a machine's name and system are checked, and only ever shown as text", async () => {
  const bad = [
    { name: "" },
    { name: " " },
    { name: "x".repeat(101) },
    { name: "two\nlines" },
    { name: "back\u0008space" },
    { name: "turned \u202e around" },
    { name: "hidden\u200b" },
    { name: 7 },
    { system: "linux\u0000" },
    { system: undefined },
    { tokenHash: "x" },
    { tokenHash: "A".repeat(64) },
  ];
  for (const machine of bad) {
    const { status } = await ask(machine);
    expect([machine, status]).toEqual([machine, 400]);
  }
  for (const body of ["", "null", "[]", "{"]) {
    const response = await fetch(`${stack.app}/api/machines`, {
      method: "POST",
      body,
    });
    expect([body, response.status]).toEqual([body, 400]);
  }
  expect(await count("machine_requests")).toBe(0);

  const name = '<b onclick="x">Mike</b> Büro 電腦';
  const { code } = await ask({ name });
  const question = await clients.enterCode(code);
  const page = await (await owner().open(question)).text();
  expect(page).not.toContain("<b onclick");
  expect(visible(page)).toContain("&lt;b onclick=");
  expect(page).toContain("Büro 電腦");
});

test("the same token can't ask twice", async () => {
  const machine = { tokenHash: hashOf("atm_once") };
  expect((await ask(machine)).status).toBe(200);
  expect((await ask(machine)).status).toBe(400);
});

test("a code is found however it's typed, and trying many is stopped", async () => {
  const { code } = await ask();
  const spaced = ` ${code.toLowerCase().replace("-", " ")} `;
  for (const typed of [code, spaced, code.replace("-", "")]) {
    expect(await clients.enterCode(typed)).toStartWith("/device?request=");
  }
  const problemWith = async (typed: string) => {
    const { response } = await owner().submit("/device", 'name="code"', {
      code: typed,
    });
    const page = visible(await response.text());
    // It stays there, to be corrected.
    const letters = typed
      .toUpperCase()
      .replace(/[^B-Z]|[EIOUY]/g, "")
      .slice(0, 8);
    expect(page).toContain(`value="${letters}"`);
    return page.match(/<p[^>]* role="alert"><svg.*?<\/svg>(.*?)<\/p>/)?.[1];
  };
  // None of these can be a code, so they don't count as tries.
  for (const typed of ["BCDF", "AAAA-AAAA", "1234-5678", "<b>", `${code}B`]) {
    expect(await problemWith(typed)).toBe("Enter all 8 letters.");
  }
  const wrong = code === "BBBB-BBBB" ? "CCCC-CCCC" : "BBBB-BBBB";
  for (let i = 0; i < 10; i++) {
    expect(await problemWith(wrong)).toBe(
      "We don't know this code. Check it on your machine.",
    );
  }
  const stopped =
    "That's too many tries. Wait ten minutes, then run the command again for a new code.";
  expect(await problemWith(wrong)).toBe(stopped);
  expect(await problemWith(code)).toBe(stopped);
  await database.query(
    "update wrong_machine_codes set tried_at = tried_at - interval '10 minutes'",
  );
  expect(await clients.enterCode(code)).toStartWith("/device?request=");

  // The address can't make the page say anything else.
  const made = "/device?problem=<b>Call+me</b>&problem=toString";
  expect(await (await owner().open(made)).text()).not.toContain("alert");
});

test("when the database fails, the log has no code in it, and no hash", async () => {
  const { code } = await ask();
  await database.query("alter table machine_requests rename to gone");
  try {
    const token = "atm_unlucky";
    const failed = await ask({ tokenHash: hashOf(token) });
    expect(failed.status).toBe(500);
    await expect(clients.enterCode(code)).resolves.toBe("");
    expect(stack.log()).toContain("The database refused a query.");
    expect(stack.log()).not.toContain(code);
    expect(stack.log()).not.toContain(hashOf(token));
  } finally {
    await database.query("alter table gone rename to machine_requests");
  }
});

test("an answer that gets lost on the way costs nothing", async () => {
  const lost: (() => Response)[] = [
    () => new Response("Bad gateway", { status: 502 }),
    () => new Response('{"answer":'),
  ];
  let isAnswered = false;
  const bumpyRoad = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const answer = await fetch(new URL(pathname, stack.app), {
        method: request.method,
        headers: { authorization: request.headers.get("authorization") ?? "" },
        body: request.body,
      });
      const failure = isAnswered ? lost.shift() : undefined;
      const { status } = answer;
      return failure?.() ?? new Response(await answer.text(), { status });
    },
  });
  const machine = await clients.createMachine();
  const { exitCode, stderr } = await machine.login(
    async (code) => {
      await clients.connectMachine(code);
      isAnswered = true;
    },
    ["--app", bumpyRoad.url.origin],
  );
  await bumpyRoad.stop(true);
  expect([exitCode, stderr, lost]).toEqual([0, "", []]);
  expect(await count("machines")).toBe(1);
}, 20_000);

test("a CLI that's newer than the app says so", async () => {
  // What POST /api/machines answered before, without a token of Clerk's.
  const older = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => new Response("Signed out", { status: 401 }),
  });
  const machine = await clients.createMachine();
  const app = older.url.origin;
  const { exitCode, stderr } = await machine.run("login", "--app", app);
  await older.stop(true);
  expect([exitCode, stderr]).toEqual([
    1,
    "signed_out: This agent-tools is newer than the app. Try again later.\n",
  ]);
  expect(await readdir(dirname(machine.loginFile))).toEqual([]);
});

/** The real v27 and v28 were tried by hand. This is what they do, step by step. */
test("a CLI from before is told to get the new one", async () => {
  const { issuer } = await (await fetch(`${stack.app}/api/cli/sign-in`)).json();
  expect(issuer).toBe("https://tools.example.com/api/cli/sign-in");
  const { pathname } = new URL(issuer);
  const metadata = `/.well-known/oauth-authorization-server${pathname}`;
  const server = await (await fetch(`${stack.app}${metadata}`)).json();
  expect(server).toEqual({
    issuer,
    device_authorization_endpoint: issuer,
    token_endpoint: issuer,
  });
  const start = await fetch(`${stack.app}${pathname}`, { method: "POST" });
  expect([start.status, await start.json()]).toEqual([
    400,
    {
      error:
        "this agent-tools is too old. Make an install command at https://tools.example.com/machines and run it here",
    },
  ]);
  // An agent asks one level up, and finds Clerk there or nothing.
  const root = "/.well-known/oauth-authorization-server";
  expect((await fetch(`${stack.app}${root}`)).status).toBe(404);
});

test("the folder with the sign-ins is private even when it exists already", async () => {
  const machine = await clients.createMachine();
  const folder = dirname(machine.loginFile);
  const above = dirname(folder);
  await mkdir(folder, { recursive: true });
  await chmod(above, 0o755);
  await chmod(folder, 0o755);
  expect((await machine.login()).exitCode).toBe(0);
  expect((await stat(folder)).mode & 0o777).toBe(0o700);
  expect((await stat(above)).mode & 0o777).toBe(0o755);
}, 20_000);

test("a login file that can't be used is no reason for a riddle", async () => {
  const machine = await clients.createMachine();
  const run = () => machine.run("linear", "list-teams");
  await mkdir(dirname(machine.loginFile), { recursive: true });
  for (const text of [
    "",
    "{",
    `{"app":"${stack.app}","token":"atm_secr`,
    "7",
  ]) {
    await writeFile(machine.loginFile, text);
    expect(await run()).toEqual({
      exitCode: 1,
      stdout: "",
      stderr:
        "signed_out: This machine is signed out. Run: agent-tools login\n",
    });
  }
  // Signing in again puts a good one in its place.
  expect((await machine.login()).exitCode).toBe(0);
  expect((await machine.run("--help")).exitCode).toBe(0);

  await chmod(machine.loginFile, 0o000);
  expect(await run()).toMatchObject({
    exitCode: 1,
    stderr: `internal: Can't open ${machine.loginFile} (EACCES).\n`,
  });
}, 20_000);

test("a sign-in that can't be saved stops before anybody is asked", async () => {
  const machine = await clients.createSignedInMachine();
  const before = await readFile(machine.loginFile, "utf8");
  await database.query("delete from machine_requests");
  const folder = dirname(machine.loginFile);
  const says = (code: string) => ({
    exitCode: 1,
    stdout: "",
    stderr: `internal: Can't save a sign-in in ${folder} (${code}). Nothing has changed.\n`,
  });

  await rm(folder, { recursive: true });
  await writeFile(folder, "");
  expect(await machine.run("login", "--app", stack.app)).toMatchObject({
    exitCode: 1,
    stdout: "",
    stderr: expect.stringContaining(`Can't save a sign-in in ${folder}`),
  });
  await rm(folder);
  await mkdir(folder, { mode: 0o700 });
  await writeFile(machine.loginFile, before);

  // No file can grow, as on a full disk.
  const full = Bun.spawn(
    ["sh", "-c", 'trap "" XFSZ; ulimit -f 0; exec "$0" login', clients.cli],
    {
      env: { PATH: process.env.PATH, HOME: machine.home },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  expect({
    stdout: await new Response(full.stdout).text(),
    stderr: await new Response(full.stderr).text(),
    exitCode: await full.exited,
  }).toEqual(says("EFBIG"));

  expect(await count("machine_requests")).toBe(0);
  expect(await readdir(folder)).toEqual(["login.json"]);
  expect(await readFile(machine.loginFile, "utf8")).toBe(before);
  expect((await machine.run("--help")).exitCode).toBe(0);
}, 20_000);

test.each(["SIGINT", "SIGHUP"] as const)(
  "a sign-in that somebody stops leaves nothing behind: %s",
  async (signal) => {
    const machine = await clients.createMachine();
    const child = machine.start(["login", "--app", stack.app]);
    let stdout = "";
    for await (const chunk of child.stdout) {
      stdout += Buffer.from(chunk).toString();
      if (codeIn(stdout)) break;
    }
    // A closed terminal can say it more than once, also while the CLI stops.
    while (child.exitCode === null && child.signalCode === null) {
      child.kill(signal);
      await Bun.sleep(0);
    }
    expect(await child.exited).toBe(130);
    expect(await readdir(dirname(machine.loginFile))).toEqual([]);
  },
);
