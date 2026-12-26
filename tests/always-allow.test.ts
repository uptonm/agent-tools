import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  spyOn,
  test,
} from "bun:test";
import { columnsOf, inShort } from "./columns-of";
import { addAgent, requestIn, startDiscordAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { countMessages, STEADY, THREAD } from "./fake-discord";

// "Always allow" on a request: it runs this one, and sets this tool to Allow for this agent. On a real Postgres and a fake Discord.

const SEND = "discord_send_message";
const REACT = "discord_add_reaction";

let agent: Awaited<ReturnType<typeof startDiscordAgent>>;

beforeAll(async () => {
  agent = await startDiscordAgent();
}, 60_000);

afterAll(() => agent.stop());

beforeEach(async () => {
  await agent.database.query("delete from activity");
  await agent.database.query("delete from approvals");
  await agent.set("allow", "ask");
});

afterEach(() => agent.app.resumeAgents(OWNER));

const message = (text: string) => ({ channelId: THREAD, text, confirm: true });

const permissions = async () => inShort((await agent.caller()).permissions);
const NOTHING_SET = { discord: "allow/ask" };

/** Asks to send a message. Returns the request's ID, and what the button does on the page that shows it now. */
async function ask(text: string) {
  const id = requestIn(await agent.call(SEND, message(text)));
  const seen = await agent.seen(id);
  return { id, press: () => agent.app.alwaysAllow(OWNER, id, seen) };
}

test("one press runs this one, and from then on the tool runs without asking", async () => {
  const before = countMessages();
  const { id, press } = await ask("First");
  expect(await press()).toMatchObject({ status: "done", result: { ok: true } });
  expect(countMessages()).toBe(before + 1);
  expect(await permissions()).toEqual({ ...NOTHING_SET, [SEND]: "allow" });
  expect((await agent.answer(id)).ok).toBe(true);

  expect((await agent.call(SEND, message("Second"))).ok).toBe(true);
  expect(countMessages()).toBe(before + 2);
});

test("it's only for that tool, and only for that agent", async () => {
  const otherId = await addAgent(agent.database, "Codex");
  const changes = columnsOf("discord", "allow", "ask");
  await agent.app.changePermissions(OWNER, otherId, ...changes);

  const { press } = await ask("Only this");
  await press();
  const other = await agent.app.findAgent(OWNER, otherId);
  expect(other && inShort(other.permissions)).toEqual(NOTHING_SET);
  const reaction = { channelId: THREAD, emoji: "👍", confirm: true };
  const last = { ...reaction, messageId: STEADY };
  expect(await agent.call(REACT, last)).toMatchObject({
    error: { code: "approval_required" },
  });
});

test("many presses at once run it once, and a second one doesn't undo what was set since", async () => {
  const before = countMessages();
  const { press } = await ask("Twice");
  const answers = await Promise.all([press(), press(), press()]);
  expect(answers.filter((answer) => "result" in answer)).toHaveLength(1);
  expect(countMessages()).toBe(before + 1);

  await agent.set("allow", "ask");
  expect(await press()).toEqual({ status: "done" });
  expect(await permissions()).toEqual(NOTHING_SET);
});

test("Approve and Always allow at once: it runs once", async () => {
  const before = countMessages();
  const { id, press } = await ask("Both");
  const seen = await agent.seen(id);
  await Promise.all([press(), agent.app.approve(OWNER, id, seen)]);
  expect(countMessages()).toBe(before + 1);
});

test("nothing is set by a request that was already denied, ran out or was cancelled", async () => {
  const before = countMessages();
  const denied = await ask("Denied");
  await agent.app.deny(OWNER, denied.id);
  expect(await denied.press()).toEqual({ status: "denied" });

  const late = await ask("Too late");
  await agent.database.query(
    "update approvals set created_at = created_at - interval '25 hours' where status = 'waiting'",
  );
  expect(await late.press()).toEqual({ status: "expired" });

  const cancelled = await ask("Off meanwhile");
  await agent.set("allow", "off");
  expect(await cancelled.press()).toEqual({ status: "cancelled" });
  expect(await permissions()).toEqual({ discord: "allow/off" });
  expect(countMessages()).toBe(before);
});

test.each(["Always allow", "Approve"])(
  "a permission removed after describing the call stops %s",
  async (button) => {
    const before = countMessages();
    const { id, press: always } = await ask("Off while looking");
    const seen = await agent.seen(id);
    const press = () =>
      button === "Approve" ? agent.app.approve(OWNER, id, seen) : always();
    const { findTool } = await import("../apps/mcp/calls/run-tool");
    const found = await findTool(OWNER, SEND);
    if (!found?.tool.describe) throw new Error("Missing the send tool.");
    const describe = found.tool.describe.bind(found.tool);
    const mock = spyOn(found.tool, "describe").mockImplementation(
      async (...args) => {
        const shown = await describe(...args);
        // A saved permission can change without ending the request, as from an older app.
        await agent.database.query(
          "update agent_columns set writes = 'off' where agent_id = $1 and part = 'discord'",
          [agent.agentId],
        );
        return shown;
      },
    );
    try {
      expect(await press()).toEqual({ status: "changed" });
      expect(await permissions()).toEqual({ discord: "allow/off" });
      expect((await agent.read(id)).status).toBe("waiting");
      expect(countMessages()).toBe(before);
    } finally {
      mock.mockRestore();
    }
  },
);

test("what an agent may do is read at one moment, also while the owner replaces it", async () => {
  const { database, agentId } = agent;
  const set = (reads: string, writes: string) =>
    `update agent_columns set reads = '${reads}', writes = '${writes}' where agent_id = '${agentId}' and part = 'discord'`;
  await agent.set("allow", "allow");
  await agent.app.changePermissions(OWNER, agentId, {
    tool: SEND,
    setting: "off",
  });
  const owner = await database.connect();
  try {
    // From "Writes on Allow, sending Off" to "Writes Off". The agent's look at its tools waits until that's saved.
    await owner.query("begin");
    await owner.query("lock table agent_tools in access exclusive mode");
    await owner.query(set("allow", "off"));
    await owner.query("delete from agent_tools where agent_id = $1", [agentId]);
    const looked = permissions();
    const isStuck = async () => {
      const { rows } = await database.query(
        "select 1 from pg_locks where not granted and relation = 'agent_tools'::regclass",
      );
      return rows.length > 0;
    };
    while (!(await isStuck())) await Bun.sleep(10);
    await owner.query("commit");
    expect(await looked).toEqual({ discord: "allow/allow", [SEND]: "off" });
  } finally {
    await owner.query("rollback");
    owner.release();
  }
  expect(await permissions()).toEqual({ discord: "allow/off" });
});

test("nothing is set or runs while agents are paused, and the request goes on waiting", async () => {
  const before = countMessages();
  const { id, press } = await ask("In the pause");
  await agent.app.pauseAgents(OWNER);
  expect(await press()).toEqual({ status: "paused" });
  expect(await permissions()).toEqual(NOTHING_SET);
  expect((await agent.read(id)).status).toBe("waiting");
  await agent.app.resumeAgents(OWNER);
  expect(await press()).toMatchObject({ status: "done" });
  expect(countMessages()).toBe(before + 1);
});

test("nothing is set or runs when the owner saw something else", async () => {
  const before = countMessages();
  const { id } = await ask("Not this");
  expect(await agent.app.alwaysAllow(OWNER, id, "something else")).toEqual({
    status: "changed",
  });
  expect(await permissions()).toEqual(NOTHING_SET);
  expect(countMessages()).toBe(before);
});

test("another owner can't press it", async () => {
  const { id } = await ask("Not yours");
  const seen = await agent.seen(id);
  expect(agent.app.alwaysAllow("user_other", id, seen)).rejects.toMatchObject({
    code: "not_found",
  });
  expect(await permissions()).toEqual(NOTHING_SET);
});

test("a disconnected agent gets nothing by it", async () => {
  const before = countMessages();
  const { press } = await ask("Gone");
  await agent.app.disconnectAgent(OWNER, agent.agentId);
  expect(await press()).toEqual({ status: "cancelled" });
  const { rows } = await agent.database.query(
    "select tool from agent_tools where agent_id = $1",
    [agent.agentId],
  );
  expect(rows).toEqual([]);
  expect(countMessages()).toBe(before);
});
