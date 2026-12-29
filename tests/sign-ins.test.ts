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
  speaksAgainstSeparate,
  waysOutOf,
} from "../apps/mcp/sign-ins/kind";
import { OWNERS_ONLY, ownersOnly } from "../apps/mcp/sign-ins/owners-only";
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
  POST /api/daemons              all   no    no    no    no    out   out
  POST /api/daemons/heartbeat    out   same  out   out   out   out   out
  GET /api/tools                 all   no    own   own   own   out   out
  POST /api/tools/[name]         all   no    own   own   own   out   out
  POST /api/tools/[name]/answer  all   no    no    no    no    out   out
  GET /api/connectors            all   no    no    no    no    out   out
  GET /api/cli/release           same  same  no    same  same  out   out
  POST /api/cli/release          same  same  no    same  same  out   out
  POST /api/home-box/token       same  same  no    no    no    out   out
  GET /api/home-box/status       same  same  no    no    no    out   out
  GET /api/mcp                   all   no    own   own   own   out   out
  POST /api/mcp                  all   no    own   own   own   out   out
  GET /api/who                   same  same  same  same  same  out   out
  POST /api/worker-power         out   out   out   out   out   out   same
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

/** Where an action of a page sends the owner next. Next.js throws for that too. */
class Redirected extends Error {}

/** For an action that ends by sending the owner on. */
const unlessRedirected = (error: unknown) => {
  if (!(error instanceof Redirected)) throw error;
};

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
    // For the pages' own actions, which only the owner reaches.
    requireOwner: async () => OWNER,
  }));
  await mock.module(Bun.resolveSync("next/cache", HOSTED_APP), () => ({
    revalidatePath: () => {},
  }));
  await mock.module(Bun.resolveSync("next/navigation", HOSTED_APP), () => ({
    redirect(to: string) {
      throw new Redirected(to);
    },
  }));
  const pages = {
    agents: await import("../apps/mcp/app/(modules)/agents/actions"),
    add: await import("../apps/mcp/app/(modules)/agents/add/actions"),
    machines: await import("../apps/mcp/app/(modules)/machines/actions"),
    guard: await import("../apps/mcp/app/(modules)/machines/one/guard/actions"),
    device: await import("../apps/mcp/app/device/actions"),
  };
  const tools = await import("../apps/mcp/app/api/tools/route");
  const call = await import("../apps/mcp/app/api/tools/[name]/route");
  const answer = await import("../apps/mcp/app/api/tools/[name]/answer/route");
  const connectors = await import("../apps/mcp/app/api/connectors/route");
  const release = await import("../apps/mcp/app/api/cli/release/route");
  const token = await import("../apps/mcp/app/api/home-box/token/route");
  const status = await import("../apps/mcp/app/api/home-box/status/route");
  const mcp = await import("../apps/mcp/app/api/mcp/route");
  const who = await import("../apps/mcp/app/api/who/route");
  const power = await import("../apps/mcp/app/api/worker-power/route");
  const ask = await import("../apps/mcp/app/api/sign-ins/route");
  const asMachine = await import("../apps/mcp/app/api/machines/route");
  const daemon = await import("../apps/mcp/app/api/daemons/route");
  const beat = await import("../apps/mcp/app/api/daemons/heartbeat/route");
  const handlers: Record<Address, Handler> = {
    "POST /api/daemons": daemon.POST,
    "POST /api/daemons/heartbeat": beat.POST,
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
    "GET /api/who": who.GET,
    "POST /api/worker-power": power.POST,
  };
  const { db } = await import("../apps/mcp/db/client");
  const agents = await import("../apps/mcp/db/agents");
  const machines = await import("../apps/mcp/db/machines");
  const signIns = await import("../apps/mcp/db/sign-ins");
  const requests = await import("../apps/mcp/db/machine-requests");
  const pause = await import("../apps/mcp/db/pause");
  const schema = await import("../apps/mcp/db/schema/machines");
  const { PAUSED } = await import("../apps/mcp/access/may-call");
  return {
    handlers,
    pages,
    ask,
    asMachine,
    db,
    schema,
    ...agents,
    ...machines,
    ...signIns,
    ...requests,
    ...pause,
    PAUSED,
  };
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
    "truncate activity, approvals, suggestions, decisions, agents, machines, machine_requests, queue_machines, queue_power_signals cascade",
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
  readsTokenHashes: [],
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

/** Somebody else's account. The site has one owner, and every query still names whose a row is. */
const OTHER = "user_somebody_else";

interface Allowing {
  picked?: Permissions;
  /** The agent that the owner saw under this name on this machine. Without it, the one that's there now. */
  replaces?: string | null;
  userId?: string;
}

/** The owner's Allow for an agent that asked with this token. */
async function allow(
  token: string,
  more?: Partial<AskedSignIn>,
  { picked = PICKED, replaces, userId = OWNER }: Allowing = {},
) {
  const claims = asked(token, more);
  const saw =
    replaces === undefined
      ? ((await app.findNamed(userId, claims))?.agentId ?? null)
      : replaces;
  return app
    .db()
    .transaction((transaction) =>
      app.allowSignIn(transaction, userId, claims, saw, picked),
    );
}

async function agent(more?: Partial<AskedSignIn>, allowing?: Allowing) {
  const token = newToken("ata_");
  const allowed = await allow(token, more, allowing);
  if (allowed === "changed") throw new Error("Another one was there.");
  return { token, ...allowed };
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
  async workerPower() {
    const token = `atp_${randomBytes(32).toString("hex")}`;
    await database.query(
      "insert into queue_machines (user_id, environment, name, is_primary, capacity, power_required, power_token_hash) values ($1, 'paired-laptop', 'Paired laptop', false, 3, true, $2)",
      [OWNER, hashOf(token)],
    );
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

  async "POST /api/daemons"(_, token) {
    expect(
      (await send("POST /api/daemons", token, { action: "list" })).status,
    ).toBe(200);
  },
  async "POST /api/daemons/heartbeat"(_, token) {
    expect((await send("POST /api/daemons/heartbeat", token, {})).status).toBe(
      400,
    );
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

  async "POST /api/worker-power"(_, token) {
    const rejected = await send("POST /api/worker-power", token, {
      available: false,
      environment: "another-computer",
    });
    expect(rejected.status).toBe(400);
    expect(await count("queue_power_signals")).toBe(0);
    const response = await send("POST /api/worker-power", token, {
      available: true,
    });
    expect(response.status).toBe(204);
    expect(await count("queue_power_signals")).toBe(1);
    expect(await count("activity")).toBe(0);
  },

  async "GET /api/who"(signIn, token) {
    const response = await send("GET /api/who", token);
    expect(response.status).toBe(200);
    const said = await response.json();
    if (signIn === "owner" || signIn === "homeConnection") {
      const is = signIn === "owner" ? "owner" : "home-connection";
      expect(said).toEqual({ is, machine: "boris" });
      return;
    }
    expect(said).toEqual({
      is: "agent",
      name: "claude-code",
      machine: "boris",
      runsAs: "claude",
      state: signIn,
    });
    // Asking who it is isn't a call.
    expect(await count("activity")).toBe(0);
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
  const caller = await app.seeSignIn(token, "agents");
  expect(caller).toEqual({
    kind: "agent",
    userId: OWNER,
    agentId,
    isWaiting: false,
    isPaused: false,
    permissions: expect.anything(),
    toolList: "auto",
    machine: {
      name: "boris",
      runsAs: "claude",
      agentName: "claude-code",
      isUnnamed: false,
    },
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

const onlyReads = change(NOTHING, {
  part: NOTEBOOK,
  column: "reads",
  setting: "allow",
});

/** Something that an agent asked the owner about, which still waits. */
const suggestBy = (agentId: string, userId = OWNER) =>
  database.query(
    "insert into suggestions (id, user_id, agent_id, kind, text_digest, request, digest) values (gen_random_uuid(), $1, $2, 'spec', 'a text', gen_random_uuid(), 'a change')",
    [userId, agentId],
  );

test("the same name on the same machine again is a new agent, and the old one is out with all that was its own", async () => {
  const first = await agent();
  // It asked for two things. The owner said no to one, and the other still waits.
  const milk = { text: "Milk", confirm: true };
  expect(codeOf(await callWith(first.token, ADD, milk))).toBe(
    "approval_required",
  );
  await database.query("update approvals set status = 'denied'");
  const eggs = { text: "Eggs", confirm: true };
  expect(codeOf(await callWith(first.token, ADD, eggs))).toBe(
    "approval_required",
  );
  await suggestBy(first.agentId);

  const everything = change(
    NOTHING,
    { part: NOTEBOOK, column: "reads", setting: "allow" },
    { part: NOTEBOOK, column: "writes", setting: "ask" },
  );
  const second = await agent(
    { runsAs: "codex", inContainer: true },
    { picked: everything },
  );

  expect(second.agentId).not.toBe(first.agentId);
  const { rows } = await database.query(
    "select id, disconnected_at is null as is_in, returns_to from agents order by approved_at, allowed_at",
  );
  expect(rows).toContainEqual({
    id: first.agentId,
    is_in: false,
    returns_to: "the CLI on boris, as claude",
  });
  expect(rows).toContainEqual({
    id: second.agentId,
    is_in: true,
    returns_to: "the CLI on boris, as codex",
  });
  // One entry for the name: the old sign-in is gone, and its token leads to nothing.
  const signIns = await database.query(
    "select agent_id, runs_as, in_container from agent_sign_ins",
  );
  expect(signIns.rows).toEqual([
    { agent_id: second.agentId, runs_as: "codex", in_container: true },
  ]);
  expect((await send("GET /api/tools", first.token)).status).toBe(401);
  expect((await send("GET /api/who", first.token)).status).toBe(401);
  // What the old one still asked for ends, as when an agent is disconnected.
  const old = await database.query(
    "select status from approvals where agent_id = $1 order by created_at",
    [first.agentId],
  );
  expect(old.rows).toEqual([{ status: "denied" }, { status: "cancelled" }]);
  const suggested = await database.query("select status from suggestions");
  expect(suggested.rows).toEqual([{ status: "cancelled" }]);
  expect(second.emptied).toHaveLength(1);

  // The new one sends the same call that the owner answered for the old one. It gets a request of its own.
  const again = await callWith(second.token, ADD, milk);
  expect(codeOf(again)).toBe("approval_required");
  const mine = await database.query(
    "select status from approvals where agent_id = $1",
    [second.agentId],
  );
  expect(mine.rows).toEqual([{ status: "waiting" }]);
  expect(await count("activity where agent_id is not null")).toBe(3);
  const theirs = await database.query(
    "select count(*)::int as n from activity where agent_id = $1",
    [second.agentId],
  );
  expect(theirs.rows).toEqual([{ n: 1 }]);
});

test("an Allow only replaces the agent that the owner saw, and does nothing when another one is there by now", async () => {
  const first = await agent();
  const late = newToken("ata_");
  // The page showed "nobody has this name there", or an agent that isn't the one any more.
  for (const replaces of [null, crypto.randomUUID()]) {
    expect(await allow(late, {}, { replaces, picked: onlyReads })).toBe(
      "changed",
    );
  }
  // And the other way round: it showed one, and that one is gone.
  const gone = newToken("ata_");
  const elsewhere = { machineName: "laptop" };
  expect(await allow(gone, elsewhere, { replaces: first.agentId })).toBe(
    "changed",
  );

  expect(await count("agents")).toBe(1);
  expect(await count("agent_sign_ins")).toBe(1);
  for (const token of [late, gone]) {
    expect((await send("GET /api/who", token)).status).toBe(401);
  }
  // The one that's there is as it was, with what it may do.
  expect(codeOf(await callWith(first.token, LIST))).toBe("ok");
  const add = await callWith(first.token, ADD, { text: "Milk", confirm: true });
  expect(codeOf(add)).toBe("approval_required");
  expect(await count("approvals where status = 'waiting'")).toBe(1);
});

test("a call with the old token never gets what the new one may do, also while the Allow runs", async () => {
  // The old one may do nothing. The new one may add notes without asking.
  const old = await agent({}, { picked: NOTHING });
  const writes = change(NOTHING, {
    part: NOTEBOOK,
    column: "writes",
    setting: "allow",
  });
  const milk = { text: "Milk", confirm: true };
  const next = newToken("ata_");
  /** Calls with the old token that arrive while the Allow is open, and one after it. */
  const during: Promise<ToolResult | number>[] = [];
  async function callOld(): Promise<ToolResult | number> {
    const response = await send("POST /api/tools/[name]", old.token, milk, ADD);
    return response.status === 200 ? await response.json() : response.status;
  }
  await app.db().transaction(async (transaction) => {
    const allowed = await app.allowSignIn(
      transaction,
      OWNER,
      asked(next),
      old.agentId,
      writes,
    );
    expect(allowed).not.toBe("changed");
    for (let sent = 0; sent < 5; sent++) {
      during.push(callOld());
      await Bun.sleep(40);
    }
  });
  during.push(callOld());
  const answers = await Promise.all(during);
  for (const answer of answers) {
    // Signed out, or refused as the old one was. Never the new one's yes.
    expect(typeof answer === "number" ? answer : codeOf(answer)).toBeOneOf([
      401,
      "not_allowed",
    ]);
  }
  expect(answers.at(-1)).toBe(401);
  expect(notebookState.runs()).toBe(0);
  expect(notebookState.notes()).toHaveLength(2);
  // Nothing that the old token did is under the new agent.
  const { rows } = await database.query(
    "select distinct agent_id from activity",
  );
  expect(rows.length).toBeLessThanOrEqual(1);
  for (const { agent_id } of rows) expect(agent_id).toBe(old.agentId);
  expect(codeOf(await callWith(next, ADD, milk))).toBe("ok");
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

test("removing an agent deletes its sign-in, and nothing lets that token back in", async () => {
  const { token, agentId } = await agent();
  await suggestBy(agentId);
  const emptied = await app.disconnectAgent(OWNER, agentId);
  expect(emptied).toHaveLength(1);
  expect(await count("agent_sign_ins")).toBe(0);
  expect((await send("GET /api/tools", token)).status).toBe(401);
  expect(await count("suggestions where status = 'cancelled'")).toBe(1);

  // The button that lets an agent of Clerk's back in does nothing for this one.
  await app.allowAgent(OWNER, agentId, PICKED);
  const { rows } = await database.query(
    "select disconnected_at is null as is_in from agents",
  );
  expect(rows).toEqual([{ is_in: false }]);
  expect((await send("GET /api/who", token)).status).toBe(401);

  // It comes back by asking again: a new agent, with a new sign-in. The old token stays out.
  const back = await agent({}, { replaces: null });
  expect(back.agentId).not.toBe(agentId);
  expect(codeOf(await callWith(back.token, LIST))).toBe("ok");
  expect((await send("GET /api/tools", token)).status).toBe(401);
  expect(await count("agents")).toBe(2);
});

test("an agent that the version before this one disconnected is out here, and its sign-in goes at its next call", async () => {
  const { token, agentId } = await agent();
  // That version knows nothing of sign-ins: it marks the agent, and leaves the row.
  await database.query("update agents set disconnected_at = now()");
  expect(await count("agent_sign_ins")).toBe(1);
  expect((await send("GET /api/tools", token)).status).toBe(401);
  expect(await count("agent_sign_ins")).toBe(0);
  // So its "Let it back in" brings back an agent that no token leads to.
  await database.query(
    "update agents set disconnected_at = null, allowed_at = now()",
  );
  expect((await send("GET /api/tools", token)).status).toBe(401);
  // And one that it left behind is replaced like any other, by the owner who sees it.
  const left = await agent({ name: "codex" });
  await database.query(
    "update agents set disconnected_at = now() where id = $1",
    [left.agentId],
  );
  const there = await app.findNamed(OWNER, asked("", { name: "codex" }));
  expect(there).toMatchObject({ agentId: left.agentId, isIn: false });
  const next = await agent({ name: "codex" });
  expect(next.agentId).not.toBe(left.agentId);
  expect((await send("GET /api/tools", left.token)).status).toBe(401);
  expect(agentId).not.toBe(next.agentId);
});

test("a sign-in that still works never deletes itself because another agent is out", async () => {
  const stays = await agent();
  const goes = await agent({ name: "codex" });
  await database.query(
    "update agents set disconnected_at = now() where id = $1",
    [goes.agentId],
  );
  expect((await send("GET /api/tools", goes.token)).status).toBe(401);
  expect(codeOf(await callWith(stays.token, LIST))).toBe("ok");
  expect(await count("agent_sign_ins")).toBe(1);
});

test("every query names whose a row is: another account's agents and machines are never this one's", async () => {
  const mine = await agent();
  const theirMachine = await machine({ user_id: OTHER });
  // The same name on a machine with the same name, and it says it can read their sign-in and mine.
  const theirs = await agent(
    { readsTokenHashes: [hashOf(theirMachine.token)] },
    { userId: OTHER },
  );
  expect(theirs.agentId).not.toBe(mine.agentId);
  expect(await count("agent_sign_ins")).toBe(2);
  expect((await app.findNamed(OWNER, asked("")))?.agentId).toBe(mine.agentId);
  expect((await app.findNamed(OTHER, asked("")))?.agentId).toBe(theirs.agentId);

  // Nothing of mine ends theirs, lets it in, or sees it.
  expect(await app.disconnectAgent(OWNER, theirs.agentId)).toEqual([]);
  await app.allowAgent(OWNER, theirs.agentId, NOTHING);
  expect(await app.findAgent(OWNER, theirs.agentId)).toBeUndefined();
  const late = newToken("ata_");
  expect(await allow(late, {}, { replaces: theirs.agentId })).toBe("changed");
  expect(await count("agent_sign_ins")).toBe(2);
  const caller = await app.seeSignIn(theirs.token, "agents");
  expect(caller).toMatchObject({ userId: OTHER, agentId: theirs.agentId });
  expect(await app.seeSignIn(mine.token, "agents")).toMatchObject({
    userId: OWNER,
  });

  // A sign-in that it says it can read only counts when it's this owner's own.
  const reads = async (agentId: string) =>
    (
      await database.query(
        "select read_machine_ids from agent_sign_ins where agent_id = $1",
        [agentId],
      )
    ).rows[0].read_machine_ids;
  expect(await reads(theirs.agentId)).toEqual([theirMachine.id]);
  const nosy = await agent({
    name: "nosy",
    readsTokenHashes: [hashOf(theirMachine.token)],
  });
  expect(await reads(nosy.agentId)).toEqual([]);
  const signedOutOne = await machine({ revoked_at: new Date() });
  const stale = await agent({
    name: "stale",
    readsTokenHashes: [hashOf(signedOutOne.token)],
  });
  expect(await reads(stale.agentId)).toEqual([]);
  // The first that it names is an old one, and another account's comes next. Those of this owner's that work still count, all of them.
  const ownMachine = await machine();
  const second = await machine({ name: "studio" });
  const honest = await agent({
    name: "honest",
    readsTokenHashes: [
      hashOf(signedOutOne.token),
      hashOf(theirMachine.token),
      hashOf(ownMachine.token),
      hashOf("atm_nobody-has-this-one"),
      hashOf(second.token),
    ],
  });
  expect(await reads(honest.agentId)).toEqual([ownMachine.id, second.id]);
});

test("only an agent that signed in with the CLI is found by a sign-in, whatever row it names", async () => {
  // A row that names an agent of Clerk's. Nothing in the site makes one.
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, 'client_of_clerk', 'Muse', 'https://muse.example/callback', now()) returning id",
    [OWNER],
  );
  const token = newToken("ata_");
  await database.query(
    "insert into agent_sign_ins (agent_id, user_id, token_hash, name, machine_name, system, runs_as, in_container, checked_at) values ($1, $2, $3, 'muse', 'boris', 'linux', 'muse', false, now())",
    [rows[0].id, OWNER, hashOf(token)],
  );
  expect((await send("GET /api/tools", token)).status).toBe(401);
  expect(await app.seeSignIn(token, "agents")).toBeUndefined();
  // Nothing is tidied away for it either: only the sign-in of an agent that's out goes.
  expect(await count("agent_sign_ins")).toBe(1);
});

test("an agent that waits while all are paused still only waits", async () => {
  const token = await signInAs.waiting();
  await app.pauseAgents(OWNER);
  // A paused one may download the CLI. One that the owner never allowed may not.
  const download = await send("GET /api/cli/release", token);
  expect(download.status).toBe(403);
  expect(await download.text()).toStartWith(
    "The owner hasn't allowed this agent yet.",
  );
  const who = await (await send("GET /api/who", token)).json();
  expect(who.state).toBe("waiting");
  expect(codeOf(await callWith(token, LIST))).toBe("not_allowed");
});

test("who reports the agent's current display name for the same CLI sign-in", async () => {
  const { token, agentId } = await agent();
  const { saveAgentProfile } = await import("../apps/mcp/db/agent-profiles");
  const who = async () => (await send("GET /api/who", token)).json();
  expect(await who()).toMatchObject({ name: "claude-code" });
  await saveAgentProfile(
    { userId: OWNER, agentId },
    { displayName: "Juniper" },
  );
  expect(await who()).toMatchObject({ name: "Juniper", state: "allowed" });
  expect((await app.seeSignIn(token, "agents"))?.machine?.agentName).toBe(
    "claude-code",
  );
});

test("only a header that is one token and nothing else signs anybody in", async () => {
  const mine = await machine();
  const { token } = await agent();
  const other = newToken("ata_");
  const headers = (one: string) => [
    one,
    `Bearer ${one} ${other}`,
    `Bearer ${one}, Bearer ${other}`,
    `Bearer ${other}, Bearer ${one}`,
    `Bearer ${one},`,
    `Bearer  ${one}`,
    `Basic ${one}`,
    `Token ${one}`,
    `Bearer${one}`,
    `Bearer "${one}"`,
    `Bearer ${one.toUpperCase()}`,
    `Bearer ${one.slice(0, -1)}`,
    `Bearer ${one}x`,
  ];
  const ask = async (authorization: string) =>
    app.handlers["GET /api/who"](
      new Request("https://tools.example.com/api/who", {
        headers: { authorization },
      }),
      { params: Promise.resolve({ name: "" }) },
    );
  for (const one of [mine.token, token]) {
    for (const header of headers(one)) {
      const response = await ask(header).catch(() => undefined);
      // A header that can't be sent at all never arrives.
      expect([header, response?.status ?? 401]).toEqual([header, 401]);
    }
    // The header twice arrives as one, with a comma.
    const twice = new Headers();
    twice.append("authorization", `Bearer ${one}`);
    twice.append("authorization", `Bearer ${one}`);
    const response = await app.handlers["GET /api/who"](
      new Request("https://tools.example.com/api/who", { headers: twice }),
      { params: Promise.resolve({ name: "" }) },
    );
    expect(response.status).toBe(401);
    for (const header of [`Bearer ${one}`, `bearer ${one}`]) {
      expect([header, (await ask(header)).status]).toEqual([header, 200]);
    }
  }
});

test("a machine's token with an agent's beginning inside it is still a machine's", async () => {
  const mine = await machine(
    {},
    `atm_ata_${randomBytes(24).toString("base64url")}`,
  );
  expect(isAgentToken(mine.token)).toBe(false);
  expect(await (await send("GET /api/who", mine.token)).json()).toEqual({
    is: "owner",
    machine: "boris",
  });
});

// Asking: `agent-tools agent add` at POST /api/sign-ins, and the owner's answer.

/** What an agent's CLI sends when it asks. */
const claims = (token: string, more: Record<string, unknown> = {}) => ({
  tokenHash: hashOf(token),
  name: "claude-code",
  machine: "boris",
  system: "linux",
  runsAs: "claude",
  inContainer: false,
  rootBy: null,
  readsTokenHashes: [],
  ...more,
});

const postTo = (
  handler: (request: Request) => Promise<Response>,
  path: string,
  body: unknown,
) =>
  handler(
    new Request(`https://tools.example.com${path}`, {
      method: "POST",
      headers: { "x-real-ip": "203.0.113.1" },
      body: JSON.stringify(body),
    }),
  );

const getFrom = (
  handler: (request: Request) => Promise<Response>,
  path: string,
  token?: string,
) =>
  handler(
    new Request(`https://tools.example.com${path}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
  );

/** Asks as an agent's CLI does. Returns its token, and the request as the owner's page gets it from the code. */
async function askAsAgent(more?: Record<string, unknown>) {
  const token = newToken("ata_");
  const response = await postTo(
    app.ask.POST,
    "/api/sign-ins",
    claims(token, more),
  );
  expect(response.status).toBe(200);
  const { code } = await response.json();
  const found = await app.findMachineRequest(OWNER, code);
  if (typeof found === "string") throw new Error(found);
  return { token, code, ...found };
}

const agentAnswer = async (token: string) =>
  (await (await getFrom(app.ask.GET, "/api/sign-ins", token)).json()).answer;

const statusOf = async (id: string) =>
  (
    await database.query("select status from machine_requests where id = $1", [
      id,
    ])
  ).rows[0]?.status;

test("asking makes no agent and no sign-in: only the owner's Allow does, and it counts once", async () => {
  const { token, id, isAgent, code } = await askAsAgent();
  expect(isAgent).toBe(true);
  expect(code).toMatch(/^[A-Z]{4}-[A-Z]{4}$/);
  expect(await count("agents")).toBe(0);
  expect(await count("agent_sign_ins")).toBe(0);
  expect(await count("machines")).toBe(0);
  expect(await agentAnswer(token)).toBe("waiting");
  // The token opens nothing while it waits.
  for (const address of Object.keys(REACH) as Address[]) {
    expect((await send(address, token)).status).toBe(401);
  }

  const allowed = await app.allowAgentRequest(OWNER, id, null, PICKED);
  expect(allowed).toMatchObject({ emptied: [] });
  expect(await agentAnswer(token)).toBe("allowed");
  expect(codeOf(await callWith(token, LIST))).toBe("ok");
  const { rows } = await database.query(
    "select name, machine_name, runs_as, in_container, root_by, read_machine_ids, checked_at = (select date_trunc('milliseconds', created_at) from machine_requests) as checked_when_asked from agent_sign_ins",
  );
  expect(rows).toEqual([
    {
      name: "claude-code",
      machine_name: "boris",
      runs_as: "claude",
      in_container: false,
      root_by: null,
      read_machine_ids: [],
      checked_when_asked: true,
    },
  ]);

  // A second press, and a "Don't allow" after it, change nothing.
  expect(await app.allowAgentRequest(OWNER, id, null, NOTHING)).toBe("gone");
  await app.denyAgentRequest(id);
  expect(await statusOf(id)).toBe("agent_allowed");
  expect(await count("agents")).toBe(1);
  expect(codeOf(await callWith(token, LIST))).toBe("ok");
});

test("the owner's no, and time, end an ask: an Allow after either does nothing", async () => {
  const denied = await askAsAgent();
  await app.denyAgentRequest(denied.id);
  expect(await agentAnswer(denied.token)).toBe("denied");
  expect(await app.allowAgentRequest(OWNER, denied.id, null, PICKED)).toBe(
    "gone",
  );

  const late = await askAsAgent({ name: "codex" });
  await database.query(
    "update machine_requests set created_at = created_at - interval '11 minutes' where id = $1",
    [late.id],
  );
  expect(await agentAnswer(late.token)).toBe("expired");
  expect(await app.allowAgentRequest(OWNER, late.id, null, PICKED)).toBe(
    "gone",
  );
  await app.denyAgentRequest(late.id);
  expect(await statusOf(late.id)).toBe("agent_waiting");

  expect(await count("agents")).toBe(0);
  expect(await count("agent_sign_ins")).toBe(0);
  for (const { token } of [denied, late]) {
    expect((await send("GET /api/who", token)).status).toBe(401);
  }
});

test("asking again with a name that's there shows the owner the one that's there, and they decide", async () => {
  const first = await agent();
  const again = await askAsAgent();
  // Asking changed nothing for the one that's in.
  expect(codeOf(await callWith(first.token, LIST))).toBe("ok");
  expect(await agentAnswer(again.token)).toBe("waiting");
  const page = await app.readAgentRequest(OWNER, again.id);
  expect(page).toMatchObject({ agentName: "claude-code", name: "boris" });
  const there = await app.findNamed(OWNER, {
    machineName: "boris",
    name: "claude-code",
  });
  expect(there).toMatchObject({ agentId: first.agentId, isIn: true });

  // An Allow from a page that showed nobody there does nothing, and the ask waits on.
  expect(await app.allowAgentRequest(OWNER, again.id, null, PICKED)).toBe(
    "changed",
  );
  expect(await statusOf(again.id)).toBe("agent_waiting");
  expect(await agentAnswer(again.token)).toBe("waiting");
  expect(codeOf(await callWith(first.token, LIST))).toBe("ok");

  // With the one that they saw, it replaces that one, with what they pick now.
  const allowed = await app.allowAgentRequest(
    OWNER,
    again.id,
    first.agentId,
    onlyReads,
  );
  expect(allowed).not.toBe("changed");
  expect((await send("GET /api/tools", first.token)).status).toBe(401);
  expect(codeOf(await callWith(again.token, LIST))).toBe("ok");
  const add = await callWith(again.token, ADD, { text: "Milk", confirm: true });
  expect(codeOf(add)).toBe("not_allowed");
});

test("two that ask with one new name: the second Allow does nothing, and says that something changed", async () => {
  const one = await askAsAgent();
  const two = await askAsAgent();
  // Both pages showed that nobody has this name there.
  const answers = await Promise.all([
    app.allowAgentRequest(OWNER, one.id, null, PICKED),
    app.allowAgentRequest(OWNER, two.id, null, PICKED),
  ]);
  expect(answers.filter((answer) => answer === "changed")).toHaveLength(1);
  expect(await count("agents")).toBe(1);
  expect(await count("agent_sign_ins")).toBe(1);
  const [winner, loser] = answers[0] === "changed" ? [two, one] : [one, two];
  expect(await agentAnswer(winner.token)).toBe("allowed");
  expect(await agentAnswer(loser.token)).toBe("waiting");
  expect((await send("GET /api/who", loser.token)).status).toBe(401);
});

test("an ask is refused when it isn't one, and nobody learns anything from the answer", async () => {
  const token = newToken("ata_");
  const wrong = [
    { name: "Claude Code" },
    { name: "" },
    { name: "-claude" },
    { name: "claude_code" },
    { name: `a${"b".repeat(40)}` },
    { name: "cl\u0430ude" },
    { machine: "" },
    { machine: "bo\u202eris" },
    { runsAs: "" },
    { runsAs: "x".repeat(101) },
    { inContainer: "no" },
    { rootBy: "magic" },
    { rootBy: undefined },
    { readsTokenHashes: ["abc"] },
    { readsTokenHashes: undefined },
    { readsTokenHashes: null },
    { readsTokenHashes: hashOf("one") },
    // More than a machine of one person has.
    {
      readsTokenHashes: Array.from({ length: 21 }, (_, at) => hashOf(`${at}`)),
    },
    // Nothing is left of it, or too much, once it's written the one way.
    { machine: "\u3000" },
    { machine: "\ufdfa".repeat(100) },
    { tokenHash: token },
  ];
  for (const more of wrong) {
    const response = await postTo(
      app.ask.POST,
      "/api/sign-ins",
      claims(token, more),
    );
    expect([more, response.status, await response.text()]).toEqual([
      more,
      400,
      "Bad request",
    ]);
  }
  expect(await count("machine_requests")).toBe(0);
  // Unnamed is the built-in agent, so nobody may ask under that name.
  const unnamed =
    "No agent may be called unnamed. That is the built-in agent for a call that gives no name.";
  for (const name of [
    "unnamed",
    "Unnamed",
    "UNNAMED",
    " unnamed ",
    " Unnamed",
  ]) {
    const response = await postTo(
      app.ask.POST,
      "/api/sign-ins",
      claims(newToken("ata_"), { name }),
    );
    expect([name, response.status, await response.text()]).toEqual([
      name,
      400,
      unnamed,
    ]);
  }
  expect(await count("machine_requests")).toBe(0);
  // Names at their limits are fine.
  for (const name of ["a", "0", `a${"b".repeat(39)}`, "claude-code-2"]) {
    const response = await postTo(
      app.ask.POST,
      "/api/sign-ins",
      claims(newToken("ata_"), { name }),
    );
    expect([name, response.status]).toEqual([name, 200]);
  }
  // A token can ask once.
  const once = claims(newToken("ata_"));
  expect((await postTo(app.ask.POST, "/api/sign-ins", once)).status).toBe(200);
  expect((await postTo(app.ask.POST, "/api/sign-ins", once)).status).toBe(400);

  // The answer is only for the token that asked, and only for an agent's.
  const asking = await askAsAgent({ name: "codex" });
  const mine = await machine();
  for (const guess of [
    undefined,
    asking.code,
    hashOf(asking.token),
    mine.token,
  ]) {
    const response = await getFrom(app.ask.GET, "/api/sign-ins", guess);
    expect([guess, response.status]).toEqual([guess, 401]);
  }
  expect(await agentAnswer(newToken("ata_"))).toBe("expired");
});

test("an agent's ask is never a machine's: not at the machines' address, and not for the owner's connect", async () => {
  const asking = await askAsAgent();
  // The machines' address doesn't answer an agent's token, before or after.
  const before = await getFrom(
    app.asMachine.GET,
    "/api/machines",
    asking.token,
  );
  expect(before.status).toBe(401);
  // "Connect" and "Don't connect" on /device are for machines, and leave it alone.
  for (const answer of ["owner", "unnamed", "homeConnection"] as const) {
    await app.answerMachineRequest(OWNER, asking.id, answer);
  }
  await app.answerMachineRequest(OWNER, asking.id, "denied");
  expect(await statusOf(asking.id)).toBe("agent_waiting");
  expect(await count("machines")).toBe(0);
  expect(await app.answerFor(asking.token)).toBe("expired");

  // And the other way round: a machine's ask isn't an agent's.
  const machineToken = newToken("atm_");
  const response = await postTo(app.asMachine.POST, "/api/machines", {
    tokenHash: hashOf(machineToken),
    name: "laptop",
    system: "linux",
  });
  const found = await app.findMachineRequest(
    OWNER,
    (await response.json()).code,
  );
  if (typeof found === "string") throw new Error(found);
  expect(found.isAgent).toBe(false);
  expect(await app.readAgentRequest(OWNER, found.id)).toBeUndefined();
  expect(await app.allowAgentRequest(OWNER, found.id, null, PICKED)).toBe(
    "gone",
  );
  await app.denyAgentRequest(found.id);
  expect(await statusOf(found.id)).toBe("waiting");
  expect(await count("agents")).toBe(0);

  // Even with a row in `machines` under its hash, an agent's token is no machine at that address.
  await app.allowAgentRequest(OWNER, asking.id, null, PICKED);
  await machine({ name: "a trap" }, asking.token);
  const after = await getFrom(app.asMachine.GET, "/api/machines", asking.token);
  expect(after.status).toBe(401);
});

/**
 * The version before this one, `9ace8b2`, reads the same table. This is its
 * `answerMachineRequest` from `db/machine-requests.ts`, copied as it was, with
 * only the names of what it imports changed. There, whatever it connects is a
 * machine, and a machine is the owner.
 */
async function answerMachineRequestBefore(
  userId: string,
  id: string,
  answer: "connected" | "denied",
): Promise<void> {
  // The tests have no Drizzle of their own, so it's the app's.
  const { and, eq, gt, sql } = await import(
    "../apps/mcp/node_modules/drizzle-orm"
  );
  const { machineRequests, machines } = app.schema;
  const MINUTES_TO_CONNECT = 10;
  const ago = (minutes: number) =>
    sql`now() - ${`${minutes} minutes`}::interval`;
  const isInTime = gt(machineRequests.createdAt, ago(MINUTES_TO_CONNECT));
  const db = app.db;
  await db().transaction(async (transaction) => {
    const [request] = await transaction
      .update(machineRequests)
      .set({ status: answer })
      .where(
        and(
          eq(machineRequests.id, id),
          eq(machineRequests.status, "waiting"),
          isInTime,
        ),
      )
      .returning({
        tokenHash: machineRequests.tokenHash,
        name: machineRequests.name,
        system: machineRequests.system,
      });
    if (!request || answer === "denied") return;
    await transaction.insert(machines).values({ userId, ...request });
  });
}

test("the version before this one can't connect an agent that asks: its own statement finds nothing to answer", async () => {
  const asking = await askAsAgent();
  // A machine's ask, to show that the copied statement does connect what it's for.
  const machineToken = newToken("atm_");
  const response = await postTo(app.asMachine.POST, "/api/machines", {
    tokenHash: hashOf(machineToken),
    name: "laptop",
    system: "linux",
  });
  const asMachine = await app.findMachineRequest(
    OWNER,
    (await response.json()).code,
  );
  if (typeof asMachine === "string") throw new Error(asMachine);

  // The owner opens the agent's link there, and presses Connect.
  await answerMachineRequestBefore(OWNER, asking.id, "connected");
  await answerMachineRequestBefore(OWNER, asMachine.id, "connected");

  const { rows } = await database.query(
    "select name, token_hash from machines",
  );
  expect(rows).toEqual([{ name: "laptop", token_hash: hashOf(machineToken) }]);
  expect(await statusOf(asking.id)).toBe("agent_waiting");
  // Its page shows the question only for `status = 'waiting'`, and "Nothing was connected" otherwise.
  const shown = await app.readMachineRequest(asking.id);
  expect(shown?.status).not.toBe("waiting");
  expect(shown?.machineId).toBeNull();
  // And its every address looks the token up among the machines, where it isn't.
  expect(await before.machineOf(asking.token)).toBe("signed out");
  expect(before.isMachineToken(asking.token)).toBe(false);
  // Its "Don't connect" changes nothing either, so the ask is still good here.
  await answerMachineRequestBefore(OWNER, asking.id, "denied");
  expect(await app.allowAgentRequest(OWNER, asking.id, null, PICKED)).not.toBe(
    "gone",
  );
  expect(await count("machines")).toBe(1);
});

const looked = (more: Partial<Looked> = {}): Looked => ({
  checkedAt: new Date(),
  runsAs: "claude",
  inContainer: false,
  rootBy: null,
  readsOwners: false,
  ...more,
});

test("a machine is separate only when its owner said so, and while an agent is there and none found a way out", () => {
  const said = { countsAsOwner: true, saysSeparate: true };
  const unsaid = { countsAsOwner: true, saysSeparate: false };
  const apart = [[looked()], [looked(), looked({ runsAs: "codex" })]];
  const notApart = [
    ...(["root", "sudo", "docker"] as const).map((rootBy) => [
      looked(),
      looked({ runsAs: "codex", rootBy }),
    ]),
    [looked({ readsOwners: true })],
    // Two under one user can read each other's sign-in.
    [looked(), looked()],
  ];
  for (const agents of apart) {
    expect(speaksAgainstSeparate(agents)).toBe(false);
    // What agents say never makes it separate. Only the owner does.
    expect(kindOf(agents, unsaid)).toBe("open");
    expect(kindOf(agents, said)).toBe("separate");
  }
  // With no agent, nothing speaks against it, and the page shows Open all the same. His word stays saved.
  expect(speaksAgainstSeparate([])).toBe(false);
  expect(kindOf([], said)).toBe("open");
  for (const agents of notApart) {
    expect(speaksAgainstSeparate(agents)).toBe(true);
    // And what one of them found makes it open again, whatever the owner said.
    expect(kindOf(agents, unsaid)).toBe("open");
    expect(kindOf(agents, said)).toBe("open");
  }
});

test("a machine is guarded when no sign-in there counts as the owner, whatever its agents found or anybody said", () => {
  const root = looked({ rootBy: "sudo" });
  for (const agents of [[], [looked()], [root], [looked(), looked()]]) {
    for (const saysSeparate of [false, true]) {
      const set = { countsAsOwner: false, saysSeparate };
      expect(kindOf(agents, set)).toBe("guarded");
    }
  }
});

test("the reasons for a machine's kind come from the same place as the kind", () => {
  const claude = looked();
  const codex = looked({ runsAs: "codex", rootBy: "docker" });
  const twin = looked();
  const all = [claude, codex, twin];
  expect(waysOutOf(claude, all)).toEqual({
    rootBy: null,
    readsOwners: false,
    sharesUserWith: [twin],
  });
  expect(waysOutOf(codex, all)).toMatchObject({
    rootBy: "docker",
    sharesUserWith: [],
  });
  // Alone, with nothing found, there's no reason, and nothing speaks against separate.
  expect(waysOutOf(claude, [claude])).toEqual({
    rootBy: null,
    readsOwners: false,
    sharesUserWith: [],
  });
});

test("a machine is everyone who names it. It's open whatever its agents say, and one more agent only adds to what speaks against separate", async () => {
  const { listOnMachines, pageOf, pairsInContainers, pairsUnderOneUser } =
    await import("../apps/mcp/machines/on-machines");
  const on = async (userId = OWNER) => (await listOnMachines(userId)).machines;
  const boris = async () => {
    const found = (await on()).find(({ name }) => name === "boris");
    if (!found) throw new Error("Nobody is on boris.");
    return found;
  };
  const idsOf = async () => (await boris()).agents.map(({ id }) => id);
  /** Whether what was found speaks against separate. The word itself never comes from that: it's what the owner set. */
  const speaksAgainst = async () => {
    const { kind, yours, speaksAgainstSeparate: speaks } = await boris();
    expect(kind).toBe(yours.length > 0 ? "open" : "guarded");
    return speaks;
  };

  // Only the owner and Home Connection: nobody has looked, and it's open.
  const mine = await machine();
  const service = await machine({ is_home_connection: true });
  expect(await on()).toMatchObject([
    {
      name: "boris",
      system: "linux",
      kind: "open",
      speaksAgainstSeparate: false,
      agents: [],
      yours: [{ id: mine.id }],
      homeConnection: [{ id: service.id }],
    },
  ]);

  // An agent that says it has a user of its own there, and found nothing. That makes nothing separate.
  const claude = await agent();
  expect(await boris()).toMatchObject({
    kind: "open",
    speaksAgainstSeparate: false,
    agents: [
      {
        id: claude.agentId,
        name: "claude-code",
        returnsTo: "the CLI on boris, as claude",
        runsAs: "claude",
        reads: [],
      },
    ],
  });

  // One that could read the owner's sign-in speaks against it, and no other one makes that better.
  const codex = await agent({
    name: "codex",
    runsAs: "codex",
    readsTokenHashes: [hashOf(mine.token)],
  });
  expect(await boris()).toMatchObject({
    kind: "open",
    speaksAgainstSeparate: true,
    agents: [{ id: claude.agentId }, { reads: [{ id: mine.id }] }],
  });
  const aider = await agent({ name: "aider", runsAs: "aider" });
  expect(await speaksAgainst()).toBe(true);
  // Only while that sign-in works. Then nothing is left to read, and nothing there counts as the owner.
  await app.revokeMachine(OWNER, mine.id);
  expect(await boris()).toMatchObject({
    kind: "guarded",
    speaksAgainstSeparate: false,
    yours: [],
    agents: [{}, { reads: [] }, {}],
  });
  expect((await listOnMachines(OWNER)).revoked.map(({ id }) => id)).toEqual([
    mine.id,
  ]);

  // A way to root, and two under one user: each speaks against it, and goes with its agent.
  const root = await agent({ name: "root", runsAs: "r", rootBy: "sudo" });
  expect(await speaksAgainst()).toBe(true);
  await app.disconnectAgent(OWNER, root.agentId);
  expect(await speaksAgainst()).toBe(false);
  const twin = await agent({ name: "twin", runsAs: "aider" });
  expect(await speaksAgainst()).toBe(true);
  expect(
    pairsUnderOneUser((await boris()).agents).map((pair) =>
      pair.map(({ id }) => id),
    ),
  ).toEqual([[aider.agentId, twin.agentId]]);
  // In containers, nobody can tell. That's said, and counts as nothing found.
  await app.disconnectAgent(OWNER, twin.agentId);
  const inOne = { runsAs: "root", inContainer: true };
  const first = await agent({ name: "first", ...inOne });
  const second = await agent({ name: "second", ...inOne });
  const now = await boris();
  expect(now.speaksAgainstSeparate).toBe(false);
  expect(
    pairsInContainers(now.agents).map((pair) => pair.map(({ id }) => id)),
  ).toEqual([[first.agentId, second.agentId]]);
  expect(pairsUnderOneUser(now.agents)).toEqual([]);

  // One that's out isn't on it. Nor is one that the version before disconnected and left its row.
  const left = await agent({ name: "left", runsAs: "left", rootBy: "root" });
  expect(await speaksAgainst()).toBe(true);
  await database.query(
    "update agents set disconnected_at = now() where id = $1",
    [left.agentId],
  );
  expect(await count("agent_sign_ins where name = 'left'")).toBe(1);
  expect(await speaksAgainst()).toBe(false);
  expect(await idsOf()).toEqual([
    claude.agentId,
    codex.agentId,
    aider.agentId,
    first.agentId,
    second.agentId,
  ]);

  // Names are the same only if they're exactly the same.
  for (const machineName of ["Boris", "boris/", "bor is"]) {
    await agent({ machineName });
  }
  expect((await on()).map(({ name }) => name).sort()).toEqual(
    ["Boris", "bor is", "boris", "boris/"].sort(),
  );
  expect(await idsOf()).toHaveLength(5);

  // Another account's machine with the same name is another machine.
  const theirMachine = await machine({ user_id: OTHER });
  const theirs = await agent({ rootBy: "root" }, { userId: OTHER });
  await machine();
  expect(await on(OTHER)).toMatchObject([
    {
      name: "boris",
      kind: "open",
      speaksAgainstSeparate: true,
      yours: [{ id: theirMachine.id }],
      agents: [{ id: theirs.agentId }],
    },
  ]);
  expect(await speaksAgainst()).toBe(false);
  expect(await idsOf()).not.toContain(theirs.agentId);
  // The list of sign-ins itself names whose they are, whatever is made of it after.
  const listed = async (userId: string) =>
    (await app.listSignIns(userId)).map(({ agentId }) => agentId);
  expect(await listed(OTHER)).toEqual([theirs.agentId]);
  expect(await listed(OWNER)).not.toContain(theirs.agentId);
  expect(await listed(OWNER)).toHaveLength(9);

  // Its address has the name as a query, so any name leads to its page.
  expect(pageOf("boris")).toBe("/machines/one?name=boris");
  expect(pageOf("..")).toBe("/machines/one?name=..");
  expect(pageOf("a/b")).toBe("/machines/one?name=a%2Fb");
  expect(pageOf("100% ü")).toBe("/machines/one?name=100%25+%C3%BC");
  expect(pageOf("a&after=everything")).toBe(
    "/machines/one?name=a%26after%3Deverything",
  );
});

test("nobody guesses whether two containers are the same one", () => {
  const one = looked({ inContainer: true, runsAs: "root" });
  const other = looked({ inContainer: true, runsAs: "root" });
  expect(speaksAgainstSeparate([one, other])).toBe(false);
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
  "POST /api/sign-ins":
    "Anyone may ask to be let in as an agent, and gets nothing but a code.",
  "GET /api/sign-ins":
    "The answer to that, for the token that asked. It's no sign-in until the owner allows it.",
  "GET /api/clock":
    "Vercel calls it, and anybody may: it does what's due and answers nothing.",
  "GET /api/artifacts/share/[id]/[token]":
    "An exact artifact version requires its own unexpired and unrevoked download capability.",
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
  const lookUps = /\b(findMachine|seeSignIn|findSignIn)\(/;
  const users = [];
  for (const file of filesIn("apps/mcp")) {
    if (!/\.tsx?$/.test(file)) continue;
    const code = await readFile(join(HOSTED_APP, file), "utf8");
    if (lookUps.test(code.replace(/export async function \w+\(/g, ""))) {
      users.push(file);
    }
  }
  // `answerFor` only tells a machine that asked whether it's connected by now.
  // And `db/agents.ts` makes an agent of a sign-in, for `caller.ts` alone.
  expect(users.sort()).toEqual([
    "auth/caller.ts",
    "db/agents.ts",
    "db/machine-requests.ts",
  ]);
  // One file has the table of sign-ins, whoever needs one.
  const table = [];
  for (const file of filesIn("apps/mcp")) {
    if (!/\.tsx?$/.test(file) || file.startsWith("db/schema/")) continue;
    const code = await readFile(join(HOSTED_APP, file), "utf8");
    if (/\bagentSignIns\b/.test(code)) table.push(file);
  }
  expect(table).toEqual(["db/sign-ins.ts"]);
  // And only these say whose a token's hash is.
  const byHash = [];
  for (const file of filesIn("apps/mcp")) {
    if (!/\.tsx?$/.test(file) || file.startsWith("db/schema/")) continue;
    const code = await readFile(join(HOSTED_APP, file), "utf8");
    if (/\.tokenHash\b/.test(code)) byHash.push(file);
  }
  expect(byHash.sort()).toEqual([
    "db/cordons.ts",
    "db/fleet.ts",
    "db/machine-requests.ts",
    "db/machines.ts",
    "db/sign-ins.ts",
  ]);
});

test("what an agent says about itself never stands where a proven address does, on any page", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AgentPlace, FromAgent, placeRow } = await import(
    "../apps/mcp/app/agent-place"
  );
  const { placeOf, isCliPlace } = await import("../apps/mcp/db/sign-ins");
  const show = (props: Parameters<typeof AgentPlace>[0]) =>
    renderToStaticMarkup(createElement(AgentPlace, props));

  // Whatever it says, it starts as a claim. So no name makes it look proven.
  const claim = placeOf({ machineName: "boris", runsAs: "mike" });
  expect(claim).toBe("the CLI on boris, as mike");
  for (const machineName of ["", "https://claude.ai/callback", " boris"]) {
    expect(isCliPlace(placeOf({ machineName, runsAs: "" }))).toBe(true);
  }
  // Our words are in the same box as the claim, so the two are cut together.
  const said =
    '<span class="own-says">Says it&#x27;s </span>the CLI on boris, as mike</span>';
  for (const isWhole of [false, true]) {
    for (const isLabelled of [false, true]) {
      const shown = show({ text: claim, isWhole, isLabelled });
      expect(shown).toStartWith('<span class="own-address');
      expect(shown).toEndWith(said);
      expect(shown).not.toContain("Returns to");
      expect(shown).not.toContain(">at<");
    }
  }
  // An address that the owner's approval went to has no such words.
  const proven = "https://claude.ai/api/mcp/auth_callback";
  expect(show({ text: proven })).toBe(
    `<span class="ls-sr">at</span> <span class="own-address" dir="ltr">${proven}</span>`,
  );
  expect(show({ text: proven, isLabelled: true })).toBe(
    `<span>Returns to</span> <span class="own-address" dir="ltr">${proven}</span>`,
  );
  // Right after the agent's name, the words go on as a sentence, in the same box.
  expect(show({ text: claim, isAfterName: true })).toBe(
    '<span class="own-address" dir="ltr"><span class="own-says">says it&#x27;s </span>the CLI on boris, as mike</span>',
  );
  expect(show({ text: proven, isAfterName: true })).toBe(
    show({ text: proven }),
  );
  // In a list, "From" is only for an address.
  const { AgentIcon } = await import("../apps/mcp/design/worker-provider");
  const mark = (origin: string) =>
    renderToStaticMarkup(createElement(AgentIcon, { origin }));
  const from = (place: string) =>
    renderToStaticMarkup(
      createElement(FromAgent, { name: "codex", returnsTo: place }),
    );
  expect(from(claim)).toBe(
    `${mark(claim)} <span class="own-name" dir="auto">codex</span> ${show({ text: claim, isAfterName: true })}`,
  );
  expect(from(proven)).toBe(
    `${mark(proven)} From <span class="own-name" dir="auto">codex</span> ${show({ text: proven })}`,
  );
  expect(placeRow(claim).label).toBe("Says it's");
  expect(placeRow(proven).label).toBe("Returns to");

  // Refusals now go through the shared identity row, which still labels both origins.
  const { Refused } = await import("../apps/mcp/app/(modules)/agents/refused");
  for (const returnsTo of [claim, proven]) {
    const refusal = {
      userId: OWNER,
      clientId: "sample",
      name: "codex",
      returnsTo,
      issuedFor: null,
      lastTriedAt: new Date(),
    };
    expect(renderToStaticMarkup(createElement(Refused, { refusal }))).toContain(
      show({ text: returnsTo, isLabelled: true, isWhole: true }),
    );
  }

  // No page shows where an agent is by itself: all take it from that one file.
  const bare = [];
  const users = [];
  for (const file of filesIn("apps/mcp/app")) {
    if (!file.endsWith(".tsx")) continue;
    const code = await readFile(join(HOSTED_APP, "app", file), "utf8");
    if (/<Address\b[^>]*returnsTo/is.test(code)) bare.push(file);
    if (file === "agent-place.tsx") continue;
    if (/<(AgentPlace|FromAgent)\b|\bplaceRow\(/.test(code)) users.push(file);
  }
  expect(bare).toEqual([]);
  // Pages that show an agent address use the same distinction between a proven address and a claim.
  expect(users.sort()).toEqual([
    "(modules)/activity/answer-record.tsx",
    "(modules)/activity/call-row.tsx",
    "(modules)/activity/recorded-updates.tsx",
    "(modules)/agents/[id]/page.tsx",
    "(modules)/agents/paused.tsx",
    "(modules)/agents/returns-to.tsx",
    "(modules)/approvals/decisions/one.tsx",
    "(modules)/approvals/decisions/rows.tsx",
    "(modules)/approvals/delegation.tsx",
    "(modules)/approvals/inbox.tsx",
    "(modules)/approvals/request.tsx",
    "(modules)/connectors/[service]/impact.tsx",
    "(modules)/connectors/[service]/who-may-use-it.tsx",
    "(modules)/machines/one/page.tsx",
    "(modules)/specs/[...place]/reader.tsx",
    "(modules)/specs/decision-queue.tsx",
    "(modules)/specs/diffs/[id]/page.tsx",
  ]);
});

/** A form as a page sends it. A list sends its field once for each value. */
function formOf(fields: Record<string, string | string[]>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const each of [value].flat()) form.append(name, each);
  }
  return form;
}

/** Something that only this agent asked the owner about, as it waits in Approvals. Returns a way to see what Approvals says became of it. */
async function askOwnerAbout(agentId: string) {
  await suggestBy(agentId);
  const { rows } = await database.query(
    "insert into decisions (id, user_id, kind, about, encrypted_title) select gen_random_uuid(), user_id, kind, request, 'a title' from suggestions where agent_id = $1 returning id",
    [agentId],
  );
  return async (): Promise<string> =>
    (
      await database.query("select status from decisions where id = $1", [
        rows[0].id,
      ])
    ).rows[0].status;
}

test("every way to disconnect an agent takes what only it asked about out of Approvals", async () => {
  const { agents, machines, add } = app.pages;
  const ways: Record<string, (agentId: string) => Promise<unknown>> = {
    "Disconnect on the agent's page": (id) => agents.disconnect(formOf({ id })),
    "Disconnect on the machine's page": (id) =>
      machines.disconnect(formOf({ id })),
    "Sign out everything": (id) =>
      machines
        .signOutEverything(formOf({ name: "boris", agent: [id] }))
        .catch(unlessRedirected),
    async "Allow for one that takes its place"(id) {
      const { id: request } = await askAsAgent();
      const fields = { request, replaces: id, [`reads:${NOTEBOOK}`]: "allow" };
      await add.allowRequest(formOf(fields)).catch(unlessRedirected);
      expect(await count("agents where disconnected_at is null")).toBe(1);
    },
  };
  for (const [way, disconnect] of Object.entries(ways)) {
    const { agentId, token } = await agent();
    const inApprovals = await askOwnerAbout(agentId);
    expect([way, await inApprovals()]).toEqual([way, "waiting"]);
    await disconnect(agentId);
    const { status } = await send("GET /api/who", token);
    expect([way, status]).toEqual([way, 401]);
    expect([way, await inApprovals()]).toEqual([way, "gone"]);
    await database.query(
      "truncate agents, suggestions, decisions, machine_requests cascade",
    );
  }
});

test("only the one shared function disconnects an agent for a page", async () => {
  const calling = [];
  for (const file of filesIn("apps/mcp")) {
    const code = await readFile(join(HOSTED_APP, file), "utf8");
    if (/\bdisconnectAgent\b/.test(code)) calling.push(file);
  }
  expect(calling.sort()).toEqual([
    "app/(modules)/agents/disconnect.ts",
    "db/agents.ts",
  ]);
});

test("'Sign out everything' ends the owner's own sign-ins first, so they aren't what's left when it stops halfway", async () => {
  const mine = await machine();
  const { agentId, token } = await agent();
  // Nothing can disconnect an agent for now. So it stops there.
  await database.query(
    "create function stop_halfway() returns trigger language plpgsql as $$ begin raise exception 'stopped halfway'; end $$",
  );
  await database.query(
    "create trigger halfway before update on agents for each row execute function stop_halfway()",
  );
  const form = formOf({ name: "boris", machine: [mine.id], agent: [agentId] });
  const ended = await app.pages.machines
    .signOutEverything(form)
    .then(() => "all of it")
    .catch((error) => (error instanceof Redirected ? "all of it" : "a part"))
    .finally(() => database.query("drop function stop_halfway() cascade"));
  expect(ended).toBe("a part");
  expect((await send("GET /api/tools", mine.token)).status).toBe(401);
  // The agent stayed in, with only what the owner picked for it.
  expect(codeOf(await callWith(token, LIST))).toBe("ok");
});

test("a machine's name is saved in one way of writing it, so two that read the same are the same", async () => {
  /** Asks from a machine that's written like this, and returns how the request has it. */
  const savedAs = async (machine: string): Promise<string> => {
    const { id } = await askAsAgent({ machine });
    const { rows } = await database.query(
      "select name from machine_requests where id = $1",
      [id],
    );
    return rows[0].name;
  };
  const named = (machineName: string) =>
    app.findNamed(OWNER, { machineName, name: "claude-code" });

  const first = await askAsAgent({ machine: "the laptop" });
  await app.allowAgentRequest(OWNER, first.id, null, PICKED);
  const there = (await named("the laptop"))?.agentId;
  expect(there).toBeString();
  for (const machine of [
    "the  laptop",
    "the\u3000laptop",
    "the\u00a0laptop",
    "the \u2003 laptop",
    " the laptop ",
  ]) {
    const saved = await savedAs(machine);
    expect([machine, saved]).toEqual([machine, "the laptop"]);
    // So the owner's page for it finds the one that's there, and says so.
    expect([machine, (await named(saved))?.agentId]).toEqual([machine, there]);
  }
  // An accent that's written as two characters is the same letter.
  expect(await savedAs("cafe\u0301")).toBe("caf\u00e9");
  // Other letters stay other machines: a name gives no rights, so nothing is guessed.
  for (const machine of ["The laptop", "the l\u0430ptop", "the-laptop"]) {
    const saved = await savedAs(machine);
    expect(saved).toBe(machine);
    expect(await named(saved)).toBeUndefined();
  }
});

test("a token that's one agent's sign-in can't ask under another name, so no Allow ever fails for it", async () => {
  const first = await askAsAgent();
  await app.allowAgentRequest(OWNER, first.id, null, PICKED);
  // Long after, when the request is tidied away.
  await database.query("truncate machine_requests");
  const again = (more: Record<string, unknown>) =>
    postTo(app.ask.POST, "/api/sign-ins", claims(first.token, more));
  for (const more of [{ name: "codex" }, { machine: "laptop" }]) {
    const response = await again(more);
    expect([more, response.status, await response.text()]).toEqual([
      more,
      400,
      "Bad request",
    ]);
  }
  expect(await count("machine_requests")).toBe(0);
  // Under its own name it may: that replaces itself, as the owner sees on the page.
  const same = await again({});
  expect(same.status).toBe(200);
  const { code } = await same.json();
  const found = await app.findMachineRequest(OWNER, code);
  if (typeof found === "string") throw new Error(found);
  const there = (await app.findNamed(OWNER, asked("")))?.agentId ?? null;
  expect(
    await app.allowAgentRequest(OWNER, found.id, there, PICKED),
  ).toMatchObject({ emptied: [] });
  expect(codeOf(await callWith(first.token, LIST))).toBe("ok");
  expect(await count("agent_sign_ins")).toBe(1);
});

test("the page for an agent that asks names the sign-ins of the owner's that it can read, and only those that work", async () => {
  const mine = await machine();
  const second = await machine({ name: "studio" });
  const signedOut = await machine({ name: "old", revoked_at: new Date() });
  const theirs = await machine({ name: "theirs", user_id: OTHER });
  const { id } = await askAsAgent({
    readsTokenHashes: [signedOut, theirs, mine, second].map(({ token }) =>
      hashOf(token),
    ),
  });
  const reads = async () =>
    (await app.readAgentRequest(OWNER, id))?.reads.map(({ name }) => name);
  expect(await reads()).toEqual(["boris", "studio"]);
  // One that's signed out while the page is open isn't named any more.
  await app.revokeMachine(OWNER, mine.id);
  expect(await reads()).toEqual(["studio"]);
  await app.revokeMachine(OWNER, second.id);
  expect(await reads()).toEqual([]);
});

test("an agent that's paused, or that waits, doesn't get the answer of a call that was approved", async () => {
  const { token, agentId } = await agent();
  const milk = { text: "Milk", confirm: true };
  expect(codeOf(await callWith(token, ADD, milk))).toBe("approval_required");
  const { rows } = await database.query(
    "update approvals set status = 'done' returning id",
  );
  const answer = () =>
    callWith(token, "get_approval_result", { request: rows[0].id });
  const allowed = await answer();
  expect(codeOf(allowed)).toBe("ok");
  expect(messageOf(allowed)).toContain("done");

  await app.pauseAgents(OWNER);
  const paused = await answer();
  expect(codeOf(paused)).toBe("not_allowed");
  expect(messageOf(paused)).not.toContain("done");
  await app.resumeAgents(OWNER);
  expect(codeOf(await answer())).toBe("ok");

  // Only a version before this one, or one that comes later, leaves an agent like this.
  await database.query("update agents set allowed_at = null where id = $1", [
    agentId,
  ]);
  const waiting = await answer();
  expect(codeOf(waiting)).toBe("not_allowed");
  expect(messageOf(waiting)).not.toContain("done");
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

// From here: a machine where no sign-in counts as its owner. Their own sign-in
// there counts as "Unnamed", an agent with what they picked.

/** The owner's word that these sign-ins of theirs on boris count as Unnamed. */
const countAsUnnamed = (
  machineIds: string[],
  joins: string | null = null,
  picked = PICKED,
  machineName = "boris",
) => app.countAsUnnamed(OWNER, machineName, machineIds, joins, picked);

async function unnamed(more: Record<string, unknown> = {}) {
  const mine = await machine(more);
  const there = await app.findUnnamedOn(app.db(), OWNER, "boris");
  const counted = await countAsUnnamed([mine.id], there ?? null);
  if (counted === "changed") throw new Error("It changed.");
  return { ...mine, ...counted };
}

const whoIs = async (token: string) => {
  const response = await send("GET /api/who", token);
  return response.ok ? response.json() : response.status;
};

test("a sign-in that its owner made count as Unnamed is an agent's from its next call, with the same token", async () => {
  const mine = await machine();
  expect(await whoIs(mine.token)).toEqual({ is: "owner", machine: "boris" });
  expect(
    codeOf(await callWith(mine.token, DELETE, { number: 1, confirm: true })),
  ).toBe("ok");

  const counted = await countAsUnnamed([mine.id]);
  if (counted === "changed") throw new Error("It changed.");
  const { agentId } = counted;
  // The site says who it is now, and where its owner changes what it may do.
  expect(await whoIs(mine.token)).toEqual({
    is: "agent",
    name: "Unnamed",
    machine: "boris",
    runsAs: "",
    state: "allowed",
    unnamed: true,
    page: `https://tools.example.com/agents/${agentId}`,
  });
  // What the owner picked, and no more: it reads, asks before it adds, and never deletes.
  expect(codeOf(await callWith(mine.token, LIST))).toBe("ok");
  const add = await callWith(mine.token, ADD, {
    text: "Buy milk",
    confirm: true,
  });
  expect(codeOf(add)).toBe("approval_required");
  const remove = await callWith(mine.token, DELETE, {
    number: 1,
    confirm: true,
  });
  expect(codeOf(remove)).toBe("not_allowed");
  expect(notebookState.notes()).toHaveLength(1);
  const { tools } = await (await send("GET /api/tools", mine.token)).json();
  const names = tools.map(({ name }: { name: string }) => name);
  expect(names).toContain(LIST);
  expect(names).not.toContain(DELETE);
  // Its calls are an agent's in Activity, and never the owner's.
  const { rows } = await database.query(
    "select agent_id, machine_id from activity where created_at > now() - interval '1 minute' order by created_at desc limit 1",
  );
  expect(rows).toEqual([{ agent_id: agentId, machine_id: null }]);

  // One row each: the machine's is signed out, and the agent's has the hash of the same token.
  const saved = await database.query(
    "select m.revoked_at is not null as out, s.token_hash = m.token_hash as same, s.name, s.machine_name, s.runs_as, a.name as agent, a.returns_to, a.client_id like 'cli/%' as cli from machines m join agent_sign_ins s on s.from_machine_id = m.id join agents a on a.id = s.agent_id",
  );
  expect(saved.rows).toEqual([
    {
      out: true,
      same: true,
      name: "Unnamed",
      machine_name: "boris",
      runs_as: null,
      agent: "Unnamed",
      returns_to: "the CLI on boris",
      cli: true,
    },
  ]);
});

test("the version before sees a machine that's signed out, and never the owner", async () => {
  const { token } = await unnamed();
  // All that the version before does with a machine's token: it looks among the machines.
  expect(await app.findMachine(token)).toBeUndefined();
  // And as an agent's own it's nothing either, there and here: it doesn't begin like one.
  expect(isAgentToken(token)).toBe(false);
  expect(await app.seeSignIn(token, "agents")).toBeUndefined();
  expect(await app.isSignIn(token, "agents")).toBe(false);
  expect(await app.agentAnswerFor(token)).toBe("expired");
  // The version before signs a machine out and in by `revoked_at` alone. Nothing there sets it back.
});

test("a sign-in only ever loses rights: nothing makes an Unnamed one the owner's again", async () => {
  const { token, id, agentId } = await unnamed();
  const isOwner = async () => (await whoIs(token))?.is === "owner";

  // Whatever `machines` says: one that counts as Unnamed is looked up as that first.
  await database.query("update machines set revoked_at = null where id = $1", [
    id,
  ]);
  expect(await whoIs(token)).toMatchObject({ is: "agent", name: "Unnamed" });
  expect(
    codeOf(await callWith(token, DELETE, { number: 1, confirm: true })),
  ).toBe("not_allowed");
  await database.query("update machines set revoked_at = now() where id = $1", [
    id,
  ]);

  // Paused, it's paused, like every agent.
  await app.pauseAgents(OWNER);
  expect(await whoIs(token)).toMatchObject({ is: "agent", state: "paused" });
  expect(messageOf(await callWith(token, LIST))).toBe(
    "The sign-in on boris counts as Unnamed, not as its owner. All agents are paused, so it can't use any tool now. Nothing was changed. The owner resumes them at https://tools.example.com/agents.",
  );
  await app.resumeAgents(OWNER);

  await app.pages.agents.setPause(formOf({ id: agentId, pause: "pause" }));
  expect(await whoIs(token)).toMatchObject({ is: "agent", state: "paused" });
  expect(messageOf(await callWith(token, LIST))).toBe(
    "The sign-in on boris counts as Unnamed, not as its owner. The owner paused Unnamed on this machine, so it can't use any tool now. Nothing was changed. Don't retry until the owner resumes it at https://tools.example.com/agents.",
  );
  await app.pages.agents.setPause(formOf({ id: agentId, pause: "resume" }));
  // What's off names the page where its owner changes it, and nothing gets past it.
  for (const input of [
    { number: 1, confirm: true },
    { number: 1, confirm: true, as: "owner", me: true },
  ]) {
    const remove = await callWith(token, DELETE, input);
    expect(messageOf(remove)).toBe(
      `The sign-in on boris counts as Unnamed, not as its owner. Unnamed may not use ${DELETE} there. The owner can change that at https://tools.example.com/agents/${agentId}.`,
    );
  }
  expect(notebookState.notes()).toHaveLength(2);

  // The page's buttons for an agent: more permissions are an agent's, and Disconnect ends it.
  await app.resetPermissions(
    OWNER,
    agentId,
    change(
      NOTHING,
      { part: NOTEBOOK, column: "reads", setting: "allow" },
      { part: NOTEBOOK, column: "writes", setting: "allow" },
    ),
  );
  expect(await isOwner()).toBe(false);
  for (const address of ownersOnly()) {
    expect([address, (await send(address, token)).status]).toEqual([
      address,
      403,
    ]);
  }
  await app.pages.agents.disconnect(formOf({ id: agentId }));
  expect(await whoIs(token)).toBe(401);
  // Nothing lets it back in: not the button for an agent that's out, and not a new Unnamed there.
  await app.allowAgent(OWNER, agentId, PICKED);
  expect(await whoIs(token)).toBe(401);
  await unnamed();
  expect(await whoIs(token)).toBe(401);
  expect(await count("agent_sign_ins")).toBe(1);

  // No code takes `revoked_at` back: every place that sets it sets a time.
  const setting = [];
  for (const file of filesIn("apps/mcp")) {
    const code = await readFile(join(HOSTED_APP, file), "utf8");
    for (const [found] of code.matchAll(/revokedAt:[^,}\n]*/g)) {
      if (!file.startsWith("db/schema/")) setting.push(`${file} ${found}`);
    }
  }
  // Two read it, a new sign-in starts with or without it, and three set a time.
  expect(setting.map((found) => found.trim()).sort()).toEqual([
    "db/daemons.ts revokedAt: new Date()",
    "db/home-box.ts revokedAt: machines.revokedAt",
    'db/machines.ts revokedAt: as === "unnamed" ? new Date() : null',
    "db/machines.ts revokedAt: machines.revokedAt",
    "db/machines.ts revokedAt: new Date()",
    "db/machines.ts revokedAt: new Date()",
  ]);
});

test("what's only for the owner tells an Unnamed sign-in so, in words for the one who sits there", async () => {
  // The words are there for exactly the addresses that the table gives to no agent.
  const forNoAgent = (Object.keys(written) as Address[]).filter(
    (address) => written[address].allowed === "no",
  );
  expect<Address[]>(ownersOnly().sort()).toEqual(forNoAgent.sort());
  expect(Object.keys(OWNERS_ONLY).sort()).toEqual(forNoAgent.sort());

  const { token } = await unnamed();
  const named = await agent();
  for (const address of ownersOnly()) {
    const refused = await send(address, token);
    const text = await refused.text();
    const { refusal } = OWNERS_ONLY[address];
    expect([address, refused.status]).toEqual([address, 403]);
    expect(text.split("\n")).toEqual([
      "The sign-in on boris counts as Unnamed, not as you.",
      refusal("https://tools.example.com"),
    ]);
    // Whatever calls without a name reads this, an agent too. So it doesn't say how a sign-in counts as the owner.
    expect(text).not.toMatch(/count as you|agent-tools login|Count it as me/i);
    // Nor is an agent with a name told.
    const others = await (await send(address, named.token)).text();
    expect(others).toBe(
      "This is an agent's sign-in, and this is only for its owner's own.",
    );
  }
  // Each says what it can't do in a sentence of its own, with no dash and no "role" or "level".
  const words = ownersOnly().flatMap((address) => [
    OWNERS_ONLY[address].cant,
    OWNERS_ONLY[address].refusal("https://tools.example.com"),
  ]);
  expect(new Set(words).size).toBe(words.length);
  for (const sentence of words) {
    expect(sentence).not.toMatch(/[\u2013\u2014]| - |\brole\b|\blevel\b/i);
  }
});

test("only the sign-ins that the owner saw become Unnamed, and only if each is still theirs there", async () => {
  const mine = await machine();
  const second = await machine();
  const out = await machine({ revoked_at: new Date() });
  const service = await machine({ is_home_connection: true });
  const elsewhere = await machine({ name: "server" });
  const theirs = await machine({ user_id: OTHER });
  const notOne = "7d0d2c6e-0d5a-4f5e-9f52-2f0c3b8f4d11";
  // One that isn't so any more refuses all of it, also the ones that are.
  for (const id of [out.id, service.id, elsewhere.id, theirs.id, notOne]) {
    expect(await countAsUnnamed([mine.id, id])).toBe("changed");
  }
  expect(await countAsUnnamed([])).toBe("changed");
  // Nor with another Unnamed than the one that the page showed there.
  expect(await countAsUnnamed([mine.id], notOne)).toBe("changed");
  expect(await count("agents")).toBe(0);
  expect(await count("agent_sign_ins")).toBe(0);
  expect(await count("machines where revoked_at is not null")).toBe(1);
  for (const { token } of [mine, second, elsewhere]) {
    expect(await whoIs(token)).toMatchObject({ is: "owner" });
  }

  // The one that's named, and no other on the machine.
  const first = await countAsUnnamed([mine.id]);
  if (first === "changed") throw new Error("It changed.");
  expect(await whoIs(mine.token)).toMatchObject({ is: "agent" });
  expect(await whoIs(second.token)).toMatchObject({ is: "owner" });
  expect(await whoIs(service.token)).toEqual({
    is: "home-connection",
    machine: "boris",
  });
  // A second press with the same form changes nothing.
  expect(await countAsUnnamed([mine.id])).toBe("changed");
  expect(await countAsUnnamed([mine.id], first.agentId)).toBe("changed");

  // The next one joins the Unnamed that's there, with what that one may do, whatever comes with it.
  const everything = change(NOTHING, {
    part: NOTEBOOK,
    column: "writes",
    setting: "allow",
  });
  expect(await countAsUnnamed([second.id], null, everything)).toBe("changed");
  const joined = await countAsUnnamed([second.id], first.agentId, everything);
  expect(joined).toEqual({ agentId: first.agentId });
  expect(
    codeOf(await callWith(second.token, DELETE, { number: 1, confirm: true })),
  ).toBe("not_allowed");
  expect(await count("agents")).toBe(1);

  // Two at once on a machine make one Unnamed, not two.
  const [here, there] = [
    await machine({ name: "laptop" }),
    await machine({ name: "laptop" }),
  ];
  const both = await Promise.all(
    [here, there].map(({ id }) => countAsUnnamed([id], null, PICKED, "laptop")),
  );
  expect(both.filter((counted) => counted === "changed")).toHaveLength(1);
  expect(await count("agents")).toBe(2);
});

test("an agent that asked with the hash of the owner's token never gets that sign-in", async () => {
  const mine = await machine();
  // Nothing honest asks like this: it's the hash of a token that it read, not one that it made.
  const taker = await allow(mine.token, { name: "taker" });
  if (taker === "changed") throw new Error("It changed.");
  expect(await whoIs(mine.token)).toEqual({ is: "owner", machine: "boris" });
  // Its row is in the way of nothing: the sign-in becomes Unnamed, and never that agent.
  const counted = await countAsUnnamed([mine.id]);
  if (counted === "changed") throw new Error("It changed.");
  expect(await whoIs(mine.token)).toMatchObject({ name: "Unnamed" });
  expect(counted.agentId).not.toBe(taker.agentId);
  expect(await count("agent_sign_ins")).toBe(1);

  // And when the owner signs their own out instead, the token is nobody's.
  const other = await machine({ name: "server" });
  await allow(other.token, { name: "taker", machineName: "server" });
  await app.revokeMachine(OWNER, other.id);
  expect(await whoIs(other.token)).toBe(401);
});

test("each Unnamed sign-in ends alone, and the last one takes the machine's Unnamed with it", async () => {
  const { machines } = app.pages;
  const first = await unnamed();
  const second = await unnamed();
  const named = await agent();
  expect(second.agentId).toBe(first.agentId);
  const inApprovals = await askOwnerAbout(first.agentId);

  await machines.signOutUnnamed(formOf({ id: first.id }));
  expect(await whoIs(first.token)).toBe(401);
  expect(await whoIs(second.token)).toMatchObject({ name: "Unnamed" });
  expect(await whoIs(named.token)).toMatchObject({ name: "claude-code" });
  expect(await inApprovals()).toBe("waiting");
  // Not by a name, and not twice.
  await machines.signOutUnnamed(formOf({ id: first.id }));
  await machines.signOutUnnamed(formOf({ id: named.agentId }));
  expect(await whoIs(second.token)).toMatchObject({ name: "Unnamed" });

  await machines.signOutUnnamed(formOf({ id: second.id }));
  expect(await whoIs(second.token)).toBe(401);
  expect(await inApprovals()).toBe("gone");
  expect(
    await count(
      "agents where disconnected_at is not null and name = 'Unnamed'",
    ),
  ).toBe(1);
  expect(await whoIs(named.token)).toMatchObject({ name: "claude-code" });

  // "Sign out everything" ends the ones that it lists, each by its ID.
  const [third, fourth] = [await unnamed(), await unnamed()];
  await machines
    .signOutEverything(formOf({ name: "boris", unnamed: [third.id] }))
    .catch(unlessRedirected);
  expect(await whoIs(third.token)).toBe(401);
  expect(await whoIs(fourth.token)).toMatchObject({ name: "Unnamed" });
});

/** A machine that asks to be connected, as `agent-tools login` does. */
async function askAsMachine(name = "boris") {
  const token = newToken("atm_");
  const response = await postTo(app.asMachine.POST, "/api/machines", {
    tokenHash: hashOf(token),
    name,
    system: "linux",
  });
  expect(response.status).toBe(200);
  const { code } = await response.json();
  const found = await app.findMachineRequest(OWNER, code);
  if (typeof found === "string") throw new Error(found);
  return { token, ...found };
}

test("a machine that the owner connects is Unnamed, unless they pick that it counts as them", async () => {
  const { answerRequest } = app.pages.device;
  const answer = async (fields: Record<string, string>) => {
    const asking = await askAsMachine();
    expect(await app.answerFor(asking.token)).toBe("waiting");
    // As the page sends it: with the Unnamed that it showed on that machine.
    const joins = (await app.findUnnamedOn(app.db(), OWNER, "boris")) ?? "";
    await answerRequest(
      formOf({ id: asking.id, answer: "connected", joins, ...fields }),
    ).catch(unlessRedirected);
    expect(await app.answerFor(asking.token)).toBe("connected");
    return asking.token;
  };

  // Nothing picked, or anything but "Count it as me": Unnamed, which may do nothing until the owner turns something on.
  const picks: Record<string, string>[] = [
    {},
    { as: "unnamed" },
    { as: "me" },
    { as: "" },
  ];
  for (const fields of picks) {
    const token = await answer(fields);
    expect(await whoIs(token)).toMatchObject({ is: "agent", name: "Unnamed" });
    expect(await app.findMachine(token)).toBeUndefined();
    expect(codeOf(await callWith(token, LIST))).toBe("not_allowed");
  }
  // All of them are the one Unnamed of that machine.
  expect(await count("agents")).toBe(1);
  expect(await count("agent_sign_ins")).toBe(4);
  expect(await count("machines where revoked_at is null")).toBe(0);

  // "Count it as me" is the owner's own, as every sign-in was before.
  const mine = await answer({ as: "owner" });
  expect(await whoIs(mine)).toEqual({ is: "owner", machine: "boris" });
  expect(
    codeOf(await callWith(mine, DELETE, { number: 1, confirm: true })),
  ).toBe("ok");

  // Home Connection's own never meets that pick: it's only for Home Connection from the start.
  for (const as of ["owner", "unnamed"]) {
    const token = await answer({ as, for: "home-connection" });
    expect(await whoIs(token)).toEqual({
      is: "home-connection",
      machine: "boris",
    });
    expect((await send("POST /api/tools/[name]", token)).status).toBe(403);
    expect((await send("GET /api/home-box/status", token)).status).toBe(200);
  }
  expect(await count("agents")).toBe(1);

  // "Don't connect" connects nothing, whatever else the form says.
  const asking = await askAsMachine();
  await answerRequest(
    formOf({ id: asking.id, answer: "denied", as: "owner" }),
  ).catch(unlessRedirected);
  expect(await app.answerFor(asking.token)).toBe("denied");
  expect(await whoIs(asking.token)).toBe(401);
});

test("a machine that's connected as Unnamed only joins the Unnamed that the page showed", async () => {
  const { answerRequest } = app.pages.device;
  const press = async (id: string, joins: string) =>
    answerRequest(formOf({ id, answer: "connected", joins })).then(
      () => "",
      (error) => {
        unlessRedirected(error);
        return error instanceof Redirected ? error.message : "";
      },
    );

  // The page said "Starts with every tool off". Then the owner guarded that machine in another window, with deleting on Allow.
  const asking = await askAsMachine();
  const allowed = change(PICKED, { tool: DELETE, setting: "allow" });
  const guarded = await machine();
  const counted = await countAsUnnamed([guarded.id], null, allowed);
  if (counted === "changed") throw new Error("It changed.");
  expect(
    codeOf(await callWith(guarded.token, DELETE, { number: 1, confirm: true })),
  ).toBe("ok");

  // The press connects nothing, and the question is shown again.
  for (const joins of ["", "nothing like an ID", crypto.randomUUID()]) {
    expect(await press(asking.id, joins)).toBe(
      `/device?request=${asking.id}&after=changed`,
    );
    expect(await app.answerFor(asking.token)).toBe("waiting");
    expect(await whoIs(asking.token)).toBe(401);
  }
  expect(await count("agent_sign_ins")).toBe(1);
  expect(await count("machines")).toBe(1);
  expect((await app.readMachineRequest(asking.id))?.status).toBe("waiting");

  // With what the page shows now, it joins that Unnamed, and gets what the page then says.
  expect(await press(asking.id, counted.agentId)).toBe(
    `/device?request=${asking.id}`,
  );
  expect(await app.answerFor(asking.token)).toBe("connected");
  expect(await whoIs(asking.token)).toMatchObject({ name: "Unnamed" });
  expect(await count("agent_sign_ins")).toBe(2);

  // The other way around: the page showed an Unnamed, and its last sign-in was signed out since.
  const later = await askAsMachine("server");
  const there = await machine({ name: "server" });
  const was = await countAsUnnamed([there.id], null, allowed, "server");
  if (was === "changed") throw new Error("It changed.");
  await app.pages.machines.signOutUnnamed(formOf({ id: there.id }));
  expect(await press(later.id, was.agentId)).toBe(
    `/device?request=${later.id}&after=changed`,
  );
  expect(await app.answerFor(later.token)).toBe("waiting");
  // Home Connection's own sign-in joins nothing, so nothing there can have changed.
  await answerRequest(
    formOf({
      id: later.id,
      answer: "connected",
      joins: was.agentId,
      for: "home-connection",
    }),
  ).catch(unlessRedirected);
  expect(await whoIs(later.token)).toEqual({
    is: "home-connection",
    machine: "server",
  });
});

test("a sign-out from a page that's older than a Guard ends the sign-in, whatever it counts as by now", async () => {
  const { machines } = app.pages;
  // The page showed three of the owner's own. Then they guarded the machine in another window.
  const [first, second, third] = [
    await machine(),
    await machine(),
    await machine(),
  ];
  const counted = await countAsUnnamed([first.id, second.id, third.id]);
  if (counted === "changed") throw new Error("It changed.");
  for (const { token } of [first, second, third]) {
    expect(await whoIs(token)).toMatchObject({ name: "Unnamed" });
  }

  // "Revoke" on the old page ends that one, and only that one.
  await machines.revoke(formOf({ id: first.id }));
  expect(await whoIs(first.token)).toBe(401);
  expect(await whoIs(second.token)).toMatchObject({ name: "Unnamed" });
  expect(await count("agent_sign_ins")).toBe(2);
  // Pressing again, or for an ID that's nobody's, changes nothing.
  await machines.revoke(formOf({ id: first.id }));
  await machines.revoke(formOf({ id: crypto.randomUUID() }));
  expect(await count("agent_sign_ins")).toBe(2);

  // "Sign out everything" on the old page lists them as the owner's own, and ends what it listed.
  const named = await agent();
  await machines
    .signOutEverything(formOf({ name: "boris", machine: [second.id] }))
    .catch(unlessRedirected);
  expect(await whoIs(second.token)).toBe(401);
  expect(await whoIs(third.token)).toMatchObject({ name: "Unnamed" });
  expect(await whoIs(named.token)).toMatchObject({ name: "claude-code" });
  // The last one takes that machine's Unnamed with it, as its own button does.
  await machines.revoke(formOf({ id: third.id }));
  expect(await whoIs(third.token)).toBe(401);
  expect(await count("agent_sign_ins where from_machine_id is not null")).toBe(
    0,
  );
  expect(
    await count("agents where name = 'Unnamed' and disconnected_at is null"),
  ).toBe(0);

  // One that still counts as the owner ends as before, and so does Home Connection's.
  const mine = await machine();
  const service = await machine({ is_home_connection: true });
  await machines.revoke(formOf({ id: mine.id }));
  await machines.revoke(formOf({ id: service.id }));
  expect(await whoIs(mine.token)).toBe(401);
  expect(await whoIs(service.token)).toBe(401);
  expect(await whoIs(named.token)).toMatchObject({ name: "claude-code" });
});

test("another owner's press ends no sign-in that counts as Unnamed", async () => {
  const mine = await unnamed();
  const ended = await app
    .db()
    .transaction((transaction) =>
      app.forgetUnnamed(transaction, OTHER, mine.id),
    );
  expect(ended).toBeUndefined();
  expect(await app.signOutUnnamed(OTHER, mine.id)).toEqual([]);
  expect(await whoIs(mine.token)).toMatchObject({ name: "Unnamed" });
  expect(await count("agent_sign_ins")).toBe(1);
  // Their own does.
  await app.signOutUnnamed(OWNER, mine.id);
  expect(await whoIs(mine.token)).toBe(401);
});

test("a machine isn't Guarded while an agent there could read a working sign-in of the owner's", async () => {
  const { listOnMachines } = await import("../apps/mcp/machines/on-machines");
  const laptop = async () => {
    const { machines } = await listOnMachines(OWNER);
    return machines.find(({ name }) => name === "laptop");
  };
  // The owner is signed in on "server". An agent says it's on "laptop", where they have no sign-in, and its CLI could read that one.
  const server = await machine({ name: "server" });
  const reader = await agent({
    machineName: "laptop",
    readsTokenHashes: [hashOf(server.token)],
  });
  expect(await laptop()).toMatchObject({
    kind: "open",
    yours: [],
    saidSeparateAt: null,
    agents: [{ id: reader.agentId, reads: [{ id: server.id }] }],
  });
  // Another agent there that could read nothing changes nothing.
  await agent({ name: "codex", runsAs: "codex", machineName: "laptop" });
  expect((await laptop())?.kind).toBe("open");

  // Once that sign-in is out, nothing there counts as the owner.
  await app.revokeMachine(OWNER, server.id);
  expect(await laptop()).toMatchObject({
    kind: "guarded",
    agents: [{ reads: [] }, { reads: [] }],
  });

  // So is one that counts as Unnamed by now: with it, the agent can't act as the owner.
  const other = await machine({ name: "server" });
  await agent({
    name: "aider",
    runsAs: "aider",
    machineName: "desk",
    readsTokenHashes: [hashOf(other.token)],
  });
  const desk = async () =>
    (await listOnMachines(OWNER)).machines.find(({ name }) => name === "desk");
  expect((await desk())?.kind).toBe("open");
  const counted = await countAsUnnamed([other.id], null, PICKED, "server");
  if (counted === "changed") throw new Error("It changed.");
  expect(await desk()).toMatchObject({
    kind: "guarded",
    agents: [{ reads: [], readsUnnamed: true }],
  });
});

test("a machine that's connected as Unnamed ends the owner's word Separate, as any agent that gets in there", async () => {
  const { listOnMachines } = await import("../apps/mcp/machines/on-machines");
  const kind = async () =>
    (await listOnMachines(OWNER)).machines.find(({ name }) => name === "boris")
      ?.kind;
  const mine = await machine();
  const claude = await agent();
  await app.pages.machines
    .callSeparate(
      formOf({ name: "boris", machine: [mine.id], agent: [claude.agentId] }),
    )
    .catch(unlessRedirected);
  expect(await kind()).toBe("separate");
  // On another machine, it changes nothing.
  const elsewhere = await askAsMachine("server");
  await app.pages.device
    .answerRequest(formOf({ id: elsewhere.id, answer: "connected" }))
    .catch(unlessRedirected);
  expect(await kind()).toBe("separate");

  const joining = await askAsMachine();
  await app.pages.device
    .answerRequest(formOf({ id: joining.id, answer: "connected" }))
    .catch(unlessRedirected);
  expect(await whoIs(joining.token)).toMatchObject({ name: "Unnamed" });
  expect(await kind()).toBe("open");
  expect(await count("said_separate")).toBe(0);
});

test("a machine's kind is what its owner set: Open, Separate by their word, Guarded once nothing there counts as them", async () => {
  const { listOnMachines } = await import("../apps/mcp/machines/on-machines");
  const { machines, add } = app.pages;
  const boris = async () => {
    const all = await listOnMachines(OWNER);
    const found = all.machines.find(({ name }) => name === "boris");
    if (!found) throw new Error("Nobody is on boris.");
    return { ...found, revoked: all.revoked.map(({ id }) => id) };
  };
  const kind = async () => (await boris()).kind;
  const shown = async () => {
    const { yours, agents } = await boris();
    return formOf({
      name: "boris",
      machine: yours.map(({ id }) => id),
      agent: agents.map(({ id }) => id),
    });
  };
  const say = async (form: FormData) =>
    machines.callSeparate(form).catch(unlessRedirected);

  // With no agent there, their word is refused: there's nothing that it could be about.
  const mine = await machine();
  await say(await shown());
  expect(await count("said_separate")).toBe(0);
  expect(await kind()).toBe("open");

  // With one that found nothing, it's Separate once they say so, and not before.
  const claude = await agent();
  expect(await kind()).toBe("open");
  const before = await shown();
  await say(before);
  expect(await boris()).toMatchObject({
    kind: "separate",
    saidSeparateAt: expect.any(Date),
  });

  // An agent whose CLI found a way out is let in: Open again by itself, and it stays so when that one is gone.
  const asking = await askAsAgent({
    name: "codex",
    runsAs: "codex",
    rootBy: "sudo",
  });
  const fields = {
    request: asking.id,
    replaces: "",
    [`reads:${NOTEBOOK}`]: "allow",
  };
  await add.allowRequest(formOf(fields)).catch(unlessRedirected);
  expect(await boris()).toMatchObject({ kind: "open", saidSeparateAt: null });
  expect(await count("said_separate")).toBe(0);
  const { agents } = await boris();
  const codex = agents.find(({ name }) => name === "codex");
  await machines.disconnect(formOf({ id: codex?.id ?? "" }));
  expect(await boris()).toMatchObject({
    kind: "open",
    speaksAgainstSeparate: false,
  });

  // Their word is about what the page showed. A form from before says nothing about now.
  await agent({ name: "aider", runsAs: "aider" });
  await say(before);
  expect(await kind()).toBe("open");
  await say(await shown());
  expect(await kind()).toBe("separate");
  // A sign-in of theirs that comes later isn't covered by it.
  const later = await machine();
  expect(await kind()).toBe("open");
  await say(await shown());
  expect(await kind()).toBe("separate");
  // Their own button takes it back.
  await machines.takeBackSeparateFor(await shown());
  expect(await count("said_separate")).toBe(0);
  expect(await kind()).toBe("open");
  await say(await shown());
  expect(await kind()).toBe("separate");
  // It was about the agents that were there. One that's let in on another machine changes nothing.
  await agent({ name: "elsewhere", runsAs: "x", machineName: "laptop" });
  expect(await kind()).toBe("separate");
  // One that's let in here ends it in the same step, also when its CLI found nothing.
  await agent({ name: "goose", runsAs: "goose" });
  expect(await boris()).toMatchObject({
    kind: "open",
    saidSeparateAt: null,
    speaksAgainstSeparate: false,
  });
  expect(await count("said_separate")).toBe(0);
  await say(await shown());
  expect(await kind()).toBe("separate");
  // While something speaks against it, they can't say it at all.
  await agent({ name: "twin", runsAs: "aider" });
  expect(await count("said_separate")).toBe(0);
  await say(await shown());
  expect(await boris()).toMatchObject({ kind: "open", saidSeparateAt: null });
  expect(await count("said_separate")).toBe(0);

  // Guarded once no sign-in there counts as them, whatever was found. Their own are Unnamed, and not "revoked".
  const first = await countAsUnnamed([mine.id, later.id]);
  if (first === "changed") throw new Error("It changed.");
  expect(await boris()).toMatchObject({
    kind: "guarded",
    yours: [],
    revoked: [],
    unnamed: [
      { id: mine.id, agentId: first.agentId },
      { id: later.id, agentId: first.agentId },
    ],
  });
  // The agents there are the ones with a name. Unnamed isn't one of them.
  expect((await boris()).agents.map(({ name }) => name).sort()).toEqual([
    "aider",
    "claude-code",
    "goose",
    "twin",
  ]);
  expect((await boris()).agents.map(({ id }) => id)).toContain(claude.agentId);
  // One that's signed out is in the list of those that no longer work, like any other.
  await machines.signOutUnnamed(formOf({ id: mine.id }));
  expect(await boris()).toMatchObject({
    kind: "guarded",
    revoked: [mine.id],
    unnamed: [{ id: later.id }],
  });
  // A new sign-in that counts as them makes it Open again.
  await machine();
  expect(await kind()).toBe("open");
});

test("the button on the page makes the listed sign-ins Unnamed, with what the form shows", async () => {
  const { guard } = app.pages.guard;
  const mine = await machine();
  const other = await machine();
  const picked = {
    [`reads:${NOTEBOOK}`]: "allow",
    [`writes:${NOTEBOOK}`]: "off",
  };
  const press = async (fields: Record<string, string | string[]>) => {
    try {
      await guard(formOf(fields));
    } catch (error) {
      if (error instanceof Redirected) return error.message;
      return "refused";
    }
    return "nothing";
  };
  // A form without a sign-in, without settings, or with a name that no machine has changes nothing.
  expect(await press({ name: "boris", ...picked })).toBe("refused");
  expect(await press({ name: "boris", machine: mine.id })).toBe("refused");
  expect(await press({ name: "", machine: mine.id, ...picked })).toBe(
    "refused",
  );
  expect(
    await press({ name: "b".repeat(101), machine: mine.id, ...picked }),
  ).toBe("refused");
  expect(await press({ name: "server", machine: mine.id, ...picked })).toBe(
    "/machines/one/guard?name=server&problem=changed",
  );
  expect(await count("agents")).toBe(0);

  expect(await press({ name: "boris", machine: mine.id, ...picked })).toBe(
    "/machines/one?name=boris&after=guarded",
  );
  expect(codeOf(await callWith(mine.token, LIST))).toBe("ok");
  const add = await callWith(mine.token, ADD, { text: "x", confirm: true });
  expect(codeOf(add)).toBe("not_allowed");
  expect(await whoIs(other.token)).toMatchObject({ is: "owner" });

  // The other one joins it. The page showed that Unnamed, and the form names it.
  const there = await app.findUnnamedOn(app.db(), OWNER, "boris");
  expect(await press({ name: "boris", machine: other.id, ...picked })).toBe(
    "/machines/one/guard?name=boris&problem=changed",
  );
  expect(
    await press({ name: "boris", machine: other.id, joins: there ?? "" }),
  ).toBe("/machines/one?name=boris&after=guarded");
  expect(await whoIs(other.token)).toMatchObject({ name: "Unnamed" });
  expect(await count("agents")).toBe(1);
});
