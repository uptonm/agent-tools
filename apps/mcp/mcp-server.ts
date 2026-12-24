import type { ToolEffect } from "@agent-tools/internal";
import {
  Server,
  type Tool,
  type ToolAnnotations,
} from "@modelcontextprotocol/server";
import type { Caller } from "./auth/caller";
import { callTool } from "./call-tool";
import { toMcp } from "./mcp-result";
import { offeredConnectors } from "./offered";

const ANNOTATIONS: Record<ToolEffect, ToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false },
  write: { readOnlyHint: false, destructiveHint: false },
  destructive: { readOnlyHint: false, destructiveHint: true },
};

// The low-level Server, because McpServer would validate input a second time.
export function createMcpServer(caller: Caller): Server {
  const server = new Server(
    { name: "agent-tools", version: "0.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler("tools/list", async () => {
    const offered = await offeredConnectors(caller.userId);
    return {
      tools: offered
        .flatMap(({ tools }) => tools)
        .map(({ name, description, effect, inputSchema }) => ({
          name,
          description,
          // Zod and the SDK have different types for the same JSON Schema.
          inputSchema: inputSchema as Tool["inputSchema"],
          annotations: ANNOTATIONS[effect],
        })),
    };
  });
  server.setRequestHandler("tools/call", async ({ params }) =>
    toMcp(await callTool(caller, params.name, params.arguments ?? {})),
  );
  return server;
}
