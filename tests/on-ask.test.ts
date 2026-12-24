import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { requestIn, startDiscordAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { countMessages, GENERAL, lastMessage } from "./fake-discord";
import { callAs } from "./mcp-caller";

// One tool on Ask by itself between others on Allow, and reads on Ask. On a real Postgres and a fake Discord.

const SEND = "discord_send_message";
const READ = "discord_get_messages";

let agent: Awaited<ReturnType<typeof startDiscordAgent>>;

beforeAll(async () => {
  agent = await startDiscordAgent();
}, 60_000);

afterAll(() => agent.stop());

beforeEach(async () => {
  await agent.database.query("delete from activity");
  await agent.database.query("delete from approvals");
  await agent.set("allow", "allow", { tool: SEND, setting: "ask" });
});

const message = (text: string) => ({ channelId: GENERAL, text, confirm: true });

/** Through a real MCP client. */
const callByMcp = async (name: string, input: object) =>
  callAs(await agent.caller(), name, input);

/** Asks to send a message. Returns the request's ID, and what approving it takes. */
async function ask(text: string) {
  const id = requestIn(await agent.call(SEND, message(text)));
  const seen = await agent.seen(id);
  return { id, approve: () => agent.app.approve(OWNER, id, seen) };
}

test("it never runs without the owner, whatever the agent sends", async () => {
  const before = countMessages();
  const input = message("Without asking");
  for (const [name, sent] of [
    [SEND, { ...input, confirm: false }],
    [SEND, input],
    [SEND, input],
    ["call_tool", { name: SEND, input }],
    ["call_tool", { name: "call_tool", input: { name: SEND, input } }],
  ] as const) {
    const { isError, text } = await callByMcp(name, sent);
    expect(isError).toBe(true);
    expect(text).toMatch(/^(confirmation|approval)_required:/);
  }
  expect(countMessages()).toBe(before);
});

test("it runs once after the owner approved it, and asks again for the next one", async () => {
  const before = countMessages();
  const { id, approve } = await ask("Hello");
  expect(countMessages()).toBe(before);
  const answers = await Promise.all([approve(), approve(), approve()]);
  expect(answers.filter((answer) => "result" in answer)).toHaveLength(1);
  expect(countMessages()).toBe(before + 1);
  expect((await agent.answer(id)).ok).toBe(true);

  expect((await ask("Hello")).id).not.toBe(id);
  expect(countMessages()).toBe(before + 1);
});

test("the tools next to it still run at once", async () => {
  const [changes, messages] = [
    await agent.call("discord_update_channel", {
      ...{ channelId: GENERAL, topic: "Everything", confirm: true },
    }),
    await agent.call(READ, { channelId: GENERAL }),
  ];
  expect([changes.ok, messages.ok]).toEqual([true, true]);
});

test("when it's turned off, it's refused and not asked, and what was asked before never runs", async () => {
  const before = countMessages();
  const { approve } = await ask("Too late");
  await agent.set("allow", "allow", { tool: SEND, setting: "off" });
  expect(await agent.call(SEND, message("More"))).toMatchObject({
    error: { code: "not_allowed" },
  });
  expect(await approve()).toEqual({ status: "cancelled" });
  await agent.set("allow", "allow");
  expect(await approve()).toEqual({ status: "cancelled" });
  expect(countMessages()).toBe(before);
});

test("what waits goes on waiting when its tool goes to Allow, and only a press runs it", async () => {
  const before = countMessages();
  const { id, approve } = await ask("Asked before");
  await agent.set("allow", "allow");
  // The agent sends it again, looks for the answer, and the owner opens the page.
  expect(requestIn(await agent.call(SEND, message("Asked before")))).toBe(id);
  expect(await agent.answer(id)).toMatchObject({
    output: { status: "waiting" },
  });
  expect((await agent.app.listWaiting(OWNER)).map((each) => each.id)).toEqual([
    id,
  ]);
  expect(countMessages()).toBe(before);

  expect(await approve()).toMatchObject({ status: "done" });
  expect(countMessages()).toBe(before + 1);
});

test("what waits can be denied after its tool went to Allow, and that still counts", async () => {
  const before = countMessages();
  const { id } = await ask("Rather not");
  await agent.set("allow", "allow");
  expect(await agent.app.deny(OWNER, id)).toEqual({ status: "denied" });
  expect(requestIn(await agent.call(SEND, message("Rather not")))).toBe(id);
  expect(await agent.answer(id)).toMatchObject({
    output: { status: "denied" },
  });
  expect(countMessages()).toBe(before);
});

/** What the fake's channel says, which nothing but the answer may repeat. */
const PRIVATE_WORDS = "The code for the shed is under the flowerpot";

async function askToRead() {
  await agent.set("allow", "allow");
  await agent.call(SEND, message(PRIVATE_WORDS));
  await agent.set("ask", "ask");
  const asked = await agent.call(READ, { channelId: GENERAL, limit: 1 });
  return { asked, id: requestIn(asked) };
}

const allOf = async (table: "activity" | "approvals") =>
  JSON.stringify((await agent.database.query(`select * from ${table}`)).rows);

test("a read on Ask waits like a write, and the agent fetches its answer once the owner said yes", async () => {
  const { asked, id } = await askToRead();
  expect(lastMessage()?.content).toBe(PRIVATE_WORDS);
  expect(asked).toMatchObject({ error: { code: "approval_required" } });
  expect(JSON.stringify(asked)).not.toContain(PRIVATE_WORDS);
  expect(await agent.answer(id)).toMatchObject({
    output: { status: "waiting" },
  });

  await agent.app.approve(OWNER, id, await agent.seen(id));
  const answer = await agent.answer(id);
  expect(answer.ok).toBe(true);
  expect(JSON.stringify(answer)).toContain(PRIVATE_WORDS);
  // The next look is asked for again.
  const next = await agent.call(READ, { channelId: GENERAL, limit: 1 });
  expect(requestIn(next)).not.toBe(id);
});

test("a read that the owner denied tells the agent nothing", async () => {
  const { id } = await askToRead();
  await agent.app.deny(OWNER, id);
  const answer = await agent.answer(id);
  expect(answer).toMatchObject({ output: { status: "denied" } });
  expect(JSON.stringify(answer)).not.toContain(PRIVATE_WORDS);
});

test("what a read brought is only in its answer: encrypted, never in the log, and gone an hour after the agent has it", async () => {
  const { id } = await askToRead();
  await agent.database.query("delete from activity");
  await agent.app.approve(OWNER, id, await agent.seen(id));
  await agent.answer(id);
  expect(await allOf("activity")).toContain(READ);
  for (const table of ["activity", "approvals"] as const) {
    expect(await allOf(table)).not.toContain(PRIVATE_WORDS);
  }

  await agent.database.query(
    "update approvals set fetched_at = fetched_at - interval '61 minutes'",
  );
  const later = await agent.answer(id);
  expect(later).toMatchObject({ output: { status: "done" } });
  expect(JSON.stringify(later)).not.toContain(PRIVATE_WORDS);
  const { rows } = await agent.database.query(
    "select encrypted_input, encrypted_result from approvals",
  );
  expect(rows).toEqual([{ encrypted_input: null, encrypted_result: null }]);
});

test("an answer that waits stays there when reads are turned off, but the agent doesn't get it", async () => {
  const { id } = await askToRead();
  await agent.app.approve(OWNER, id, await agent.seen(id));
  await agent.set("off", "off");
  const refused = await agent.answer(id);
  expect(refused).toMatchObject({ error: { code: "not_allowed" } });
  expect(JSON.stringify(refused)).not.toContain(PRIVATE_WORDS);
});
