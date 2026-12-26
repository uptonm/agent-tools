import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { FAKE_KEY } from "./fake-linear";
import { callAs, connectAs } from "./mcp-caller";

// One press stops every agent of an owner, and another one brings back what each could do. On a real Postgres.

const PAUSED =
  "not_allowed: The owner paused all agents, so you can't use any tool now. Nothing was changed. Don't try again until they tell you to go on.";
const COMMENT = { issue: "ENG-18", body: "Hello", confirm: true };

/** The stand-in. */
const linear = globalThis.fetch;

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** A new one for each test. */
let owner: string;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const pause = await import("../apps/mcp/db/pause");
  const requests = await import("../apps/mcp/db/approvals");
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { approve, deny, describeRequest } = await import(
    "../apps/mcp/approvals/decide"
  );
  return {
    ...agents,
    ...pause,
    ...requests,
    callTool,
    changeFields,
    approve,
    deny,
    describeRequest,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop());
afterEach(() => {
  globalThis.fetch = linear;
});

beforeEach(async () => {
  owner = `user_${randomUUID()}`;
  await app.changeFields(owner, "linear", () => ({ apiKey: FAKE_KEY }));
});

/** An agent that's in, and changes nothing in Linear without asking. */
async function letIn(): Promise<string> {
  const clientId = randomUUID();
  const returnsTo = "https://agent.example";
  await app.addAgent(owner, { clientId, name: "Muse", returnsTo });
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [clientId],
  );
  await app.allowAgent(owner, rows[0].id, standard());
  await app.changePermissions(
    owner,
    rows[0].id,
    ...columnsOf("linear", "allow", "ask"),
  );
  return rows[0].id;
}

async function callerFor(id: string) {
  const caller = await app.findAgent(owner, id);
  if (!caller) throw new Error("No such agent.");
  return caller;
}

const call = async (id: string, name: string, input: object = {}) =>
  callAs(await callerFor(id), name, input);

async function askTo(id: string, tool: string, input: object): Promise<string> {
  const { text } = await call(id, tool, input);
  expect(text).toStartWith("approval_required:");
  return text.match(/[0-9a-f-]{36}/)?.[0] ?? "";
}

const askToComment = (id: string, body = "Hello") =>
  askTo(id, "linear_comment_on_issue", { ...COMMENT, body });

/** Has `then` run before Linear answers the next look. Returns the changes that Linear gets from now on. */
function onNextLook(then: () => Promise<void>): string[] {
  const changes: string[] = [];
  let isNext = true;
  globalThis.fetch = Object.assign(
    async (...request: Parameters<typeof fetch>) => {
      const { query } = await new Request(...request).json();
      if (query.trimStart().startsWith("mutation")) changes.push(query);
      else if (isNext) {
        isNext = false;
        await then();
      }
      return linear(...request);
    },
    linear,
  );
  return changes;
}

/** What the owner's page sends when they press Approve. */
async function seenIn(request: string): Promise<string> {
  const saved = await app.readRequest(owner, request);
  return (saved && (await app.describeRequest(saved))?.seen) ?? "";
}

test("while they're paused, no agent gets anything, in every way it can call", async () => {
  const [first, second] = [await letIn(), await letIn()];
  const request = await askToComment(first);
  await app.pauseAgents(owner);
  for (const id of [first, second]) {
    for (const [name, input] of [
      ["linear_list_teams", {}],
      ["linear_comment_on_issue", COMMENT],
      ["cloudflare_list_zones", {}],
      ["no_such_tool", {}],
      ["find_tools", { query: "teams" }],
      ["call_tool", { name: "linear_list_teams" }],
      ["call_tool", { name: "linear_comment_on_issue", input: COMMENT }],
      ["get_approval_result", { request }],
    ] as const) {
      expect(await call(id, name, input)).toEqual({
        isError: true,
        text: PAUSED,
      });
    }
  }
  expect(await app.listRequests(owner, ["waiting"])).toHaveLength(1);
});

test("resuming brings back exactly what each one could do", async () => {
  const id = await letIn();
  const before = await callerFor(id);
  const namesFor = async () =>
    (await (await connectAs(await callerFor(id))).listTools()).tools.map(
      ({ name }) => name,
    );
  const tools = await namesFor();
  await app.pauseAgents(owner);
  expect(await callerFor(id)).toEqual({
    ...before,
    isPaused: true,
    isGloballyPaused: true,
  });
  // A client may keep the list, so it stays as it is.
  expect(await namesFor()).toEqual(tools);
  await app.resumeAgents(owner);
  expect(await callerFor(id)).toEqual(before);
  expect((await call(id, "linear_list_teams")).isError).toBe(false);
});

test("an individual pause preserves settings and stops an approval before it starts", async () => {
  const id = await letIn();
  const before = await callerFor(id);
  const otherOwner = `user_${randomUUID()}`;
  await app.setAgentPaused(otherOwner, id, true);
  expect(await callerFor(id)).toEqual(before);

  const request = await askTo(id, "linear_archive_issue", {
    issue: "ENG-18",
    confirm: true,
  });
  const seen = await seenIn(request);
  const changes = onNextLook(() => app.setAgentPaused(owner, id, true));
  expect(await app.approve(owner, request, seen)).toEqual({ status: "paused" });
  expect(await app.readPause(owner)).toBeUndefined();
  expect((await app.readRequest(owner, request))?.status).toBe("waiting");
  expect(changes).toEqual([]);

  await app.setAgentPaused(otherOwner, id, false);
  expect((await callerFor(id)).isPaused).toBe(true);
  await app.setAgentPaused(owner, id, false);
  expect(await callerFor(id)).toEqual(before);
  expect(await app.approve(owner, request, seen)).toMatchObject({
    status: "done",
    result: { ok: true },
  });
});

test("a request outlasts the pause: it can be denied meanwhile, and approved after it", async () => {
  const id = await letIn();
  const first = await askToComment(id, "One");
  const second = await askToComment(id, "Two");
  const seen = await seenIn(first);
  await app.pauseAgents(owner);
  expect(await app.approve(owner, first, seen)).toEqual({ status: "paused" });
  expect((await app.readRequest(owner, first))?.status).toBe("waiting");
  expect(await app.deny(owner, second)).toMatchObject({ status: "denied" });

  // The owner may change a setting meanwhile, and what no longer fits ends as always.
  await app.changePermissions(
    owner,
    id,
    ...columnsOf("linear", "allow", "allow"),
  );
  expect((await app.readRequest(owner, first))?.status).toBe("waiting");
  await app.resumeAgents(owner);
  expect(await app.approve(owner, first, seen)).toMatchObject({
    status: "done",
    result: { ok: true },
  });
});

test("a pause that comes while an approved call is still being looked up stops it", async () => {
  const id = await letIn();
  const input = { issue: "ENG-18", confirm: true };
  const request = await askTo(id, "linear_archive_issue", input);
  const seen = await seenIn(request);
  const changes = onNextLook(() => app.pauseAgents(owner));
  expect(await app.approve(owner, request, seen)).toEqual({ status: "paused" });
  expect(await app.readPause(owner)).toBeInstanceOf(Date);
  expect((await app.readRequest(owner, request))?.status).toBe("waiting");
  expect(changes).toEqual([]);

  await app.resumeAgents(owner);
  const done = { status: "done", result: { ok: true } };
  expect(await app.approve(owner, request, seen)).toMatchObject(done);
  expect(await app.approve(owner, request, seen)).toEqual({ status: "done" });
  expect(changes).toHaveLength(1);
});

test("while they're paused, Approve says so before it looks anything up", async () => {
  const id = await letIn();
  const input = { issue: "ENG-18", confirm: true };
  const request = await askTo(id, "linear_archive_issue", input);
  const seen = await seenIn(request);
  await app.pauseAgents(owner);
  let looks = 0;
  globalThis.fetch = Object.assign((...sent: Parameters<typeof fetch>) => {
    looks += 1;
    return linear(...sent);
  }, linear);
  // Whatever the page showed: it's the pause that stops it, and not a change.
  for (const shown of [seen, "what an older page showed"]) {
    expect(await app.approve(owner, request, shown)).toEqual({
      status: "paused",
    });
  }
  expect(looks).toBe(0);
  expect((await app.readRequest(owner, request))?.status).toBe("waiting");
});

test("an agent that's let in while they're paused starts once they resume", async () => {
  await app.pauseAgents(owner);
  const id = await letIn();
  expect((await call(id, "linear_list_teams")).text).toBe(PAUSED);
  await app.resumeAgents(owner);
  expect((await call(id, "linear_list_teams")).isError).toBe(false);
});

test("a second press changes nothing, and says the same time", async () => {
  expect(await app.readPause(owner)).toBeUndefined();
  await app.pauseAgents(owner);
  const since = await app.readPause(owner);
  expect(since).toBeInstanceOf(Date);
  await app.pauseAgents(owner);
  expect(await app.readPause(owner)).toEqual(since);
  await app.resumeAgents(owner);
  await app.resumeAgents(owner);
  expect(await app.readPause(owner)).toBeUndefined();
});

test("it stops neither the CLI nor another owner's agents", async () => {
  const id = await letIn();
  await app.pauseAgents(`user_${randomUUID()}`);
  expect((await call(id, "linear_list_teams")).isError).toBe(false);
  await app.pauseAgents(owner);
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'boris', 'linux', $1) returning id",
    [owner],
  );
  const cli = {
    kind: "machine",
    userId: owner,
    machineId: rows[0].id,
  } as const;
  expect(await app.callTool(cli, "cli", "linear_list_teams", {})).toMatchObject(
    { ok: true },
  );
});
