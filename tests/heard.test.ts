import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import type { Setting, ToolResult } from "@agent-tools/internal";
import type { Change } from "../apps/mcp/access/permissions";
import { requestIn, startDiscordAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { lastMessage, STEADY, THREAD } from "./fake-discord";

// A write must not tell an agent what its Reads don't let it see. On a real Postgres and a fake Discord.

const SEND = "discord_send_message";
const EDIT = "discord_edit_message";
/** What's in the channel now. The agent itself never sends it. */
const THERE = "The code for the shed is under the flowerpot";

/** An agent hears nothing as soon as it can't read all of it at once. */
const HELD_BACK: [string, Setting, Change[]][] = [
  ["Reads off", "off", []],
  ["Reads on Ask", "ask", []],
  [
    "one read on Ask by itself",
    "allow",
    [{ tool: "discord_list_pins", setting: "ask" }],
  ],
  [
    "one read off by itself",
    "allow",
    [{ tool: "discord_get_messages", setting: "off" }],
  ],
];

let agent: Awaited<ReturnType<typeof startDiscordAgent>>;
let messageId: string;

beforeAll(async () => {
  agent = await startDiscordAgent();
}, 60_000);

afterAll(() => agent.stop());

beforeEach(async () => {
  await agent.database.query("delete from activity");
  await agent.database.query("delete from approvals");
  await agent.set("allow", "allow");
  await agent.call(SEND, { channelId: THREAD, text: THERE, confirm: true });
  messageId = lastMessage(THREAD)?.id ?? "";
});

const edit = (more: object = {}) =>
  agent.call(EDIT, {
    ...{ channelId: THREAD, messageId, text: "Something else" },
    ...more,
  });

const approve = async (id: string) =>
  agent.app.approve(OWNER, id, await agent.seen(id));

function expectNothingOf(result: ToolResult, ...details: string[]) {
  for (const detail of details) {
    expect(JSON.stringify(result)).not.toContain(detail);
  }
}

test("with every read on Allow, a write says what's there now, what it did and why it didn't work", async () => {
  expect(JSON.stringify(await edit())).toContain(THERE);
  expect(JSON.stringify(await edit({ messageId: STEADY }))).toContain("ada");
  expect(await edit({ confirm: true })).toMatchObject({
    ok: true,
    output: { id: messageId },
  });
});

for (const [name, reads, more] of HELD_BACK) {
  test(`with ${name}, asking for confirmation doesn't show what's there`, async () => {
    await agent.set(reads, "allow", ...more);
    const refused = await edit();
    expect(refused).toMatchObject({ error: { code: "confirmation_required" } });
    expectNothingOf(refused, THERE);
  });

  test(`with ${name}, a write that runs only says that it worked`, async () => {
    await agent.set(reads, "allow", ...more);
    const worked = await edit({ confirm: true });
    expect(worked).toEqual({
      ok: true,
      output: { message: expect.stringContaining("It worked.") },
    });
    expect(lastMessage(THREAD)?.content).toBe("Something else");
  });

  test(`with ${name}, a refusal doesn't say what's there, and the owner finds it in Activity`, async () => {
    await agent.set(reads, "allow", ...more);
    // Somebody else's message, and one that isn't there: both sound the same.
    const answers = [
      await edit({ messageId: STEADY, confirm: true }),
      await edit({ messageId: "300000000000999999", confirm: true }),
    ];
    expect(answers[0]).toMatchObject({ error: { code: "upstream" } });
    expect(answers[1]).toEqual(answers[0] as ToolResult);
    const { rows } = await agent.database.query(
      "select error_message from activity where tool = $1 order by created_at",
      [EDIT],
    );
    const [others, missing] = rows.map((row) => row.error_message);
    expect(others).not.toBe(missing);
    expectNothingOf(answers[0] as ToolResult, others, missing);
  });

  test(`with ${name}, a write on Ask shows the owner what's there, and the agent nothing`, async () => {
    await agent.set(reads, "ask", ...more);
    const asked = await edit({ confirm: true });
    expectNothingOf(asked, THERE);
    const id = requestIn(asked);
    const shown = await agent.app.describeRequest(await agent.read(id));
    expect(JSON.stringify(shown)).toContain(THERE);

    await approve(id);
    expect(await agent.answer(id)).toEqual({
      ok: true,
      output: { message: expect.stringContaining("It worked.") },
    });
  });
}

test("a write on Ask that can't work is refused without saying why", async () => {
  await agent.set("off", "ask");
  const answers = [
    await edit({ messageId: STEADY, confirm: true }),
    await edit({ messageId: "300000000000999999", confirm: true }),
  ];
  expect(answers[0]).toMatchObject({ error: { code: "upstream" } });
  expect(answers[1]).toEqual(answers[0] as ToolResult);
});

test("what only its own input says, it still hears", async () => {
  await agent.set("off", "allow");
  expect(await edit({ text: "", confirm: true })).toMatchObject({
    error: { code: "invalid_input", message: expect.stringContaining("text") },
  });
});

test("the answer to a request goes by what the agent may read when it fetches it", async () => {
  await agent.set("allow", "ask");
  const id = requestIn(await edit({ confirm: true }));
  await approve(id);
  await agent.set("ask", "ask");
  const held = await agent.answer(id);
  expect(held).toMatchObject({
    output: { message: expect.stringContaining("It worked.") },
  });
  expectNothingOf(held, messageId);
  await agent.set("allow", "ask");
  expect(await agent.answer(id)).toMatchObject({ output: { id: messageId } });
});

test("what a read found isn't handed over once its Reads are off", async () => {
  await agent.set("ask", "ask");
  const read = { channelId: THREAD };
  const id = requestIn(await agent.call("discord_get_messages", read));
  await approve(id);
  await agent.set("off", "ask");
  const held = await agent.answer(id);
  expect(held).toMatchObject({ error: { code: "not_allowed" } });
  expectNothingOf(held, THERE);
  // It's still there for when the owner turns them on again.
  await agent.set("ask", "ask");
  expect(JSON.stringify(await agent.answer(id))).toContain(THERE);
});

test("another connector's reads don't matter", async () => {
  await agent.app.changePermissions(OWNER, agent.agentId, {
    ...{ part: "linear", column: "reads", setting: "off" },
  });
  expect(JSON.stringify(await edit())).toContain(THERE);
});
