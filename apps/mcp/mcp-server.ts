import { catalog } from "@agent-tools/catalog";
import type { ToolEffect, ToolResult } from "@agent-tools/internal";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
  type ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import { type Caller, callTool } from "./call-tool";

const ANNOTATIONS: Record<ToolEffect, ToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false },
  write: { readOnlyHint: false, destructiveHint: false },
  destructive: { readOnlyHint: false, destructiveHint: true },
};

function toMcp(result: ToolResult): CallToolResult {
  const text = result.ok
    ? JSON.stringify(result.output)
    : `${result.error.code}: ${result.error.message}`;
  return { isError: !result.ok, content: [{ type: "text", text }] };
}

// The low-level Server, because McpServer would validate input a second time.
export function createMcpServer(caller: Caller): Server {
  const server = new Server(
    { name: "agent-tools", version: "0.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: catalog.map(({ name, description, effect, inputSchema }) => ({
      name,
      description,
      inputSchema,
      annotations: ANNOTATIONS[effect],
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) =>
    toMcp(await callTool(caller, params.name, params.arguments ?? {})),
  );
  return server;
}
