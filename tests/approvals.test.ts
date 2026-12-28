import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Setting } from "@agent-tools/internal";
import type { Pool } from "pg";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import type { AgentCaller } from "../apps/mcp/auth/caller";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { FAKE_KEY } from "./fake-linear";

// Asking the owner, deciding and answering, on a real Postgres and a fake Linear.

const COMMENT = {
  issue: "ENG-18",
  body: "Ship it, privately.",
  confirm: true,
};

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let linear: typeof fetch;
/** The bodies of the comments that reached Linear. */
const sent: string[] = [];

/** After the settings are in place. */
async function loadApp() {
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { getAnswer } = await import("../apps/mcp/approvals/answer");
  const decide = await import("../apps/mcp/approvals/decide");
  const requests = await import("../apps/mcp/db/approvals");
  const { connectionVersion } = await import(
    "../apps/mcp/approvals/connection-version"
  );
  const agents = await import("../apps/mcp/db/agents");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const connections = await import("../apps/mcp/db/connections");
  const { listCalls } = await import("../apps/mcp/db/activity");
  return {
    callTool,
    getAnswer,
    ...decide,
    ...requests,
    connectionVersion,
    ...agents,
    ...connections,
    changeFields,
    listCalls,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();

  linear = globalThis.fetch;
  const countComments = async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const { query, variables } = await new Request(input, init).json();
    if (query.includes("commentCreate")) sent.push(variables.input.body);
    return linear(input, init);
  };
  globalThis.fetch = Object.assign(countComments, linear);
}, 60_000);

afterAll(async () => {
  globalThis.fetch = linear;
  await stop();
});

beforeEach(async () => {
  sent.length = 0;
  await database.query("delete from activity");
  await database.query("delete from approvals");
  await app.changeFields(OWNER, "linear", () => ({ apiKey: FAKE_KEY }));
});

const setLinear = (agentId: string, reads: Setting, writes: Setting) =>
  app.changePermissions(OWNER, agentId, ...columnsOf("linear", reads, writes));

/** The same agent, with Linear on Allow. */
const allowed = (agent: AgentCaller): AgentCaller => ({
  ...agent,
  permissions: change(NOTHING, ...columnsOf("linear", "allow", "allow")),
});

/** A connected agent that has to ask before it changes anything in Linear. */
async function addAgent(): Promise<AgentCaller> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, 'Muse', 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID()],
  );
  await setLinear(rows[0].id, "allow", "ask");
  const agent = await app.findAgent(OWNER, rows[0].id);
  if (!agent) throw new Error("No such agent.");
  return agent;
}

const comment = (agent: AgentCaller, change: object = {}) =>
  app.callTool(agent, "mcp", "linear_comment_on_issue", {
    ...COMMENT,
    ...change,
  });

/** The ID that a refusal gives the agent. */
function idIn(result: Awaited<ReturnType<typeof comment>>): string {
  if (result.ok) throw new Error("It ran.");
  expect(result.error.code).toBe("approval_required");
  const [id] = result.error.message.match(/[0-9a-f-]{36}/) ?? [];
  if (!id) throw new Error(result.error.message);
  return id;
}

const ask = async (agent: AgentCaller, change?: object) =>
  idIn(await comment(agent, change));

const answerFor = (agent: AgentCaller, request: string) =>
  app.getAnswer(agent, { request });

/** What the owner is shown, and gives back when approving. */
async function see(id: string) {
  const request = await app.readRequest(OWNER, id);
  const shown = request && (await app.describeRequest(request));
  if (!shown) throw new Error("Nothing to approve.");
  return shown;
}

const approve = async (id: string) =>
  app.approve(OWNER, id, (await see(id)).seen);

/** For a request without a question from the service. */
const start = (id: string) =>
  app.startRequest({ userId: OWNER, id, encryptedQuestion: null });

async function rowOf(id: string) {
  const { rows } = await database.query(
    "select * from approvals where id = $1",
    [id],
  );
  return rows[0];
}

const countRequests = async () =>
  (await database.query("select count(*)::int as n from approvals")).rows[0].n;

/** As if this request had been like this for so long. */
const wait = (id: string, time: string) =>
  database.query(
    "update approvals set created_at = created_at - $2::interval, changed_at = changed_at - $2::interval, fetched_at = fetched_at - $2::interval where id = $1",
    [id, time],
  );

test("nothing is asked of the owner without confirm, or for a call that can't work", async () => {
  const agent = await addAgent();
  const refused = await comment(agent, { confirm: false });
  expect(refused).toMatchObject({
    error: {
      code: "confirmation_required",
      message: expect.stringContaining("Refusing to comment on issue ENG-18"),
    },
  });
  for (const change of [
    { body: "" },
    { confirm: "true" },
    { confirm: 1 },
    { constructor: "x" },
    { Body: "a misspelled value that would do nothing" },
  ]) {
    const result = await comment(agent, change);
    expect({ change, result }).toMatchObject({ result: { ok: false } });
  }
  await database.query("delete from connector_fields");
  expect(await comment(agent)).toMatchObject({
    error: { code: "missing_key" },
  });
  expect(await countRequests()).toBe(0);
  expect(sent).toEqual([]);
});

test("looking needs no approval", async () => {
  const agent = await addAgent();
  const { ok } = await app.callTool(agent, "mcp", "linear_get_issue", {
    issue: "ENG-18",
  });
  expect(ok).toBe(true);
  expect(await countRequests()).toBe(0);
});

test("an approved call runs, and the agent gets the tool's own answer", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  expect(sent).toEqual([]);
  expect(await answerFor(agent, id)).toMatchObject({
    ok: true,
    output: { status: "waiting" },
  });
  expect(await see(id)).toMatchObject({
    action: "comment on issue ENG-18",
    preview: undefined,
  });

  const decision = await approve(id);
  expect(decision).toMatchObject({ status: "done", result: { ok: true } });
  expect(sent).toEqual([COMMENT.body]);
  const answer = await answerFor(agent, id);
  const direct = await app.callTool(
    allowed(agent),
    "mcp",
    "linear_comment_on_issue",
    COMMENT,
  );
  if (!answer.ok || !direct.ok) throw new Error("It failed.");
  expect(Object.keys(Object(answer.output))).toEqual(
    Object.keys(Object(direct.output)),
  );
  expect(answer.output).toEqual(
    "result" in decision && decision.result?.ok
      ? decision.result.output
      : undefined,
  );
});

test("a call is saved, shown, compared and run as the tool reads it, not as the agent typed it", async () => {
  const agent = await addAgent();
  const id = await ask(agent, { issue: " eng-18", body: "  Ship it.\n\n" });
  expect(await app.readRequest(OWNER, id)).toMatchObject({
    input: { issue: "ENG-18", body: "Ship it.", confirm: true },
  });
  // The same call, typed in another way.
  expect(await ask(agent, { body: "Ship it.  " })).toBe(id);
  await approve(id);
  expect(sent).toEqual(["Ship it."]);
});

test("a request from before a deploy that the tool now reads in another way is cancelled", async () => {
  const agent = await addAgent();
  // As the version before this one saved it.
  const save = async (input: object) => {
    const saved = await app.saveRequest({
      userId: OWNER,
      agentId: agent.agentId,
      service: "linear",
      tool: "linear_comment_on_issue",
      input,
      connection: await app.connectionVersion(OWNER, "linear"),
    });
    return saved?.id ?? "";
  };
  for (const change of [
    { body: " Ship it." },
    { issue: "eng-18" },
    { renamed: "x" },
  ]) {
    const id = await save({ ...COMMENT, ...change });
    expect(await app.approve(OWNER, id, "seen")).toEqual({
      status: "cancelled",
    });
    expect(await answerFor(agent, id)).toMatchObject({
      output: { message: expect.stringContaining("the tool changed") },
    });
  }
  expect(sent).toEqual([]);
  // One that it reads as it was saved still runs.
  const { confirm, body, issue } = COMMENT;
  await approve(await save({ confirm, body, issue }));
  expect(sent).toEqual([body]);
});

test("the tool's own failure is the answer too", async () => {
  const agent = await addAgent();
  const id = await ask(agent, { issue: "ENG-999" });
  await approve(id);
  const answer = await answerFor(agent, id);
  const direct = await app.callTool(
    allowed(agent),
    "mcp",
    "linear_comment_on_issue",
    { ...COMMENT, issue: "ENG-999" },
  );
  expect(direct.ok).toBe(false);
  expect(answer).toEqual(direct);
});

test("a denied call never runs, and the agent hears no", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  expect(await app.deny(OWNER, id)).toEqual({ status: "denied" });
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "denied" });
  expect(await answerFor(agent, id)).toMatchObject({
    output: { status: "denied" },
  });
  expect((await rowOf(id)).encrypted_input).toBeNull();
  expect(sent).toEqual([]);
});

test("a request runs out after a day", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  await wait(id, "23 hours 59 minutes");
  expect(await answerFor(agent, id)).toMatchObject({
    output: { status: "waiting" },
  });
  await wait(id, "2 minutes");
  // Even before anything tidied up.
  expect(await start(id)).toBeUndefined();
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "expired" });
  expect(await answerFor(agent, id)).toMatchObject({
    output: { status: "expired" },
  });
  expect((await rowOf(id)).encrypted_input).toBeNull();
  expect(sent).toEqual([]);
});

test("many presses at the same moment run it once", async () => {
  const agent = await addAgent();
  for (let round = 0; round < 5; round++) {
    sent.length = 0;
    const id = await ask(agent, { body: `Round ${round}` });
    const { seen } = await see(id);
    const presses = await Promise.all([
      ...Array.from({ length: 20 }, () => app.approve(OWNER, id, seen)),
      ...Array.from({ length: 5 }, () =>
        comment(agent, { body: `Round ${round}` }),
      ),
    ]);
    expect(sent).toEqual([`Round ${round}`]);
    expect(presses.filter((each) => "result" in each)).toHaveLength(1);
    expect(await app.approve(OWNER, id, seen)).toEqual({ status: "done" });
    expect(sent).toHaveLength(1);
  }
});

test("approve and deny at the same moment: one of them counts", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  await Promise.all([
    app.approve(OWNER, id, seen),
    app.deny(OWNER, id),
    app.approve(OWNER, id, seen),
  ]);
  const { status } = await rowOf(id);
  expect(["done", "denied"]).toContain(status);
  expect(sent).toHaveLength(status === "done" ? 1 : 0);
});

test("a server that stops halfway leaves a call that may have run, and nothing runs it again", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  // What is left when the server stops right after it started.
  expect(await start(id)).toBeString();
  expect(await start(id)).toBeUndefined();
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "running" });
  expect(await ask(agent)).toBe(id);
  expect(await answerFor(agent, id)).toMatchObject({
    output: { status: "running" },
  });

  await wait(id, "11 minutes");
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "unknown" });
  expect(await app.deny(OWNER, id)).toEqual({ status: "unknown" });
  // The owner still sees which call it was.
  expect((await app.readRequest(OWNER, id))?.input).toEqual(COMMENT);
  expect(await ask(agent)).toBe(id);
  expect(await answerFor(agent, id)).toMatchObject({
    output: {
      status: "unknown",
      message: expect.stringContaining("It may have run"),
    },
  });
  expect(sent).toEqual([]);

  await wait(id, "25 hours");
  await app.tidyRequests();
  expect((await rowOf(id)).encrypted_input).toBeNull();
});

test("an answer that comes after all still counts", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  await start(id);
  await wait(id, "11 minutes");
  await app.tidyRequests();
  const request = await app.readRequest(OWNER, id);
  if (!request) throw new Error("It's gone.");
  await app.finishRequest(request, { ok: true, output: "late" });
  expect(await answerFor(agent, id)).toEqual({ ok: true, output: "late" });
});

test("a repeated call gets the request that exists, until the agent has its answer", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { issue, body, confirm } = COMMENT;
  const again = await app.callTool(agent, "mcp", "linear_comment_on_issue", {
    confirm,
    body,
    issue,
  });
  expect(idIn(again)).toBe(id);
  expect(await ask(agent, { body: "Another" })).not.toBe(id);
  expect(await ask(await addAgent())).not.toBe(id);

  await approve(id);
  expect(await ask(agent)).toBe(id);
  await answerFor(agent, id);
  expect(await ask(agent)).not.toBe(id);
  expect(sent).toEqual([COMMENT.body]);
});

test("a call whose preview fails is never saved, and a repeated one isn't looked up again", async () => {
  const agent = await addAgent();
  const archive = (issue: string) =>
    app.callTool(agent, "mcp", "linear_archive_issue", {
      issue,
      confirm: true,
    });
  // The owner only gets what they could approve.
  const missing = await archive("ENG-404");
  expect(missing).toMatchObject({ ok: false, error: { code: "not_found" } });
  expect(await countRequests()).toBe(0);

  const id = idIn(await archive("ENG-18"));
  const counted = globalThis.fetch;
  let looks = 0;
  globalThis.fetch = Object.assign((...sent: Parameters<typeof fetch>) => {
    looks += 1;
    return counted(...sent);
  }, counted);
  try {
    // It's found by what was sent, before anything is asked of Linear again.
    expect(idIn(await archive("ENG-18"))).toBe(id);
  } finally {
    globalThis.fetch = counted;
  }
  expect(looks).toBe(0);
  expect(await countRequests()).toBe(1);
});

test("the same call sent many times at once is one request", async () => {
  const agent = await addAgent();
  const ids = await Promise.all(Array.from({ length: 10 }, () => ask(agent)));
  expect(new Set(ids).size).toBe(1);
  expect(await countRequests()).toBe(1);
});

test("an agent can have ten requests waiting, and others aren't in its way", async () => {
  const agent = await addAgent();
  const results = await Promise.all(
    Array.from({ length: 15 }, (_, number) =>
      comment(agent, { body: `Number ${number}` }),
    ),
  );
  const codes = results.map((each) => (each.ok ? "ok" : each.error.code));
  expect(codes.filter((code) => code === "approval_required")).toHaveLength(10);
  expect(codes.filter((code) => code === "rate_limited")).toHaveLength(5);
  expect(await countRequests()).toBe(10);

  await ask(await addAgent());
  const { rows } = await database.query(
    "select id from approvals where agent_id = $1 limit 1",
    [agent.agentId],
  );
  await app.deny(OWNER, rows[0].id);
  await ask(agent, { body: "One more" });
});

test.each([
  ["disconnected", (id: string) => app.disconnectAgent(OWNER, id)],
  ["set to only read", (id: string) => setLinear(id, "allow", "off")],
  ["set to off", (id: string) => setLinear(id, "off", "off")],
  [
    "set to off for this one tool",
    (id: string) =>
      app.changePermissions(OWNER, id, {
        ...{ tool: "linear_comment_on_issue", setting: "off" },
      }),
  ],
  [
    "set to off and back to ask",
    async (id: string) => {
      await setLinear(id, "allow", "off");
      await setLinear(id, "allow", "ask");
    },
  ],
  [
    "disconnected, let back in and set to ask again",
    async (id: string) => {
      await app.disconnectAgent(OWNER, id);
      await app.allowAgent(OWNER, id, standard());
      const agent = await app.findAgent(OWNER, id);
      // Linear is connected, and starts with this. It's for changes, too.
      expect(agent?.permissions.columns.get("linear")?.writes).toBe("allow");
      expect(await app.listRequests(OWNER, ["waiting"])).toEqual([]);
      await setLinear(id, "allow", "ask");
    },
  ],
])("nothing runs for an agent that was %s since", async (_, change) => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  await change(agent.agentId);
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "cancelled" });
  expect(await answerFor(agent, id)).toMatchObject({
    output: { status: "cancelled" },
  });
  expect((await rowOf(id)).encrypted_input).toBeNull();
  expect(sent).toEqual([]);
});

test("a call that was on its way during a disconnect isn't saved", async () => {
  const agent = await addAgent();
  await app.disconnectAgent(OWNER, agent.agentId);
  // It was still connected when the call came in.
  expect(await comment(agent)).toMatchObject({
    error: { code: "not_allowed" },
  });
  await app.allowAgent(OWNER, agent.agentId, standard());
  expect(await app.listRequests(OWNER, ["waiting"])).toEqual([]);
});

test("the setting is read again when an approved call runs, whatever ended its requests", async () => {
  const agent = await addAgent();
  for (const change of [
    "update agent_columns set writes = 'off' where agent_id = $1",
    "delete from agent_columns where agent_id = $1",
    "insert into agent_tools values ($1, 'linear_comment_on_issue', 'off')",
    // As the versions before this one do it.
    "update agent_part_levels set level = 'read' where agent_id = $1",
    "delete from agent_part_levels where agent_id = $1",
    "update agent_levels set level = 'read' where agent_id = $1",
    "delete from agent_levels where agent_id = $1",
    "update agents set disconnected_at = now() where id = $1",
  ]) {
    const id = await ask(agent, { body: change });
    const { seen } = await see(id);
    await database.query(change, [agent.agentId]);
    expect(await app.approve(OWNER, id, seen)).toEqual({ status: "cancelled" });
    await app.changePermissions(
      OWNER,
      agent.agentId,
      ...columnsOf("linear", "allow", "ask"),
      { tool: "linear_comment_on_issue", setting: undefined },
    );
  }
  expect(sent).toEqual([]);
});

test("another setting that still allows it, or another service, changes nothing", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  await app.changePermissions(
    OWNER,
    agent.agentId,
    ...columnsOf("github", "off", "off"),
  );
  await app.changeFields(OWNER, "vercel", () => ({ team: "new" }));
  await setLinear(agent.agentId, "allow", "allow");
  expect(await approve(id)).toMatchObject({ status: "done" });
});

test("a call that already asked isn't made again on Allow until the agent has the answer", async () => {
  const agent = await addAgent();
  const now = allowed(agent);
  // Otherwise it would run now, and once more with the owner's yes.
  const id = await ask(agent);
  expect(await ask(now)).toBe(id);
  expect(sent).toEqual([]);
  expect(await approve(id)).toMatchObject({ status: "done" });
  expect(await ask(now)).toBe(id);
  expect(sent).toHaveLength(1);
  expect((await answerFor(now, id)).ok).toBe(true);
  expect((await comment(now)).ok).toBe(true);
  expect(sent).toHaveLength(2);

  // Their no holds just as long.
  const other = await ask(agent, { body: "Another" });
  await app.deny(OWNER, other);
  expect(await ask(now, { body: "Another" })).toBe(other);
  expect(sent).toHaveLength(2);
});

test.each([
  [
    "connected again",
    () => app.changeFields(OWNER, "linear", () => ({ apiKey: FAKE_KEY })),
  ],
  [
    "given another setting",
    () => app.changeFields(OWNER, "linear", () => ({ defaultTeam: "OPS" })),
  ],
  [
    "disconnected",
    async () => {
      await database.query("delete from connector_fields");
    },
  ],
])("nothing runs for a service that was %s since", async (_, change) => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  await change();
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "cancelled" });
  expect(sent).toEqual([]);
});

test("nothing is asked or runs for a service whose app was taken off the server", async () => {
  // Instead of the key, because a key from before Connect buttons needs no app.
  await database.query("delete from connector_fields");
  await app.saveConnection(OWNER, "linear", { accessToken: "token" });
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  const { LINEAR_CLIENT_ID } = process.env;
  process.env.LINEAR_CLIENT_ID = "";
  try {
    expect(await app.approve(OWNER, id, seen)).toEqual({ status: "cancelled" });
    expect(await comment(agent)).toMatchObject({
      error: { code: "invalid_input", message: "No such tool." },
    });
  } finally {
    process.env.LINEAR_CLIENT_ID = LINEAR_CLIENT_ID;
    await app.removeConnection(OWNER, "linear");
  }
  expect(sent).toEqual([]);
});

test("an approval counts only for what the owner was shown", async () => {
  const agent = await addAgent();
  const one = await ask(agent, { body: "One" });
  const two = await ask(agent, { body: "Two" });
  const { seen } = await see(one);
  expect(await app.approve(OWNER, two, seen)).toEqual({ status: "changed" });
  expect(await app.approve(OWNER, two, "")).toEqual({ status: "changed" });
  expect((await rowOf(two)).status).toBe("waiting");
  expect(sent).toEqual([]);
});

test("a request is only for its own agent and its own owner", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', $2) returning id",
    [OWNER, randomUUID()],
  );
  const machine = {
    kind: "machine",
    userId: OWNER,
    machineId: rows[0].id,
  } as const;
  for (const caller of [await addAgent(), machine]) {
    expect(await app.getAnswer(caller, { request: id })).toMatchObject({
      error: { code: "not_found" },
    });
  }
  for (const input of [{}, { request: "x" }, { request: id, more: 1 }, null]) {
    expect(await app.getAnswer(agent, input)).toMatchObject({
      error: { code: "invalid_input" },
    });
  }
  for (const decide of [
    () => app.approve("user_other", id, seen),
    () => app.deny("user_other", id),
  ]) {
    await expect(decide()).rejects.toThrow("There is no such request.");
  }
  expect((await rowOf(id)).status).toBe("waiting");
  expect(sent).toEqual([]);
});

test("the values and the answer are encrypted, and only open in their own row", async () => {
  const agent = await addAgent();
  const other = await ask(agent, { body: "Another" });
  for (const change of [
    "encrypted_input = (select encrypted_input from approvals where id = $2)",
    "tool = 'linear_update_issue' where id != $2",
    `agent_id = '${(await addAgent()).agentId}' where id != $2`,
  ]) {
    const id = await ask(agent, { body: change });
    expect(JSON.stringify(await rowOf(id))).not.toContain(change);
    const where = change.includes("where id !=") ? "and" : "where";
    await database.query(`update approvals set ${change} ${where} id = $1`, [
      id,
      other,
    ]);
    await expect(app.readRequest(OWNER, id)).rejects.toThrow();
  }

  const id = await ask(agent);
  await approve(id);
  const row = await rowOf(id);
  expect(row.encrypted_input).toBeNull();
  const bytes = Buffer.from(row.encrypted_result, "base64").toString("latin1");
  expect(row.encrypted_result + bytes).not.toContain("comment");
});

test("the owner is never asked about more than they can read", async () => {
  const agent = await addAgent();
  await ask(agent, { body: "x".repeat(19_990) });
  expect(await comment(agent, { body: "x".repeat(20_001) })).toMatchObject({
    error: {
      code: "invalid_input",
      message: expect.stringContaining("The limit is 20000. It didn't run."),
    },
  });
  expect(await countRequests()).toBe(1);
});

test("an answer is deleted an hour after the agent got it, or a day after it came", async () => {
  const agent = await addAgent();
  const [fetched, forgotten] = [
    await ask(agent),
    await ask(agent, { body: "Another" }),
  ];
  await approve(fetched);
  await approve(forgotten);
  const answer = await answerFor(agent, fetched);
  await wait(fetched, "59 minutes");
  expect(await answerFor(agent, fetched)).toEqual(answer);
  await wait(fetched, "2 minutes");
  await wait(forgotten, "23 hours");
  await app.tidyRequests();
  expect((await rowOf(fetched)).encrypted_result).toBeNull();
  expect((await rowOf(forgotten)).encrypted_result).not.toBeNull();
  await wait(forgotten, "2 hours");
  expect(await answerFor(agent, forgotten)).toMatchObject({
    output: { status: "done", message: expect.stringContaining("deleted") },
  });

  await wait(fetched, "30 days");
  await app.tidyRequests();
  expect(await rowOf(fetched)).toBeUndefined();
});

test("repeated approval cleanup leaves the visible version stable after it wipes old answers", async () => {
  const { pageVersion } = await import("../apps/mcp/db/decisions");
  const agent = await addAgent();
  const id = await ask(agent);
  await approve(id);
  await answerFor(agent, id);
  await wait(id, "2 hours");
  const before = await pageVersion(OWNER, "approvals");

  await app.tidyRequests();
  expect((await rowOf(id)).encrypted_result).toBeNull();
  const cleaned = await pageVersion(OWNER, "approvals");
  expect(cleaned).not.toBe(before);

  for (let repeat = 0; repeat < 3; repeat++) {
    await app.tidyRequests();
    expect(await pageVersion(OWNER, "approvals")).toBe(cleaned);
  }
});

test("the log keeps what it kept before, and names the request", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  await approve(id);
  const { rows } = await database.query(
    "select agent_id, via, tool, input, error_code, approval_id from activity order by created_at",
  );
  const call = {
    agent_id: agent.agentId,
    via: "mcp",
    tool: "linear_comment_on_issue",
    input: { issue: "ENG-18", body: "(19 characters)", confirm: true },
    approval_id: id,
  };
  expect(rows).toEqual([
    { ...call, error_code: "approval_required" },
    { ...call, error_code: null },
  ]);
});

/** Has the database refuse some changes to a table while `run` runs. Returns what the server logged meanwhile. */
async function whileRefusing(
  { table, when }: { table: string; when: string },
  run: () => Promise<void>,
): Promise<string> {
  const log = spyOn(console, "error").mockImplementation(() => {});
  await database.query(`
    create function refuse() returns trigger language plpgsql as
      $$ begin raise exception 'No: %', new; end $$;
    create trigger refuse before insert or update on ${table}
      for each row when (${when}) execute function refuse()`);
  try {
    await run();
    return log.mock.calls.map((call) => Bun.inspect(call)).join("\n");
  } finally {
    await database.query("drop function refuse cascade");
    log.mockRestore();
  }
}

test("what a call came to gets back when the log can't be written", async () => {
  const agent = allowed(await addAgent());
  const lines = await whileRefusing(
    { table: "activity", when: "true" },
    async () => {
      expect((await comment(agent)).ok).toBe(true);
      expect(sent).toEqual([COMMENT.body]);
      expect(await comment(agent, { issue: "ENG-999" })).toMatchObject({
        error: { code: "not_found" },
      });
      await app.callTool(agent, "mcp", "my private words", {});
    },
  );
  expect(lines).toContain("linear_comment_on_issue (ok)");
  expect(lines).toContain("linear_comment_on_issue (not_found)");
  expect(lines).toContain("P0001");
  // Neither what was sent nor what came back.
  for (const text of ["ENG-", "privately", "private words", OWNER]) {
    expect(lines).not.toContain(text);
  }
});

test("a change is in the log before it runs, and only once after it", async () => {
  const agent = allowed(await addAgent());
  const { fetch } = globalThis;
  const during: unknown[] = [];
  const look = async (...asked: Parameters<typeof fetch>) => {
    during.push(...(await app.listCalls(OWNER)));
    return fetch(...asked);
  };
  globalThis.fetch = Object.assign(look, fetch);
  const result = await comment(agent).finally(() => {
    globalThis.fetch = fetch;
  });
  expect(result.ok).toBe(true);
  expect(during[0]).toMatchObject({
    tool: "linear_comment_on_issue",
    agent: "Muse",
    errorCode: "unfinished",
    errorMessage: expect.stringContaining("may have changed something"),
  });
  const calls = await app.listCalls(OWNER);
  expect(calls).toMatchObject([{ errorCode: null, errorMessage: null }]);

  // The server stops before the end, or the database does.
  await whileRefusing(
    { table: "activity", when: "new.error_code is null" },
    async () => {
      expect((await comment(agent)).ok).toBe(true);
    },
  );
  expect((await app.listCalls(OWNER))[0]).toMatchObject({
    errorCode: "unfinished",
  });
});

test("a log that hangs holds nobody up for long", async () => {
  const agent = allowed(await addAgent());
  const log = spyOn(console, "error").mockImplementation(() => {});
  const other = await database.connect();
  await other.query("begin; lock table activity in access exclusive mode");
  const result = await Promise.race([comment(agent), Bun.sleep(8_000)]);
  await other.query("rollback");
  other.release();
  log.mockRestore();
  expect(result).toMatchObject({ ok: true });
  // It's still there in the end.
  while ((await app.listCalls(OWNER)).length === 0) await Bun.sleep(20);
}, 20_000);

test("the server's log says which tool failed unexpectedly, and not with what", async () => {
  const agent = await addAgent();
  const log = spyOn(console, "error").mockImplementation(() => {});
  await database.query("alter table connector_fields rename to gone");
  const results = [
    await app.callTool(agent, "mcp", "linear_get_issue", { issue: "ENG-18" }),
    await comment(agent),
  ];
  await database.query("alter table gone rename to connector_fields");
  const lines = log.mock.calls.map((each) => each.map(String).join(" "));
  log.mockRestore();
  for (const result of results) {
    expect(result).toMatchObject({ ok: false, error: { code: "internal" } });
  }
  // 42P01 is Postgres's code for a table that isn't there.
  expect(lines).toEqual([
    expect.stringMatching(/^linear_get_issue failed: \w+ \(42P01\)\n {4}at /),
    expect.stringMatching(
      /^linear_comment_on_issue failed: \w+ \(42P01\)\n {4}at /,
    ),
  ]);
  for (const text of [OWNER, "ENG-18", COMMENT.body, "params"]) {
    expect(lines.join()).not.toContain(text);
  }
});

test("text that Postgres can't keep doesn't stop the log", async () => {
  const agent = allowed(await addAgent());
  const { fetch } = globalThis;
  const refuse = async () =>
    Response.json({ data: null, errors: [{ message: "Bad\0 \ud800words" }] });
  globalThis.fetch = Object.assign(refuse, fetch);
  const failed = await comment(agent).finally(() => {
    globalThis.fetch = fetch;
  });
  // The caller gets it as it came.
  expect(failed).toMatchObject({
    error: { message: "Linear: Bad\0 \ud800words" },
  });
  const unknown = { "a\0b": "c\0", "\ud800": 1 };
  expect(
    await app.callTool(agent, "mcp", "linear\0_x\ud800", unknown),
  ).toMatchObject({ error: { message: "No such tool." } });

  const { rows } = await database.query(
    "select tool, input::text, error_message from activity order by created_at",
  );
  expect(rows).toEqual([
    {
      tool: "linear_comment_on_issue",
      input: '{"issue":"ENG-18","body":"(19 characters)","confirm":true}',
      error_message: "Linear: Bad\ufffd \ufffdwords",
    },
    {
      tool: "linear\ufffd_x\ufffd",
      input: '{"a\\u0000b":"(2 characters)","\\ud800":"(hidden)"}',
      error_message: "No such tool.",
    },
  ]);
  expect(await app.listCalls(OWNER)).toHaveLength(2);
});

test("an approved call that ran is finished, even when that takes a few tries", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  // Not `tries`: that's a table of Tasks.
  await database.query("create sequence tries_to_finish");
  const lines = await whileRefusing(
    {
      table: "approvals",
      when: "new.status = 'done' and nextval('tries_to_finish') < 3",
    },
    async () => {
      expect(await app.approve(OWNER, id, seen)).toMatchObject({
        status: "done",
        result: { ok: true },
      });
    },
  );
  await database.query("drop sequence tries_to_finish");
  expect(lines).toBe("");
  expect((await rowOf(id)).status).toBe("done");
  expect((await answerFor(agent, id)).ok).toBe(true);
  expect(sent).toEqual([COMMENT.body]);
}, 20_000);

test("an approved call whose end can't be saved never runs again", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  const lines = await whileRefusing(
    { table: "approvals", when: "new.status = 'done'" },
    async () => {
      expect(await app.approve(OWNER, id, seen)).toMatchObject({
        status: "done",
        result: { ok: true },
      });
      expect(await app.approve(OWNER, id, seen)).toEqual({ status: "running" });
      expect(await ask(agent)).toBe(id);
    },
  );
  expect(lines).toContain("linear_comment_on_issue");
  expect(lines).not.toContain("ENG-");
  await wait(id, "11 minutes");
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "unknown" });
  expect(await answerFor(agent, id)).toMatchObject({
    output: { message: expect.stringContaining("may have run") },
  });
  expect(sent).toEqual([COMMENT.body]);
}, 20_000);

test("a call doesn't run when it can't be saved that it starts", async () => {
  const agent = await addAgent();
  const id = await ask(agent);
  const { seen } = await see(id);
  await whileRefusing(
    { table: "approvals", when: "new.status = 'running'" },
    async () => {
      await expect(app.approve(OWNER, id, seen)).rejects.toThrow();
    },
  );
  expect(sent).toEqual([]);
  expect((await rowOf(id)).status).toBe("waiting");
  expect(await app.approve(OWNER, id, seen)).toMatchObject({ status: "done" });
  expect(sent).toEqual([COMMENT.body]);
});
