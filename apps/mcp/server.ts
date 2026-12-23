import { catalog } from "@agent-tools/catalog";
import {
  type Tool,
  type ToolContext,
  type ToolEffect,
  ToolError,
} from "@agent-tools/internal";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
  type ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";

const ANNOTATIONS: Record<ToolEffect, ToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false },
  write: { readOnlyHint: false, destructiveHint: false },
  destructive: { readOnlyHint: false, destructiveHint: true },
};

async function callTool(
  tool: Tool | undefined,
  input: unknown,
  context: ToolContext,
): Promise<CallToolResult> {
  try {
    if (!tool) throw new ToolError("invalid_input", "No such tool.");
    const output = await tool.run(input, context);
    return { content: [{ type: "text", text: JSON.stringify(output) }] };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    const text = `${error.code}: ${error.message}`;
    return { isError: true, content: [{ type: "text", text }] };
  }
}

// The low-level Server, because McpServer would validate input a second time.
export function createMcpServer(context: ToolContext): Server {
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
  server.setRequestHandler(CallToolRequestSchema, ({ params }) =>
    callTool(
      catalog.find((tool) => tool.name === params.name),
      params.arguments ?? {},
      context,
    ),
  );
  return server;
}
