import type { Connector, ToolResult } from "@agent-tools/internal";
import { Server } from "@modelcontextprotocol/server";
import { ANSWER_TOOL, getAnswer } from "./approvals/answer";
import { attempt } from "./attempt";
import type { Caller } from "./auth/caller";
import { callTool } from "./call-tool";
import { connectedConnectors } from "./connected";
import {
  CALL_TOOL,
  callInput,
  describeFewTools,
  FIND_TOOLS,
  findFor,
  refuse,
} from "./few-tools";
import { mayCall } from "./may-call";
import { toMcp } from "./mcp-result";
import { toMcpTool } from "./mcp-tool";
import { offeredConnectors } from "./offered";
import { MANY_TOOLS } from "./tool-list";

/** A machine gets every tool. An agent only gets what it may call, of services that are connected. Services without any are left out. */
async function connectorsFor(caller: Caller): Promise<Connector[]> {
  const isMachine = caller.kind === "machine";
  const list = isMachine ? offeredConnectors : connectedConnectors;
  return (await list(caller.userId))
    .map((connector) => ({
      ...connector,
      tools: connector.tools.filter(
        (tool) => mayCall(caller, connector, tool) !== "refuse",
      ),
    }))
    .filter(({ tools }) => tools.length > 0);
}

async function listTools(caller: Caller) {
  const connectors = await connectorsFor(caller);
  const all = connectors.flatMap(({ tools }) => tools);
  if (caller.kind === "machine") return all;

  const { toolList, levels } = caller;
  const isSearch =
    toolList === "auto" ? all.length > MANY_TOOLS : toolList === "search";
  const tools = isSearch ? describeFewTools(connectors) : all;
  const hasToAsk = [...levels.values()].includes("ask");
  return hasToAsk ? [ANSWER_TOOL, ...tools] : tools;
}

/**
 * Every tool works by its name, whether it's in the list or not. An agent may
 * have an earlier list, from before the owner changed something.
 */
async function call(
  caller: Caller,
  name: string,
  input: unknown,
): Promise<ToolResult> {
  if (name === ANSWER_TOOL.name) return getAnswer(caller, input);
  if (caller.kind === "agent" && name === FIND_TOOLS) {
    return attempt(async () => findFor(await connectorsFor(caller), input));
  }
  if (caller.kind === "agent" && name === CALL_TOOL) {
    const { data, error } = callInput.safeParse(input);
    if (error) return attempt(async () => refuse(error));
    return call(caller, data.name, data.input);
  }
  return callTool(caller, "mcp", name, input);
}

// The low-level Server, because McpServer would validate input a second time.
export function createMcpServer(caller: Caller): Server {
  const server = new Server(
    { name: "agent-tools", version: "0.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler("tools/list", async () => ({
    tools: (await listTools(caller)).map(toMcpTool),
  }));
  server.setRequestHandler("tools/call", async ({ params }) =>
    toMcp(await call(caller, params.name, params.arguments ?? {})),
  );
  return server;
}
