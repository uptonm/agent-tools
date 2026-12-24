import type { ToolEffect } from "@agent-tools/internal";
import {
  Server,
  type Tool,
  type ToolAnnotations,
} from "@modelcontextprotocol/server";
import { ANSWER_TOOL, getAnswer } from "./approvals/answer";
import type { Caller } from "./auth/caller";
import { callTool } from "./call-tool";
import { toMcp } from "./mcp-result";
import { offeredConnectors } from "./offered";

const ANNOTATIONS: Record<ToolEffect, ToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false },
  write: { readOnlyHint: false, destructiveHint: false },
  destructive: { readOnlyHint: false, destructiveHint: true },
};

/** For an agent that has to ask before some of its changes. */
const hasToAsk = (caller: Caller) =>
  caller.kind === "agent" && [...caller.levels.values()].includes("ask");

// The low-level Server, because McpServer would validate input a second time.
export function createMcpServer(caller: Caller): Server {
  const server = new Server(
    { name: "agent-tools", version: "0.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler("tools/list", async () => {
    const offered = await offeredConnectors(caller.userId);
    const tools = offered.flatMap((connector) => connector.tools);
    return {
      tools: [...(hasToAsk(caller) ? [ANSWER_TOOL] : []), ...tools].map(
        ({ name, description, effect, inputSchema }) => ({
          name,
          description,
          // Zod and the SDK have different types for the same JSON Schema.
          inputSchema: inputSchema as Tool["inputSchema"],
          annotations: ANNOTATIONS[effect],
        }),
      ),
    };
  });
  server.setRequestHandler("tools/call", async ({ params }) => {
    const { name, arguments: input = {} } = params;
    return toMcp(
      name === ANSWER_TOOL.name
        ? await getAnswer(caller, input)
        : await callTool(caller, name, input),
    );
  });
  return server;
}
