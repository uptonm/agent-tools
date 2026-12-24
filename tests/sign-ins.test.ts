import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ToolResult } from "@agent-tools/internal";
import type { Pool } from "pg";
import {
  change,
  NOTHING,
  type Permissions,
} from "../apps/mcp/access/permissions";
import type { Caller, SignedInAt } from "../apps/mcp/auth/caller";
import type { AskedSignIn } from "../apps/mcp/db/sign-ins";
import {
  kindOf,
  type Looked,
  mayShareContainer,
} from "../apps/mcp/sign-ins/kind";
import {
  type Address,
  type Gets,
  REACH,
  SIGN_INS,
  type SignIn,
} from "../apps/mcp/sign-ins/reach";
import { isAgentToken } from "../apps/mcp/sign-ins/token";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { filesIn } from "./imports";
import {
  ADD,
  DELETE,
  LIST,
  NOTEBOOK,
  notebook,
  notebookState,
} from "./invented-toolbox";

// The sign-in of an agent on a machine: whose a token is, and what each
// address of the site gives it. The site's own routes run in this process, on
// a real Postgres, with an invented notebook as the tools.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");

/**
 * The table of `sign-ins/reach.ts` again, written down here on purpose. Who
 * changes a cell there has to change it here too, and each cell below is
 * tested by what it means at its address.
 */
const CELLS = `
  GET /api/tools                 all   no    own   own   own   out
  POST /api/tools/[name]         all   no    own   own   own   out
  POST /api/tools/[name]/answer  all   no    no    no    no    out
  GET /api/connectors            all   no    no    no    no    out
  GET /api/cli/release           same  same  no    same  same  out
  POST /api/cli/release          same  same  no    same  same  out
  POST /api/home-box/token       same  same  no    no    no    out
  GET /api/home-box/status       same  same  no    no    no    out
  GET /api/mcp                   all   no    own   own   own   out
  POST /api/mcp                  all   no    own   own   own   out
`;

const written = Object.fromEntries(
  CELLS.trim()
    .split("\n")
    .map((line) => {
      const [method, path, ...gets] = line.trim().split(/\s+/);
      const row = SIGN_INS.map((signIn, at) => [signIn, gets[at]]);
      return [`${method} ${path}`, Object.fromEntries(row)];
    }),
) as Record<Address, Record<SignIn, Gets>>;

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** What Clerk says about a token that isn't ours. Undefined when it knows none. */
let clerkSays: { clientId: string; isForUs: boolean } | undefined;

type Handler = (
  request: Request,
  context: { params: Promise<{ name: string }> },
) => Response | Promise<Response>;

/** After the settings are in place. The list of tools first, before anything reads it. */
async function loadApp() {
  const list = await import("../apps/mcp/toolboxes");
  await mock.module("../apps/mcp/toolboxes", () => ({
    ...list,
    ownToolboxes: [notebook],
    toolboxes: [...list.toolboxes, notebook],
  }));
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    readAgentToken: async () => clerkSays && { ...clerkSays, issuedFor: null },
  }));
  const tools = await import("../apps/mcp/app/api/tools/route");
  const call = await import("../apps/mcp/app/api/tools/[name]/route");
  const answer = await import("../apps/mcp/app/api/tools/[name]/answer/route");
  const connectors = await import("../apps/mcp/app/api/connectors/route");
  const release = await import("../apps/mcp/app/api/cli/release/route");
  const token = await import("../apps/mcp/app/api/home-box/token/route");
  const status = await import("../apps/mcp/app/api/home-box/status/route");
  const mcp = await import("../apps/mcp/app/api/mcp/route");
  const handlers: Record<Address, Handler> = {
    "GET /api/tools": tools.GET,
    "POST /api/tools/[name]": call.POST,
    "POST /api/tools/[name]/answer": answer.POST,
    "GET /api/connectors": connectors.GET,
    "GET /api/cli/release": release.GET,
    "POST /api/cli/release": release.POST,
    "POST /api/home-box/token": token.POST,
    "GET /api/home-box/status": status.GET,
    "GET /api/mcp": mcp.GET,
    "POST /api/mcp": mcp.POST,
  };
  const { db } = await import("../apps/mcp/db/client");
  const agents = await import("../apps/mcp/db/agents");
  const machines = await import("../apps/mcp/db/machines");
  const signIns = await import("../apps/mcp/db/sign-ins");
  const pause = await import("../apps/mcp/db/pause");
  const { PAUSED } = await import("../apps/mcp/access/may-call");
  return { handlers, db, ...agents, ...machines, ...signIns, ...pause, PAUSED };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop?.());

beforeEach(async () => {
  clerkSays = undefined;
  await app.resumeAgents(OWNER);
  await database.query(
    "truncate activity, approvals, agents, machines cascade",
  );
  notebookState.reset("Buy bread", "Call the plumber");
});

const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const newToken = (start: "atm_" | "ata_") =>
  `${start}${randomBytes(32).toString("base64url")}`;
const count = async (table: string): Promise<number> =>
  (await database.query(`select count(*)::int as n from ${table}`)).rows[0].n;

/** A machine that the owner connected, with whatever else is said about it. */
async function machine(
  more: Record<string, unknown> = {},
  token = newToken("atm_"),
) {
  const row = { user_id: OWNER, name: "boris", system: "linux", ...more };
  const names = [...Object.keys(row), "token_hash"];
  const { rows } = await database.query(
    `insert into machines (${names}) values (${names.map((_, at) => `$${at + 1}`)}) returning id`,
    [...Object.values(row), hashOf(token)],
  );
  return { token, id: String(rows[0].id) };
}

/** What the CLI of an agent says when it asks. */
const asked = (
  token: string,
  more: Partial<AskedSignIn> = {},
): AskedSignIn => ({
  tokenHash: hashOf(token),
  name: "claude-code",
  machineName: "boris",
  system: "linux",
  runsAs: "claude",
  inContainer: false,
  rootBy: null,
  readMachineId: null,
  checkedAt: new Date(),
  ...more,
});

/** What the owner picked: it may read the notebook, has to ask before it adds, and may never delete. */
const PICKED: Permissions = change(
  NOTHING,
  { part: NOTEBOOK, column: "reads", setting: "allow" },
  { part: NOTEBOOK, column: "writes", setting: "ask" },
  { tool: DELETE, setting: "off" },
);

/** The owner's Allow for an agent that asked with this token. */
const allow = (token: string, more?: Partial<AskedSignIn>, picked = PICKED) =>
  app
    .db()
    .transaction((transaction) =>
      app.allowSignIn(transaction, OWNER, asked(token, more), picked),
    );

async function agent(more?: Partial<AskedSignIn>, picked?: Permissions) {
  const token = newToken("ata_");
  return { token, ...(await allow(token, more, picked)) };
}

/** A token of each kind of sign-in. */
const signInAs: Record<SignIn, () => Promise<string>> = {
  owner: async () => (await machine()).token,
  homeConnection: async () =>
    (await machine({ is_home_connection: true })).token,
  async waiting() {
    // Only a version before this one, or one that comes later, leaves an agent like this.
    const { token, agentId } = await agent();
    await database.query("update agents set allowed_at = null where id = $1", [
      agentId,
    ]);
    return token;
  },
  async paused() {
    const { token } = await agent();
    await app.pauseAgents(OWNER);
    return token;
  },
  allowed: async () => (await agent()).token,
  async removed() {
    const { token, agentId } = await agent();
    await app.disconnectAgent(OWNER, agentId);
    return token;
  },
};

/** One request to the site's own route, as the CLI or an MCP client sends it. */
function send(
  address: Address,
  token: string | undefined,
  body: unknown = {},
  name = LIST,
): Promise<Response> {
  const [method = "", path = ""] = address.split(" ");
  const request = new Request(
    `https://tools.example.com${path.replace("[name]", name)}`,
    {
      method,
      headers: {
        ...(token !== undefined && { authorization: `Bearer ${token}` }),
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      ...(method === "POST" && { body: JSON.stringify(body) }),
    },
  );
  return Promise.resolve(
    app.handlers[address](request, { params: Promise.resolve({ name }) }),
  );
}

const callWith = async (token: string, name: string, input: object = {}) =>
  (await (
    await send("POST /api/tools/[name]", token, input, name)
  ).json()) as ToolResult;

const codeOf = (result: ToolResult) => (result.ok ? "ok" : result.error.code);
const messageOf = (result: ToolResult) =>
  result.ok ? JSON.stringify(result.output) : result.error.message;

const isOfNotebook = (name: string) => name.startsWith(`${NOTEBOOK}_`);

/** The names in MCP's list, over the route itself. */
async function listOverMcp(token: string): Promise<string[]> {
  const response = await send("POST /api/mcp", token, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
  });
  expect(response.status).toBe(200);
  const text = await response.text();
  const json = text.startsWith("{")
    ? text
    : (text.match(/^data: (.*)$/m)?.[1] ?? "");
  const { result } = JSON.parse(json);
  return result.tools.map(({ name }: { name: string }) => name);
}

/** What the notebook's tools are for each caller that the list is for. */
const ITS_TOOLS = {
  owner: [LIST, ADD, DELETE],
  waiting: [],
  paused: [LIST, ADD],
  allowed: [LIST, ADD],
};
type Calls = keyof typeof ITS_TOOLS;

/** What "all", "own" and "same" mean at each address, for a sign-in that it lets in. */
const LET_IN: Record<
  Address,
  (signIn: SignIn, token: string) => Promise<void>
> = {
  async "GET /api/tools"(signIn, token) {
    const response = await send("GET /api/tools", token);
    expect(response.status).toBe(200);
    const { tools } = await response.json();
    const names: string[] = tools.map(({ name }: { name: string }) => name);
    expect(names.filter(isOfNotebook)).toEqual(ITS_TOOLS[signIn as Calls]);
    // The owner also gets the tools of what isn't connected yet. An agent never does.
    expect(names.some((name) => !isOfNotebook(name))).toBe(signIn === "owner");
  },

  async "POST /api/tools/[name]"(signIn, token) {
    const read = await callWith(token, LIST);
    const add = await callWith(token, ADD, { text: "Milk", confirm: true });
    const remove = await callWith(token, DELETE, { number: 1, confirm: true });
    const codes = [read, add, remove].map(codeOf);
    const { rows } = await database.query(
      "select distinct via, machine_id is null as is_agent from activity",
    );
    expect(rows).toEqual([{ via: "cli", is_agent: signIn !== "owner" }]);
    expect(await count("activity")).toBe(3);
    if (signIn === "owner") {
      expect(codes).toEqual(["ok", "ok", "ok"]);
      expect(await count("approvals")).toBe(0);
    } else if (signIn === "allowed") {
      // Its own settings: one on Allow, one on Ask and one that's off.
      expect(codes).toEqual(["ok", "approval_required", "not_allowed"]);
      expect(messageOf(remove)).toContain("doesn't let this agent use");
      expect(notebookState.runs()).toBe(1);
      expect(await count("approvals")).toBe(1);
    } else {
      expect(codes).toEqual(["not_allowed", "not_allowed", "not_allowed"]);
      expect(messageOf(read)).toContain(
        signIn === "paused" ? app.PAUSED : "hasn't allowed this agent yet",
      );
      expect(notebookState.runs()).toBe(0);
      expect(await count("approvals")).toBe(0);
    }
  },

  async "POST /api/tools/[name]/answer"(_, token) {
    // Past the door: the route itself refuses an answer that isn't one.
    const response = await send("POST /api/tools/[name]/answer", token);
    expect(response.status).toBe(400);
  },

  async "GET /api/connectors"(_, token) {
    const response = await send("GET /api/connectors", token);
    expect(response.status).toBe(200);
    const { connectors } = await response.json();
    expect(connectors).toContainEqual({
      service: "linear",
      status: expect.anything(),
    });
  },

  async "GET /api/cli/release"(_, token) {
    const response = await send("GET /api/cli/release", token);
    expect(response.status).toBe(200);
    // There's no GitHub here, so it's the same failure for everybody who gets in.
    expect(await response.json()).toMatchObject({ ok: false });
  },

  async "POST /api/cli/release"(_, token) {
    const refused = await send("POST /api/cli/release", token, {
      platform: "amiga",
    });
    expect(refused.status).toBe(400);
    const response = await send("POST /api/cli/release", token, {
      platform: "linux-x64",
    });
    expect(response.status).toBe(200);
  },

  async "POST /api/home-box/token"(_, token) {
    const response = await send("POST /api/home-box/token", token);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ token: null });
    // Whichever sign-in asks is Home Connection's from then on.
    const { rows } = await database.query(
      "select is_home_connection from machines",
    );
    expect(rows).toEqual([{ is_home_connection: true }]);
  },

  async "GET /api/home-box/status"(_, token) {
    const response = await send("GET /api/home-box/status", token);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ you: { name: "boris" } });
  },

  async "GET /api/mcp"(_, token) {
    const response = await send("GET /api/mcp", token);
    expect(response.status).toBe(405);
  },

  async "POST /api/mcp"(signIn, token) {
    const names = await listOverMcp(token);
    if (signIn === "waiting") {
      // As every agent that waits: what it needs to start once it's allowed.
      expect(names).toContain("get_approval_result");
      expect(names.some(isOfNotebook)).toBe(false);
      return;
    }
    expect(names.filter(isOfNotebook)).toEqual(ITS_TOOLS[signIn as Calls]);
    expect(names.includes("get_approval_result")).toBe(signIn !== "owner");
  },
};

/** What a sign-in that isn't let in hears, and that nothing came of it. */
async function expectRefused(
  address: Address,
  signIn: SignIn,
  token: string,
  gets: "no" | "out",
) {
  const response = await send(address, token, { confirm: true }, DELETE);
  const said = await response.text();
  if (gets === "out") {
    expect([response.status, said]).toEqual([401, "Signed out"]);
  } else {
    const onlyWaits = signIn === "waiting" && REACH[address].allowed !== "no";
    const why =
      signIn === "homeConnection"
        ? "This sign-in is only for Home Connection"
        : onlyWaits
          ? "The owner hasn't allowed this agent yet."
          : "This is an agent's sign-in, and this is only for its owner's own.";
    expect(response.status).toBe(403);
    expect(said).toStartWith(why);
  }
  expect(notebookState.runs()).toBe(0);
  expect(notebookState.notes()).toHaveLength(2);
  expect(await count("activity")).toBe(0);
  expect(await count("approvals")).toBe(0);
  // Nobody became Home Connection's by asking for what they don't get.
  expect(await count("machines where is_home_connection")).toBe(
    signIn === "homeConnection" ? 1 : 0,
  );
}

test("the table in the code is the one that's written here", () => {
  expect<Record<Address, Record<SignIn, Gets>>>(REACH).toEqual(written);
});

for (const address of Object.keys(REACH) as Address[]) {
  for (const signIn of SIGN_INS) {
    const gets = written[address][signIn];
    test(`${address}: ${signIn} gets "${gets}"`, async () => {
      const token = await signInAs[signIn]();
      if (gets === "no" || gets === "out") {
        await expectRefused(address, signIn, token, gets);
      } else {
        await LET_IN[address](signIn, token);
      }
    });
  }
}

test("without a sign-in, or with a token that nobody has, every address says signed out", async () => {
  const revoked = await machine({ revoked_at: new Date() });
  const tokens = [
    undefined,
    "",
    "ata_",
    "atm_",
    newToken("ata_"),
    newToken("atm_"),
    revoked.token,
  ];
  for (const address of Object.keys(REACH) as Address[]) {
    for (const token of tokens) {
      const response = await send(address, token);
      expect([address, token, response.status]).toEqual([address, token, 401]);
    }
  }
  expect(await count("activity")).toBe(0);
});

test("a token is only ever what its beginning says, whatever is saved under it", async () => {
  // Somebody asked as a machine with the hash of an agent's token, and the owner connected it.
  const asMachine = await machine({}, newToken("ata_"));
  // And the other way round: an agent's sign-in whose token begins like a machine's.
  const asAgent = newToken("atm_");
  await allow(asAgent);
  for (const address of Object.keys(REACH) as Address[]) {
    for (const token of [asMachine.token, asAgent]) {
      expect((await send(address, token)).status).toBe(401);
    }
  }
});

/** The rule of the version before this one, as it was in `db/machines.ts` and `auth/caller.ts`. */
const before = {
  isMachineToken: (token: string) => token.startsWith("atm_"),
  /** What `resolveMachine` and `resolveAnyMachine` made of a token: a machine, or signed out. */
  async machineOf(token: string) {
    return (await app.findMachine(token)) ?? "signed out";
  },
};

test("the version before this one takes an agent's token for signed out, and never for a machine", async () => {
  const { token } = await agent();
  expect(isAgentToken(token)).toBe(true);
  // So MCP hands it to Clerk, which has never seen it.
  expect(before.isMachineToken(token)).toBe(false);
  // And every other address looked it up as a machine's, whatever it began with.
  expect(await before.machineOf(token)).toBe("signed out");
  expect(await count("machines")).toBe(0);
  // It reads `agents`, and finds an agent that no token of Clerk's leads to: its ID there isn't one of Clerk's.
  const { rows } = await database.query(
    "select client_id, returns_to from agents",
  );
  expect(rows).toEqual([
    {
      client_id: expect.stringMatching(/^cli\/[0-9a-f-]{36}$/),
      returns_to: "the CLI on boris, as claude",
    },
  ]);
  expect(URL.canParse(rows[0].client_id)).toBe(false);
});

test("a token of Clerk's can't be an agent that signed in with the CLI", async () => {
  const { agentId } = await agent();
  const { rows } = await database.query("select client_id from agents");
  clerkSays = { clientId: rows[0].client_id, isForUs: true };
  const response = await send("POST /api/mcp", "a-token-of-clerk", {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
  });
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toContain("invalid_token");
  const seen = await database.query(
    "select last_seen_at from agents where id = $1",
    [agentId],
  );
  expect(seen.rows).toEqual([{ last_seen_at: null }]);
});

test("an agent on a machine comes out as an ordinary agent, with its machine next to it", async () => {
  const { token, agentId } = await agent();
  const caller = await app.seeSignIn(token);
  expect(caller).toEqual({
    kind: "agent",
    userId: OWNER,
    agentId,
    isWaiting: false,
    isPaused: false,
    permissions: expect.anything(),
    toolList: "auto",
    machine: { name: "boris", runsAs: "claude" },
  });
  // Clerk's agents have no machine, and are told apart by nothing else.
  expect(await app.findAgent(OWNER, agentId)).toEqual({
    ...caller,
    machine: undefined,
  } as never);
  const { rows } = await database.query("select last_seen_at from agents");
  expect(rows[0].last_seen_at).toBeInstanceOf(Date);
});

test("nothing but the owner's Allow makes a sign-in, and it's in from then on with what they picked", async () => {
  expect(await count("agents")).toBe(0);
  const { token } = await agent();
  const { rows } = await database.query(
    "select name, allowed_at is not null as is_in, disconnected_at from agents",
  );
  expect(rows).toEqual([
    { name: "claude-code", is_in: true, disconnected_at: null },
  ]);
  expect(codeOf(await callWith(token, LIST))).toBe("ok");
});

test("allowing the same name on the same machine again is one entry: a new token, and it starts over", async () => {
  const first = await agent();
  // It asked for something that still waits.
  const add = await callWith(first.token, ADD, { text: "Milk", confirm: true });
  expect(codeOf(add)).toBe("approval_required");

  const onlyReads = change(NOTHING, {
    part: NOTEBOOK,
    column: "reads",
    setting: "allow",
  });
  const second = await agent({ runsAs: "codex", inContainer: true }, onlyReads);

  expect(second.agentId).toBe(first.agentId);
  expect(await count("agents")).toBe(1);
  expect(await count("agent_sign_ins")).toBe(1);
  // The old token never works again, though its agent lives on.
  expect((await send("GET /api/tools", first.token)).status).toBe(401);
  const again = await callWith(first.token, LIST).catch(() => "signed out");
  expect(again).toBe("signed out");
  // The new one has what was picked now, and nothing of before.
  expect(codeOf(await callWith(second.token, LIST))).toBe("ok");
  const refused = await callWith(second.token, ADD, {
    text: "Milk",
    confirm: true,
  });
  expect(codeOf(refused)).toBe("not_allowed");
  const { rows } = await database.query("select status from approvals");
  expect(rows).toEqual([{ status: "cancelled" }]);
  const saved = await database.query(
    "select runs_as, in_container, returns_to from agent_sign_ins join agents on id = agent_id",
  );
  expect(saved.rows).toEqual([
    {
      runs_as: "codex",
      in_container: true,
      returns_to: "the CLI on boris, as codex",
    },
  ]);
});

test("another name, or the same name on another machine, is an agent of its own", async () => {
  const one = await agent();
  const other = await agent({ name: "codex" });
  const elsewhere = await agent({ machineName: "laptop" });
  expect(new Set([one.agentId, other.agentId, elsewhere.agentId]).size).toBe(3);
  for (const { token } of [one, other, elsewhere]) {
    expect(codeOf(await callWith(token, LIST))).toBe("ok");
  }
});

test("removing one agent ends only that one, from its next call, with what it asked for", async () => {
  const one = await agent();
  const other = await agent({ name: "codex" });
  const mine = await machine();
  await callWith(one.token, ADD, { text: "Milk", confirm: true });
  await callWith(other.token, ADD, { text: "Eggs", confirm: true });

  await app.disconnectAgent(OWNER, one.agentId);

  expect((await send("POST /api/tools/[name]", one.token)).status).toBe(401);
  expect(codeOf(await callWith(other.token, LIST))).toBe("ok");
  expect(codeOf(await callWith(mine.token, LIST))).toBe("ok");
  const { rows } = await database.query(
    "select agent_id, status from approvals order by created_at",
  );
  expect(rows).toEqual([
    { agent_id: one.agentId, status: "cancelled" },
    { agent_id: other.agentId, status: "waiting" },
  ]);
});

test("signing out one of the owner's own sign-ins ends no agent, whatever they're called", async () => {
  const mine = await machine();
  const homeConnection = await machine({
    name: "boris (Home Connection)",
    is_home_connection: true,
  });
  const { token } = await agent();
  await app.revokeMachine(OWNER, mine.id);
  await app.revokeMachine(OWNER, homeConnection.id);
  expect((await send("GET /api/tools", mine.token)).status).toBe(401);
  expect(codeOf(await callWith(token, LIST))).toBe("ok");
});

test("only the owner lets a removed agent back in, and then with what they pick anew", async () => {
  const { token, agentId } = await agent();
  await app.disconnectAgent(OWNER, agentId);
  expect((await send("GET /api/tools", token)).status).toBe(401);
  // The button on its page, as for every agent. The version before this one has it too.
  await app.allowAgent(OWNER, agentId, NOTHING);
  expect(codeOf(await callWith(token, LIST))).toBe("not_allowed");
});

const looked = (more: Partial<Looked> = {}): Looked => ({
  checkedAt: new Date(),
  runsAs: "claude",
  inContainer: false,
  rootBy: null,
  readsOwners: false,
  ...more,
});

test("a machine is only separate while every agent there found no way out", () => {
  // Nobody has looked: whatever runs there is the owner.
  expect(kindOf([])).toBe("open");
  expect(kindOf([looked()])).toBe("separate");
  expect(kindOf([looked(), looked({ runsAs: "codex" })])).toBe("separate");
  for (const rootBy of ["root", "sudo", "docker"] as const) {
    expect(kindOf([looked(), looked({ runsAs: "codex", rootBy })])).toBe(
      "open",
    );
  }
  expect(kindOf([looked({ readsOwners: true })])).toBe("open");
  // Two under one user can read each other's sign-in.
  expect(kindOf([looked(), looked()])).toBe("open");
});

test("nobody guesses whether two containers are the same one", () => {
  const one = looked({ inContainer: true, runsAs: "root" });
  const other = looked({ inContainer: true, runsAs: "root" });
  expect(kindOf([one, other])).toBe("separate");
  expect(mayShareContainer(one, other)).toBe(true);
  expect(mayShareContainer(one, one)).toBe(false);
  expect(mayShareContainer(one, looked({ runsAs: "root" }))).toBe(false);
  expect(mayShareContainer(one, looked({ inContainer: true }))).toBe(false);
});

/**
 * Routes that take no sign-in of ours, each with why. Every other one below
 * `app/api` has to ask the table.
 */
const WITHOUT_SIGN_IN: Record<string, string> = {
  "POST /api/cli/install":
    "A new machine has no sign-in yet. It brings a code from the Machines page, once.",
  "GET /api/cli/sign-in":
    "Only tells a CLI up to v29 that it's too old to sign in.",
  "POST /api/cli/sign-in": "The same.",
  "POST /api/machines":
    "Anyone may ask to be connected, and gets nothing but a code.",
  "GET /api/machines":
    "The answer to that, for the token that asked. It's no sign-in until the owner says yes.",
  "GET /api/clock":
    "Vercel calls it, and anybody may: it does what's due and answers nothing.",
  "GET /api/clean-up": "The same, for a version that still asks for it.",
};

test("every route below app/api asks the table, or is on the short list of those that take no sign-in", async () => {
  const files = filesIn("apps/mcp/app/api").filter((file) =>
    /(^|\/)route\.tsx?$/.test(file),
  );
  const found: string[] = [];
  for (const file of files) {
    const code = await readFile(join(HOSTED_APP, "app/api", file), "utf8");
    const path = `/api/${file.replace(/\/route\.tsx?$/, "")}`;
    const methods = [
      ...code.matchAll(
        /^export (?:async )?function (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/gm,
      ),
    ].map(([, method]) => method);
    expect([file, methods.length > 0]).toEqual([file, true]);
    // Nothing but a function of its own name can be one, so the list above is complete.
    expect([
      file,
      /^export (?!(?:async )?function |const (?:dynamic|maxDuration)\b)/m.test(
        code,
      ),
    ]).toEqual([file, false]);
    const asks = [
      ...code.matchAll(/(?:signedInAt|resolveMcpCaller)\(\s*"([^"]+)"/g),
    ]
      .map(([, address]) => address)
      .sort();
    const own = methods.map((method) => `${method} ${path}`).sort();
    found.push(...own);
    if (own.some((address) => address in REACH)) {
      // Each of its methods asks, and under its own name.
      expect([file, asks]).toEqual([file, own]);
    } else {
      expect([file, asks]).toEqual([file, []]);
      expect(code).not.toMatch(/findMachine|seeSignIn|findSignedIn/);
      for (const address of own) {
        expect([address, typeof WITHOUT_SIGN_IN[address]]).toEqual([
          address,
          "string",
        ]);
      }
    }
  }
  expect(found.sort()).toEqual(
    [...Object.keys(REACH), ...Object.keys(WITHOUT_SIGN_IN)].sort(),
  );
});

test("nothing outside auth/caller.ts looks up whose a token is", async () => {
  const lookUps = /\b(findMachine|seeSignIn)\(/;
  const users = [];
  for (const file of filesIn("apps/mcp")) {
    if (!/\.tsx?$/.test(file)) continue;
    const code = await readFile(join(HOSTED_APP, file), "utf8");
    if (lookUps.test(code.replace(/export async function \w+\(/g, ""))) {
      users.push(file);
    }
  }
  // `answerFor` only tells a machine that asked whether it's connected by now.
  expect(users.sort()).toEqual(["auth/caller.ts", "db/machine-requests.ts"]);
});

/** Never called: the compiler reads it. A route only gets a caller that its row lets in. */
export function onlyForTheCompiler(
  tools: SignedInAt<"POST /api/tools/[name]">,
  connectors: SignedInAt<"GET /api/connectors">,
  download: SignedInAt<"GET /api/cli/release">,
  homeConnection: SignedInAt<"POST /api/home-box/token">,
): Caller[] {
  const owner: "machine" = connectors.kind;
  const whoDownloads: "owner" | "homeConnection" | "paused" | "allowed" =
    download.signIn;
  // @ts-expect-error Home Connection isn't a caller, so nothing that takes one takes it.
  const caller: Caller = homeConnection;
  // @ts-expect-error An agent doesn't get the connectors' status.
  const agent: "agent" = connectors.kind;
  return [tools, connectors, caller, owner, agent, whoDownloads] as Caller[];
}
