import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  spyOn,
  test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { ServiceAsks, type ToolResult } from "@agent-tools/internal";
import type { Pool } from "pg";
import type { AgentCaller } from "../apps/mcp/auth/caller";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import "./fake-google";
import { drafts, sent, servers } from "./fake-google-servers";
import { accessTo, GOOGLE_CLIENT } from "./fake-google-sign-in";
import { connectAs } from "./mcp-caller";

/** Google asks the owner something itself about what an agent wants to do. On a real Postgres. */

const SEND = "google_gmail_send_message";
const MAIL = {
  to: "ann@example.com",
  subject: "Tonight",
  body: "My private words",
  confirm: true,
};
const YES = "ALLOW_ONCE";
const NO = "DENY_ONCE";

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let agent: AgentCaller;
const fake = globalThis.fetch;

/** After the settings are in place. */
async function loadApp() {
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { getAnswer } = await import("../apps/mcp/approvals/answer");
  const decide = {
    ...(await import("../apps/mcp/approvals/decide")),
    ...(await import("../apps/mcp/approvals/look")),
  };
  const requests = await import("../apps/mcp/db/approvals");
  const { sendBack } = await import("../apps/mcp/db/send-back");
  const agents = await import("../apps/mcp/db/agents");
  const pause = await import("../apps/mcp/db/pause");
  const { saveConnection } = await import("../apps/mcp/db/connections");
  const { findTool } = await import("../apps/mcp/calls/run-tool");
  return {
    callTool,
    getAnswer,
    ...decide,
    ...requests,
    sendBack,
    ...agents,
    ...pause,
    saveConnection,
    findTool,
  };
}

const connect = () =>
  app.saveConnection(OWNER, "google", { accessToken: accessTo() });

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: GOOGLE_CLIENT.clientId,
    GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT.clientSecret,
  });
  app = await loadApp();
}, 60_000);

afterAll(() => stop());

beforeEach(async () => {
  await database.query("delete from activity");
  await database.query("delete from approvals");
  await connect();
  agent = await addAgent();
  sent.length = 0;
  servers.asks.add("send_message");
});

afterEach(async () => {
  globalThis.fetch = fake;
  await app.resumeAgents(OWNER);
  const faults = [...servers.faults];
  servers.reset();
  // Such as a no that was sent to Google.
  expect(faults).toEqual([]);
});

/** With Gmail on Allow, and only sending on Ask. */
async function addAgent(): Promise<AgentCaller> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, 'Muse', 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID()],
  );
  await app.changePermissions(
    OWNER,
    rows[0].id,
    { part: "google/gmail", column: "reads", setting: "allow" },
    { part: "google/gmail", column: "writes", setting: "allow" },
    { tool: SEND, setting: "ask" },
  );
  const added = await app.findAgent(OWNER, rows[0].id);
  if (!added) throw new Error("No such agent.");
  return added;
}

const send = (input: object = MAIL) => app.callTool(agent, "mcp", SEND, input);

/** The ID that a refusal gives the agent. */
function idIn(result: ToolResult): string {
  if (result.ok) throw new Error("It ran.");
  expect(result.error.code).toBe("approval_required");
  const [id] = result.error.message.match(/[0-9a-f-]{36}/) ?? [];
  if (!id) throw new Error(result.error.message);
  return id;
}

async function read(id: string) {
  const request = await app.readRequest(OWNER, id);
  if (!request) throw new Error("No such request.");
  return request;
}

/** What the owner's page gives back with any button. */
async function seenIn(id: string): Promise<string> {
  const shown = await app.describeRequest(await read(id));
  if (!shown) throw new Error("Nothing to approve.");
  return shown.seen;
}

const approve = async (id: string) => app.approve(OWNER, id, await seenIn(id));

const answer = async (id: string, choice = YES) =>
  app.answerQuestion(OWNER, id, await seenIn(id), choice);

const answerFor = (id: string) => app.getAnswer(agent, { request: id });

/** A request that the owner approved, and that Google then asked about. */
async function askedAbout(input?: object): Promise<string> {
  const id = idIn(await send(input));
  expect(await approve(id)).toEqual({ status: "waiting" });
  expect((await read(id)).question).toBeDefined();
  expect(sent).toEqual([]);
  return id;
}

async function rowOf(id: string) {
  const { rows } = await database.query(
    "select * from approvals where id = $1",
    [id],
  );
  return rows[0];
}

/** As if this request had been like this for so long. */
const wait = (id: string, time: string) =>
  database.query(
    "update approvals set created_at = created_at - $2::interval, changed_at = changed_at - $2::interval where id = $1",
    [id, time],
  );

/** Changes what happens when Google gets the mail. Without an answer from here, Google's own counts. */
function whenSending(
  then: (body: string) => Promise<Response | string | undefined>,
): void {
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.headers.get("mcp-name") !== "send_message") {
        return fake(request);
      }
      const { url, method, headers } = request;
      const body = await request.text();
      const changed = (await then(body)) ?? body;
      return typeof changed === "string"
        ? fake(new Request(url, { method, headers, body: changed }))
        : changed;
    },
    fake,
  );
}

const codes = async () => {
  const { rows } = await database.query(
    "select error_code, approval_id from activity order by created_at, duration_ms",
  );
  return rows.map(({ error_code }) => error_code);
};

test("Google's question goes to the owner, and their yes sends the mail once", async () => {
  const id = idIn(await send());
  const asked = await read(id);
  expect(asked.question).toBeUndefined();

  // Google asks. That's no answer yet, for the owner or the agent.
  expect(await approve(id)).toEqual({ status: "waiting" });
  const [request] = await app.listWaiting(OWNER);
  expect(request).toMatchObject({ id, status: "waiting", input: MAIL });
  expect(request?.question).toEqual({
    from: "Gmail",
    title: "Allow Agent Tools to do this?",
    message: "Agent Tools wants to use send_message.",
    choices: [
      { value: YES, label: "Allow once", isNo: false, isLasting: false },
      {
        value: "ALLOW_TOOL_ALWAYS",
        label: "Always allow this tool",
        isNo: false,
        isLasting: true,
      },
      { value: NO, label: "Don't allow", isNo: true, isLasting: false },
    ],
    aboutLasting: expect.stringContaining("Non-Google"),
    isApproved: true,
  });
  expect(request?.ending).toBeUndefined();
  expect(request?.createdAt).toEqual(asked.createdAt);
  expect(request?.expiresAt.getTime()).toBe(
    asked.createdAt.getTime() + 24 * 3_600_000,
  );
  expect(await answerFor(id)).toMatchObject({ output: { status: "waiting" } });
  // The same call again is still the same request.
  expect(idIn(await send())).toBe(id);
  expect(sent).toEqual([]);

  // Approving isn't an answer to Google.
  expect(await approve(id)).toEqual({ status: "changed" });
  expect(sent).toEqual([]);

  expect(await answer(id)).toMatchObject({
    status: "done",
    result: { ok: true },
  });
  expect(sent).toHaveLength(1);
  expect((await answerFor(id)).ok).toBe(true);
  expect((await read(id)).ending).toEqual({ ok: true });
  expect(await app.answerQuestion(OWNER, id, "", YES)).toEqual({
    status: "done",
  });
  expect(sent).toHaveLength(1);
});

test("a no is a no, and Google never hears of it", async () => {
  const id = await askedAbout();
  const calls = servers.calls.length;
  expect(await answer(id, NO)).toEqual({ status: "denied" });
  expect(await answerFor(id)).toMatchObject({ output: { status: "denied" } });

  // The ordinary Deny does the same.
  const other = await askedAbout({ ...MAIL, subject: "Later" });
  expect(await app.deny(OWNER, other)).toEqual({ status: "denied" });
  expect(await rowOf(other)).toMatchObject({
    encrypted_input: null,
    encrypted_question: null,
  });
  const names = servers.calls.slice(calls).map(({ tool }) => tool);
  expect(names.filter((name) => name === "send_message")).toHaveLength(1);
  expect(sent).toEqual([]);
});

test("only an answer that Google offered counts", async () => {
  const id = await askedAbout();
  for (const choice of ["ALLOW_EVERYTHING", "", "allow_once"]) {
    await expect(answer(id, choice)).rejects.toMatchObject({
      code: "invalid_input",
      message: "Gmail didn't offer that answer. It didn't run.",
    });
  }
  expect((await read(id)).status).toBe("waiting");
  expect(sent).toEqual([]);
});

test("many answers at the same moment send it once", async () => {
  const id = await askedAbout();
  const seen = await seenIn(id);
  const press = () => app.answerQuestion(OWNER, id, seen, YES);
  const decisions = await Promise.all([press(), press(), press(), press()]);
  expect(decisions.filter(({ status }) => status === "done")).not.toBeEmpty();
  expect(decisions.filter((each) => "result" in each)).toHaveLength(1);
  expect(sent).toHaveLength(1);
});

test("only what was read is started, and a question only counts once", async () => {
  const id = await askedAbout();
  const request = await read(id);
  // Somebody who read it before Google asked, or read another question.
  for (const encryptedQuestion of [null, "another"]) {
    const other = { ...request, encryptedQuestion };
    expect(await app.startRequest(other)).toBeUndefined();
  }
  expect(await app.startRequest(request)).toBeString();
  expect((await rowOf(id)).encrypted_question).toBeNull();
  expect(await app.startRequest(request)).toBeUndefined();
});

test("a page from before the question approves nothing, and neither does one with another question", async () => {
  const id = idIn(await send());
  const before = await seenIn(id);
  await approve(id);
  expect(await app.approve(OWNER, id, before)).toEqual({ status: "changed" });
  expect(await app.answerQuestion(OWNER, id, before, YES)).toEqual({
    status: "changed",
  });

  // The same request and the same buttons, with another text.
  const first = await seenIn(id);
  const request = await read(id);
  if (!request.question || !request.questionState) throw new Error("None.");
  const question = { ...request.question, message: "And to everybody else?" };
  const other = new ServiceAsks(question, request.questionState);
  await database.query(
    "update approvals set encrypted_question = $2 where id = $1",
    [id, app.sealQuestion(request, other, true)],
  );
  expect(await app.answerQuestion(OWNER, id, first, YES)).toEqual({
    status: "changed",
  });
  expect(sent).toEqual([]);
});

test("Google can ask again after a yes, and then the owner answers again", async () => {
  const id = await askedAbout();
  // As if it had forgotten what it asked.
  whenSending(async (body) => {
    const call = JSON.parse(body);
    const { inputResponses: _, requestState: __, ...params } = call.params;
    return JSON.stringify({ ...call, params });
  });
  expect(await answer(id)).toEqual({ status: "waiting" });
  expect((await read(id)).question).toMatchObject({ isApproved: true });
  expect(sent).toEqual([]);
  globalThis.fetch = fake;
  expect(await answer(id)).toMatchObject({ status: "done" });
  expect(sent).toHaveLength(1);
});

test("anything but a clear question ends the request, because the mail may be out", async () => {
  const unclear = {
    "no answer": () => Promise.reject(new TypeError("The connection broke.")),
    "half an answer": async () => new Response('{"jsonrpc":'),
    "a question that nobody can show": async () =>
      Response.json({
        jsonrpc: "2.0",
        id: 1,
        result: { resultType: "input_required", content: [] },
      }),
  };
  for (const [subject, then] of Object.entries(unclear)) {
    const id = await askedAbout({ ...MAIL, subject });
    whenSending(then);
    expect(await answer(id)).toMatchObject({
      status: "done",
      result: { ok: false },
    });
    globalThis.fetch = fake;
    expect(await rowOf(id)).toMatchObject({
      status: "done",
      encrypted_question: null,
    });
  }
  expect(sent).toEqual([]);
});

test("only the run that Google asked in goes back, and never one that may have ended", async () => {
  const id = idIn(await send());
  const found = await app.findTool(OWNER, SEND);
  const request = await read(id);
  const startedAt = await app.startRequest(request);
  if (!found || !startedAt) throw new Error("It didn't start.");
  const asks = new ServiceAsks(
    { from: "Gmail", title: "Sure?", message: "", choices: [] },
    "state",
  );
  const statusAfter = async (time: string) => {
    await app.sendBack(request, found, time, asks);
    return (await rowOf(id)).status;
  };
  // A late try of another run.
  expect(await statusAfter("2026-01-01")).toBe("running");
  await wait(id, "11 minutes");
  await app.tidyRequests();
  const { rows } = await database.query(
    "select changed_at::text as at from approvals where id = $1",
    [id],
  );
  expect(await statusAfter(rows[0].at)).toBe("unknown");
});

test("a question that can't be saved leaves a call that nothing runs again", async () => {
  const id = idIn(await send());
  const seen = await seenIn(id);
  const log = spyOn(console, "error").mockImplementation(() => {});
  await database.query(`
    create function refuse() returns trigger language plpgsql as
      $$ begin raise exception 'No: %', new; end $$;
    create trigger refuse before update on approvals
      for each row when (new.status = 'waiting') execute function refuse()`);
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "running" });
  await database.query("drop function refuse cascade");
  const lines = log.mock.calls.map((call) => Bun.inspect(call)).join("\n");
  log.mockRestore();
  expect(lines).toContain(SEND);
  expect(lines).not.toContain("private words");
  await wait(id, "11 minutes");
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "unknown" });
  expect(sent).toEqual([]);
}, 20_000);

test("an agent that lost its access while Google asked gets no question through", async () => {
  const lost = {
    disconnected: () => app.disconnectAgent(OWNER, agent.agentId),
    lowered: () =>
      app.changePermissions(OWNER, agent.agentId, {
        ...{ tool: SEND, setting: "off" },
      }),
  };
  for (const [subject, lose] of Object.entries(lost)) {
    agent = await addAgent();
    const id = idIn(await send({ ...MAIL, subject }));
    whenSending(async () => {
      await lose();
      return undefined;
    });
    expect(await approve(id)).toEqual({ status: "cancelled" });
    globalThis.fetch = fake;
    expect(await rowOf(id)).toMatchObject({
      status: "cancelled",
      encrypted_input: null,
      encrypted_question: null,
    });
  }
  expect(sent).toEqual([]);
});

test("while all agents are paused, no answer sends anything", async () => {
  const id = await askedAbout();
  const seen = await seenIn(id);
  await app.pauseAgents(OWNER);
  const yes = () => app.answerQuestion(OWNER, id, seen, YES);
  expect(await yes()).toEqual({ status: "paused" });
  expect((await read(id)).question).toBeDefined();
  // Also when the pause comes while it's looked up.
  await app.resumeAgents(OWNER);
  const request = await read(id);
  await app.pauseAgents(OWNER);
  expect(await app.startRequest(request)).toBeUndefined();
  expect(sent).toEqual([]);

  // One that's on its way when the pause comes may still ask.
  await app.resumeAgents(OWNER);
  const other = idIn(await send({ ...MAIL, subject: "Later" }));
  whenSending(async () => {
    await app.pauseAgents(OWNER);
    return undefined;
  });
  expect(await approve(other)).toEqual({ status: "waiting" });
  expect(await answer(other)).toEqual({ status: "paused" });
  expect(await answer(other, NO)).toEqual({ status: "denied" });

  await app.resumeAgents(OWNER);
  globalThis.fetch = fake;
  expect(await yes()).toMatchObject({ status: "done" });
  expect(sent).toHaveLength(1);
});

test("an answer about another call than the one that would go out now sends nothing", async () => {
  const id = await askedAbout();
  // As if a deploy had changed what the tool sends for the same input.
  const request = await read(id);
  if (!request.question || !request.questionState) throw new Error("None.");
  const state = JSON.stringify({
    ...JSON.parse(request.questionState),
    call: "another",
  });
  await database.query(
    "update approvals set encrypted_question = $2 where id = $1",
    [
      id,
      app.sealQuestion(request, new ServiceAsks(request.question, state), true),
    ],
  );
  expect(await answer(id)).toEqual({ status: "changed" });
  expect(sent).toEqual([]);
  // Now the owner sees the request from the start.
  expect(await read(id)).toMatchObject({
    status: "waiting",
    question: undefined,
    input: MAIL,
  });
  expect(await approve(id)).toEqual({ status: "waiting" });
  expect(await answer(id)).toMatchObject({ status: "done" });
  expect(sent).toHaveLength(1);
});

test("a question about one account is never answered for another", async () => {
  const id = await askedAbout();
  const seen = await seenIn(id);
  await connect();
  expect(await app.answerQuestion(OWNER, id, seen, YES)).toEqual({
    status: "cancelled",
  });
  expect((await rowOf(id)).encrypted_question).toBeNull();
  expect(sent).toEqual([]);
});

test("the day to decide counts from when the agent asked", async () => {
  const id = idIn(await send());
  await wait(id, "23 hours");
  await approve(id);
  const seen = await seenIn(id);
  await wait(id, "2 hours");
  expect(await app.answerQuestion(OWNER, id, seen, YES)).toEqual({
    status: "expired",
  });
  expect(await rowOf(id)).toMatchObject({
    encrypted_input: null,
    encrypted_question: null,
  });
  expect(sent).toEqual([]);
});

test("the question is encrypted, opens only in its own row, and is gone with the request", async () => {
  const id = await askedAbout();
  const row = await rowOf(id);
  expect(JSON.stringify(row)).not.toContain("Agent Tools");
  const other = await askedAbout({ ...MAIL, subject: "Later" });
  await database.query(
    "update approvals set encrypted_question = $2 where id = $1",
    [other, row.encrypted_question],
  );
  await expect(app.readRequest(OWNER, other)).rejects.toThrow();
  await app.disconnectAgent(OWNER, agent.agentId);
  const { rows } = await database.query(
    "select status, encrypted_input, encrypted_question from approvals",
  );
  const gone = { encrypted_input: null, encrypted_question: null };
  expect(rows).toEqual([
    { status: "cancelled", ...gone },
    { status: "cancelled", ...gone },
  ]);
});

test("the log has each try, and only the last one says how it went", async () => {
  const id = await askedAbout();
  expect(await codes()).toEqual(["approval_required", "approval_required"]);
  expect((await read(id)).ending).toBeUndefined();
  await answer(id);
  expect((await codes()).at(-1)).toBeNull();
  const { rows } = await database.query(
    "select input::text, approval_id from activity",
  );
  expect(rows).toHaveLength(3);
  for (const { input, approval_id } of rows) {
    expect(approval_id).toBe(id);
    expect(input).not.toContain("private words");
  }
  // One request on every list, however often it ran.
  expect(await app.listEnded(OWNER)).toHaveLength(1);
});

test("a call that needs no approval waits too when Google asks about it", async () => {
  servers.asks.add("create_draft");
  const count = drafts.length;
  const draft = { ...MAIL, subject: "A draft" };
  const make = () =>
    app.callTool(agent, "mcp", "google_gmail_create_draft", draft);
  const id = idIn(await make());
  expect((await read(id)).question).toMatchObject({
    from: "Gmail",
    isApproved: false,
  });
  // The same again doesn't reach Google, also once it has nothing to ask any more.
  const calls = servers.calls.length;
  servers.asks.clear();
  expect(idIn(await make())).toBe(id);
  expect(servers.calls).toHaveLength(calls);
  expect(drafts).toHaveLength(count);

  // One press is enough, because the owner saw both.
  expect(await answer(id)).toMatchObject({
    status: "done",
    result: { ok: true },
  });
  expect(drafts).toHaveLength(count + 1);
  // An agent that tries again instead of getting its answer doesn't make a second one.
  expect(idIn(await make())).toBe(id);
  expect(drafts).toHaveLength(count + 1);
  expect((await answerFor(id)).ok).toBe(true);
  // Once that's over, the agent makes as many as it likes.
  expect((await make()).ok).toBe(true);
  expect(drafts).toHaveLength(count + 2);
});

test("Always allow is no answer to Google's question, and sets nothing", async () => {
  const id = await askedAbout();
  const seen = await seenIn(id);
  expect(await app.alwaysAllow(OWNER, id, seen)).toEqual({ status: "changed" });
  const now = await app.findAgent(OWNER, agent.agentId);
  expect(now?.permissions.tools.get(SEND)).toBe("ask");
  expect((await read(id)).status).toBe("waiting");
  expect(sent).toEqual([]);
});

test("a read on Ask can bring a file, and only its answer has it", async () => {
  await app.changePermissions(OWNER, agent.agentId, {
    ...{ part: "google/drive", column: "reads", setting: "ask" },
  });
  agent = (await app.findAgent(OWNER, agent.agentId)) ?? agent;
  const name = "google_drive_download_file";
  const asked = await app.callTool(agent, "mcp", name, { file: "Invoice.pdf" });
  const id = idIn(asked);
  const approved = await approve(id);
  if (!("result" in approved) || !approved.result?.ok) {
    throw new Error("It didn't work.");
  }
  const { file } = approved.result.output as { file: { base64: string } };
  expect(file.base64.length).toBeGreaterThan(0);

  const { encrypted_result, encrypted_input } = await rowOf(id);
  expect(encrypted_input).toBeNull();
  expect(encrypted_result).not.toContain(file.base64);
  const { rows } = await database.query("select * from activity");
  expect(JSON.stringify(rows)).not.toContain(file.base64);
  expect((await read(id)).ending).toEqual({ ok: true });

  const client = await connectAs(agent);
  const { content } = await client.callTool({
    name: "get_approval_result",
    arguments: { request: id },
  });
  expect(JSON.stringify(content)).toContain(file.base64);
});

test("an agent that can't read there doesn't hear what Google asked", async () => {
  servers.asks.add("create_draft");
  await app.changePermissions(OWNER, agent.agentId, {
    ...{ part: "google/gmail", column: "reads", setting: "off" },
  });
  agent = (await app.findAgent(OWNER, agent.agentId)) ?? agent;
  const draft = { ...MAIL, subject: "Behind a door" };
  const asked = await app.callTool(
    agent,
    "mcp",
    "google_gmail_create_draft",
    draft,
  );
  const id = idIn(asked);
  const question = (await read(id)).question;
  expect(question?.message).toBeString();
  for (const heard of [asked, await answerFor(id)]) {
    expect(JSON.stringify(heard)).not.toContain(question?.message ?? "");
  }
  await answer(id);
  expect(await answerFor(id)).toEqual({
    ok: true,
    output: { message: expect.stringContaining("It worked.") },
  });
});

test("whoever may not ask anything gets no question saved either", async () => {
  servers.asks.add("create_draft");
  const { confirm: _, ...unsure } = MAIL;
  const make = (input: object) =>
    app.callTool(agent, "mcp", "google_gmail_create_draft", input);
  expect(await make(unsure)).toMatchObject({
    error: { code: "confirmation_required" },
  });
  for (let number = 0; number < 10; number++) {
    idIn(await make({ ...MAIL, subject: `Draft ${number}` }));
  }
  expect(await make({ ...MAIL, subject: "One more" })).toMatchObject({
    error: { code: "rate_limited" },
  });
  expect(await app.countWaiting(OWNER)).toBe(10);
});
