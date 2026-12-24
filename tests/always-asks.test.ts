import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import {
  countMessages,
  FAKE_BOT_TOKEN,
  FAKE_GUILD,
  GENERAL,
} from "./fake-discord";
import { callAs } from "./mcp-caller";

// A tool that always asks, for an agent with the highest level there is. On a real Postgres and a fake Discord.

const SEND = "discord_send_message";

let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let agentId: string;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const decide = await import("../apps/mcp/approvals/decide");
  const { readRequest } = await import("../apps/mcp/db/approvals");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  return { ...agents, ...decide, readRequest, changeFields };
}

beforeAll(async () => {
  let database: Awaited<ReturnType<typeof startInProcess>>["database"];
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  await app.changeFields(OWNER, "discord", () => ({
    botToken: FAKE_BOT_TOKEN,
    guildId: FAKE_GUILD,
  }));
  const clientId = randomUUID();
  const returnsTo = "https://agent.example";
  await app.addAgent(OWNER, { clientId, name: "Muse", returnsTo });
  const { rows } = await database.query("select id from agents");
  agentId = rows[0].id;
  await app.allowAgent(OWNER, agentId);
  await app.setLevels(OWNER, agentId, [["discord", "allow"]]);
}, 60_000);

afterAll(() => stop());

async function call(name: string, input: object) {
  const caller = await app.findAgent(OWNER, agentId);
  if (!caller) throw new Error("No such agent.");
  return callAs(caller, name, input);
}

const message = (text: string) => ({ channelId: GENERAL, text, confirm: true });

/** Asks to send a message. Returns the request's ID, and what approving it takes. */
async function ask(text: string) {
  const asked = await call(SEND, message(text));
  expect(asked.text).toStartWith("approval_required:");
  const [id = ""] = asked.text.match(/[0-9a-f-]{36}/) ?? [];
  const request = await app.readRequest(OWNER, id);
  const shown = request && (await app.describeRequest(request));
  return { id, approve: () => app.approve(OWNER, id, shown?.seen ?? "") };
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
    const { isError, text } = await call(name, sent);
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
  const answer = await call("get_approval_result", { request: id });
  expect(answer.isError).toBe(false);

  expect((await ask("Hello")).id).not.toBe(id);
  expect(countMessages()).toBe(before + 1);
});

test("on read it's refused and not asked, and what was asked before never runs", async () => {
  const before = countMessages();
  const { approve } = await ask("Too late");
  await app.setLevels(OWNER, agentId, [["discord", "read"]]);
  expect((await call(SEND, message("More"))).text).toStartWith("not_allowed:");
  expect(await approve()).toEqual({ status: "cancelled" });
  await app.setLevels(OWNER, agentId, [["discord", "allow"]]);
  expect(await approve()).toEqual({ status: "cancelled" });
  expect(countMessages()).toBe(before);
});
