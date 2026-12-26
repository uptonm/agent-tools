import { randomUUID } from "node:crypto";
import type { Service } from "@agent-tools/internal";
import type { Pool } from "pg";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { rerouteCloudflare } from "./fake-cloudflare-api";
import { reroutePush } from "./fake-push";
import { type LocalStack, type ServiceApps, toSettings } from "./local-stack";

/**
 * Agents with Reads on Allow and Writes on Ask. They never sign in: their calls run through the app's own code in this process, on the stack's
 * database and with its settings and `apps`. What the owner approves runs in
 * the stack's server. For one that signs in, see agent-client.ts.
 */
export async function createAgents(
  stack: LocalStack,
  database: Pool,
  apps: ServiceApps = {},
) {
  Object.assign(process.env, stack.env, toSettings(apps));
  rerouteCloudflare(stack.cloudflare.url);
  reroutePush(stack.push.url);
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { getAnswer } = await import("../apps/mcp/approvals/answer");
  const { changePermissions, findAgent } = await import(
    "../apps/mcp/db/agents"
  );
  const { toolboxes } = await import("../apps/mcp/toolboxes");
  const { db } = await import("../apps/mcp/db/client");
  // It's still open when the stack's Postgres stops.
  db().$client.on("error", () => {});

  return async function addAgent(
    services: Service[],
    { name = "Muse", returnsTo = "https://agent.example/callback" } = {},
  ) {
    const { rows } = await database.query(
      "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, $4, now()) returning id",
      [OWNER, randomUUID(), name, returnsTo],
    );
    const { id } = rows[0];
    const changes = services.flatMap((service) =>
      columnsOf(service, "allow", "ask"),
    );
    await changePermissions(OWNER, id, ...changes);

    async function caller() {
      const agent = await findAgent(OWNER, id);
      if (!agent) throw new Error("It's disconnected.");
      return agent;
    }
    return {
      async call(tool: string, input: object) {
        const isLook = toolboxes.some(({ tools }) =>
          tools.some(({ name, effect }) => name === tool && effect === "read"),
        );
        const sent = isLook ? input : { ...input, confirm: true };
        return callTool(await caller(), "mcp", tool, sent);
      },
      /** Calls a tool that has to be approved. Returns the request's ID. */
      async ask(tool: string, input: object): Promise<string> {
        const result = await this.call(tool, input);
        const message = result.ok ? "It ran." : result.error.message;
        const [request] = message.match(/[0-9a-f-]{36}/) ?? [];
        if (!request) throw new Error(message);
        return request;
      },
      answer: async (request: string) => getAnswer(await caller(), { request }),
    };
  };
}
