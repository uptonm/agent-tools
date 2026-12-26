import { randomUUID } from "node:crypto";
import type { Setting, ToolResult } from "@agent-tools/internal";
import type { Pool } from "pg";
import type { Change } from "../apps/mcp/access/permissions";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { FAKE_BOT_TOKEN, FAKE_GUILD } from "./fake-discord";

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const decide = {
    ...(await import("../apps/mcp/approvals/decide")),
    ...(await import("../apps/mcp/approvals/look")),
  };
  const requests = await import("../apps/mcp/db/approvals");
  const pause = await import("../apps/mcp/db/pause");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { getAnswer } = await import("../apps/mcp/approvals/answer");
  return {
    ...{ ...agents, ...decide, ...requests, ...pause },
    ...{ changeFields, callTool, getAnswer },
  };
}

/** The ID that a refusal gives the agent. */
export function requestIn(result: ToolResult): string {
  const message = result.ok ? "It ran." : result.error.message;
  const [id] = message.match(/[0-9a-f-]{36}/) ?? [];
  if (!id) throw new Error(message);
  return id;
}

/** One that the owner let in, with everything off. */
export async function addAgent(database: Pool, name: string): Promise<string> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, 'https://agent.example', now()) returning id",
    [OWNER, randomUUID(), name],
  );
  return rows[0].id;
}

/** One agent for Discord, on the hosted app's own code in this process, a real Postgres and a fake Discord. */
export async function startDiscordAgent() {
  const { database, stop } = await startInProcess();
  const app = await loadApp();
  await app.changeFields(OWNER, "discord", () => ({
    botToken: FAKE_BOT_TOKEN,
    guildId: FAKE_GUILD,
  }));
  const agentId = await addAgent(database, "Muse");

  const find = () => app.findAgent(OWNER, agentId);
  /** As the app reads it for every single call. */
  async function caller() {
    const agent = await find();
    if (!agent) throw new Error("It's disconnected.");
    return agent;
  }
  async function read(id: string) {
    const request = await app.readRequest(OWNER, id);
    if (!request) throw new Error("No such request.");
    return request;
  }
  return {
    ...{ app, database, stop, agentId, caller, read },
    /** Both columns, and then single tools. What a tool was set to before is gone. */
    async set(reads: Setting, writes: Setting, ...more: Change[]) {
      const { tools } = (await caller()).permissions;
      const putBack = [...tools.keys()].map((tool) => ({
        tool,
        setting: undefined,
      }));
      const columns = columnsOf("discord", reads, writes);
      const changes = [...putBack, ...columns, ...more];
      await app.changePermissions(OWNER, agentId, ...changes);
    },
    call: async (tool: string, input: object = {}) =>
      app.callTool(await caller(), "mcp", tool, input),
    answer: async (request: string) =>
      app.getAnswer(await caller(), { request }),
    /** What the owner's page gives back with any button. */
    async seen(id: string): Promise<string> {
      const shown = await app.describeRequest(await read(id));
      return shown?.seen ?? "";
    },
  };
}
