import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { createAgents } from "./agent";
import { MCP_ADDRESS } from "./agent-client";
import { createClients, findForm, machinePage, visible } from "./clients";
import { OWNER, type SessionOptions } from "./fake-clerk";
import { approve, LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

/**
 * Clerk can sign somebody else in as the owner: a person, or an agent. Their
 * session has the owner's ID and is made for this site, and only a mark in it
 * says that it isn't the owner's own.
 */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let addAgent: Awaited<ReturnType<typeof createAgents>>;

beforeAll(async () => {
  const apps = { linear: LINEAR_APP };
  stack = await startLocalStack(apps);
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  addAgent = await createAgents(stack, database, apps);
  await clients.connectLinear(clients.createBrowser(OWNER));
}, 60_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

type Browser = ReturnType<typeof clients.createBrowser>;

const owner = () => clients.createBrowser(OWNER);

/** As Clerk's docs show them. */
const PERSON = {
  iss: "https://dashboard.clerk.com",
  sid: "sess_456",
  sub: "user_456",
};
const AGENT = { id: "agent_123", tsk: "agent_task_123" };

const POSERS: Record<string, SessionOptions> = {
  "a person signed in as the owner": { claims: { v: 2, act: PERSON } },
  "an agent signed in as the owner": { claims: { v: 2, agt: AGENT } },
};

/** Whatever is in a mark, it's there. Clerk's own package takes most of these for none. */
const ODD_MARKS: [string, SessionOptions][] = ["act", "agt"].flatMap((mark) =>
  [null, "", false, 0, {}, [], "somebody"].map(
    (value): [string, SessionOptions] => [
      `${mark}: ${JSON.stringify(value)}`,
      { claims: { v: 2, [mark]: value } },
    ],
  ),
);
const EVERY_POSER = [
  ...Object.entries(POSERS),
  ["a person, in Clerk's older token", { claims: { act: PERSON } }],
  ["an agent, in Clerk's older token", { claims: { agt: AGENT } }],
  [
    "an agent, as Clerk marks it in the browser",
    { claims: { v: 2, act: { sub: "agent_123", type: "agent" } } },
  ],
  ...ODD_MARKS,
] satisfies [string, SessionOptions][];

/** Goes where a browser would be sent, and says where it was. */
async function follow(browser: Browser, address: string) {
  const path = [address];
  let response = await browser.open(address);
  while (response.headers.has("location") && path.length < 6) {
    const next = new URL(response.headers.get("location") ?? "", stack.app);
    path.push(
      next.origin === stack.app ? next.pathname + next.search : next.href,
    );
    response = await browser.open(path.at(-1) ?? "");
  }
  return { path, status: response.status, page: await response.text() };
}

test.each(EVERY_POSER)("no page opens for %s", async (_, session) => {
  const browser = clients.createBrowser(OWNER, undefined, session);
  const { path, status, page } = await follow(browser, "/machines");
  expect([path, status]).toEqual([["/machines", "/not-allowed"], 200]);
  expect(page).toContain("<h1>This sign-in can&#x27;t use Agent Tools</h1>");
  expect(page).toContain(">Sign out<");
  // It isn't theirs to manage, and there's no need to say whose it is.
  expect(page).not.toContain(">Manage account<");
  expect(visible(page)).not.toContain("user_owner");
});

test.each(Object.entries(POSERS))(
  "%s is never sent in circles, whatever site the session is for",
  async (_, session) => {
    const signInPage = stack.clerk.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL;
    const sites = [
      null,
      new URL(signInPage).origin,
      "https://home.example.com",
    ];
    for (const site of sites) {
      const visit = () => clients.createBrowser(OWNER, site, session);
      for (const address of ["/machines", "/machines?renewed=1"]) {
        const { path, status } = await follow(visit(), address);
        expect([path, status]).toEqual([[address, "/not-allowed"], 200]);
      }
      expect(await typeCode(visit(), "BCDF-GHJK")).toBe("/not-allowed");
    }
  },
);

/**
 * It can't have a mark, whoever got it. Clerk's package takes it for no session
 * at all, and this says so if an update changes that.
 */
test("a token that Clerk made for another service isn't a sign-in", async () => {
  const [cookie = ""] = stack.clerk.sessionCookies(OWNER, undefined, {
    isFromTemplate: true,
  });
  const authorization = `Bearer ${cookie.replace("__session=", "")}`;
  const ways: Record<string, string>[] = [
    { cookie: `${cookie}; __client_uat=1` },
    { authorization },
  ];
  for (const headers of ways) {
    const nobody = clients.createBrowser();
    const answer = await nobody.open("/machines", { headers });
    expect(answer.headers.get("location")).toContain("/sign-in");
  }
  // The same way in works for a session. So it's the token that's refused.
  const [own = ""] = stack.clerk.sessionCookies(OWNER);
  const { status } = await clients.createBrowser().open("/machines", {
    headers: { authorization: `Bearer ${own.replace("__session=", "")}` },
  });
  expect(status).toBe(200);
});

/** Presses a button with what's on the owner's own page. Returns where it leads. */
async function press(
  browser: Browser,
  path: string,
  markers: string[],
  fields: Record<string, string> = {},
) {
  const page = await (await owner().open(path)).text();
  const body = new FormData();
  for (const field of findForm(page, ...markers).hidden) body.append(...field);
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  const response = await browser.open(path, { method: "POST", body });
  return response.headers.get("location");
}

const typeCode = (browser: Browser, code: string) =>
  press(browser, "/device", ['name="code"'], { code });

const statusOf = async (id: string) =>
  (await database.query("select status from approvals where id = $1", [id]))
    .rows[0].status;

/** A machine that asks to be connected, as the CLI does. */
async function askForMachine() {
  const token = `atm_${randomBytes(32).toString("base64url")}`;
  const asked = await fetch(`${stack.app}/api/machines`, {
    method: "POST",
    body: JSON.stringify({
      tokenHash: createHash("sha256").update(token).digest("hex"),
      name: "laptop",
      system: "linux",
    }),
  });
  const { code } = await asked.json();
  const answer = async () => {
    const headers = { authorization: `Bearer ${token}` };
    const response = await fetch(`${stack.app}/api/machines`, { headers });
    return (await response.json()).answer;
  };
  return { code, answer };
}

const visitAs = (session: SessionOptions) =>
  clients.createBrowser(OWNER, undefined, session);

test("Approvals streams a loading state before reading the owner's requests", async () => {
  const agent = await addAgent(["linear"]);
  const privateText = "Only the owner can see this pending comment";
  const id = await agent.ask("linear_comment_on_issue", {
    issue: "ENG-18",
    body: privateText,
  });
  const slow = await database.connect();
  const signal = AbortSignal.timeout(5_000);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    await slow.query("begin");
    // The page and the sidebar both read this table. Neither read should hold up the shell.
    await slow.query("lock table approvals in access exclusive mode");
    for (const browser of [
      clients.createBrowser(),
      clients.createBrowser("user_stranger"),
      ...Object.values(POSERS).map(visitAs),
    ]) {
      const refused = await browser.open("/approvals", { signal });
      expect(refused.status).toBe(307);
      expect(refused.headers.get("location")).toMatch(/sign-in|not-allowed/);
      const body = await refused.text();
      expect(body).not.toContain(privateText);
      expect(body).not.toContain("<div data-page-loading");
    }
    const response = await owner().open("/approvals", { signal });
    expect(response.status).toBe(200);
    reader = response.body?.getReader();
    if (!reader) throw new Error("Approvals did not send a response body");
    const decoder = new TextDecoder();
    let shell = "";
    while (!shell.includes("<div data-page-loading")) {
      const chunk = await reader.read();
      if (chunk.done) break;
      shell += decoder.decode(chunk.value, { stream: true });
    }
    expect(shell).toContain("<div data-page-loading");
    expect(shell).not.toContain(privateText);
    await slow.query("rollback");

    let page = shell;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      page += decoder.decode(chunk.value, { stream: true });
    }
    expect(page + decoder.decode()).toContain(privateText);
  } finally {
    await slow.query("rollback");
    slow.release();
    await reader?.cancel().catch(() => {});
    await press(owner(), `/approvals/${id}`, [">Deny<", id]);
  }
}, 15_000);

test.each(Object.entries(POSERS))(
  "%s can't press a button",
  async (_, session) => {
    const machine = await clients.createSignedInMachine();
    // With two sign-ins, the page has a button for all of them.
    await clients.createSignedInMachine();
    const here = machinePage();
    const guard = here.replace("/one?", "/one/guard?");
    for (const [path, button] of [
      [here, ">Revoke<"],
      [here, "Sign out everything on"],
      [guard, 'name="machine"'],
    ] as const) {
      const to = await press(visitAs(session), path, [button]);
      expect([button, to]).toEqual([button, "/not-allowed"]);
      // It's still signed in, and still counts as the owner.
      expect((await machine.run("--help")).exitCode).toBe(0);
      const page = await (await owner().open(here)).text();
      expect(page).toContain(">Revoke<");
    }
  },
);

test.each(Object.entries(POSERS))(
  "%s can't approve anything",
  async (_, session) => {
    const agent = await addAgent(["linear"]);
    const input = { issue: "ENG-18", body: "Not theirs to send" };
    const id = await agent.ask("linear_comment_on_issue", input);
    const page = `/approvals/${id}`;
    for (const button of [">Deny<", ">Always allow<", ">Approve<"]) {
      const to = await press(visitAs(session), page, [button, id]);
      expect([button, await statusOf(id)]).toEqual([button, "waiting"]);
      expect([button, to]).toEqual([button, "/not-allowed"]);
    }
    // The same press works for the owner.
    await press(owner(), page, [">Approve<", id]);
    expect(await statusOf(id)).not.toBe("waiting");
  },
);

test.each(Object.entries(POSERS))(
  "%s can't let a machine in",
  async (_, session) => {
    const { code, answer } = await askForMachine();
    expect(await typeCode(visitAs(session), code)).toBe("/not-allowed");
    // Nor by knowing where the question is.
    const question = await clients.enterCode(code, owner());
    const yes = { answer: "connected" };
    const to = await press(visitAs(session), question, ['name="answer"'], yes);
    expect(await answer()).toBe("waiting");
    expect(to).toBe("/not-allowed");
    await press(owner(), question, ['name="answer"'], yes);
    expect(await answer()).toBe("connected");
  },
);

test.each(Object.entries(POSERS))(
  "%s can't bring back what a service gave the owner",
  async (_, session) => {
    await database.query("delete from connections");
    const isConnected = async () =>
      (await database.query("select 1 from connections")).rows.length > 0;
    const browser = owner();
    const page = await clients.pressConnect(browser, "Linear");
    const { pathname, search } = approve(page);
    const back = await visitAs(session).open(pathname + search);
    expect(back.headers.get("location")).toBe("/not-allowed");
    expect(await isConnected()).toBe(false);
    // It wasn't used up, so it still works for the owner.
    await browser.open(pathname + search);
    expect(await isConnected()).toBe(true);
  },
);

/** An OAuth token has the same `act` when an app passed it on to another: https://www.rfc-editor.org/rfc/rfc8693#section-4.1 */
const PASSED_ON: ["jwt" | "opaque", Record<string, unknown>][] = [
  ["jwt", { act: { sub: "client_other" } }],
  ["jwt", { act: null }],
  ["jwt", { agt: AGENT }],
  ["jwt", { agt: {} }],
  ["opaque", { act: { sub: "client_other" } }],
];

test.each(PASSED_ON)(
  "an agent's token that somebody else uses doesn't get in: %s with %j",
  async (format, claims) => {
    const id = `client_${randomUUID()}`;
    stack.clerk.agents.addClient({ id });
    const ask = async (more: object) => {
      const token = stack.clerk.issueToken(id, OWNER, {
        ...{ format, audience: MCP_ADDRESS, ...more },
      });
      const { status } = await fetch(`${stack.app}/api/mcp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      return status;
    };
    expect(await ask({ claims })).toBe(401);
    const known = "select 1 from agents where client_id = $1";
    expect((await database.query(known, [id])).rows).toEqual([]);
    expect(await ask({})).toBe(200);
  },
);

test("only an owner session can check the live badge and page versions", async () => {
  for (const page of [
    "tasks",
    "approvals",
    "activity",
    "agents",
    "connectors",
    "machines",
    "home-connection",
    "specs",
    "notifications",
    "usage",
    "other",
  ]) {
    const path = `/freshness?page=${page}&userId=somebody-else`;
    for (const visitor of [
      clients.createBrowser(),
      clients.createBrowser("user_stranger"),
      visitAs({ claims: { exp: 1 } }),
      ...Object.values(POSERS).map((session) =>
        clients.createBrowser(OWNER, undefined, session),
      ),
    ]) {
      const response = await visitor.open(path);
      expect(response.ok).toBe(false);
      expect(await response.text()).not.toContain('"waiting":');
    }
    const read = async () => {
      const response = await owner().open(path);
      expect(response.headers.get("cache-control")).toContain("no-store");
      const snapshot = await response.json();
      expect(snapshot).toEqual({
        waiting: expect.any(Number),
        paused: expect.any(Boolean),
        checkedAt: expect.any(Number),
        version:
          page === "other" ? null : expect.stringMatching(/^[a-f0-9]{32}$/),
      });
      return snapshot;
    };
    const before = await read();
    expect((await read()).version).toEqual(before.version);
    if (page === "approvals") {
      const agent = await addAgent(["linear"]);
      const id = await agent.ask("linear_comment_on_issue", {
        issue: "ENG-18",
        body: "Synthetic pending comment",
      });
      const waiting = await read();
      expect(waiting.waiting).toBe(before.waiting + 1);
      expect(waiting.version).not.toBe(before.version);
      await press(owner(), `/approvals/${id}`, [">Deny<", id]);
      const decided = await read();
      expect(decided.waiting).toBe(before.waiting);
      expect(decided.version).not.toBe(before.version);
    }
    if (page === "tasks") {
      await database.query("insert into pauses (user_id) values ($1)", [
        "somebody-else",
      ]);
      expect((await read()).version).toEqual(before.version);
      await database.query("insert into pauses (user_id) values ($1)", [OWNER]);
      expect((await read()).version).not.toBe(before.version);
      await database.query("delete from pauses where user_id = any($1)", [
        [OWNER, "somebody-else"],
      ]);
      expect((await read()).version).toEqual(before.version);
    }
  }
});
