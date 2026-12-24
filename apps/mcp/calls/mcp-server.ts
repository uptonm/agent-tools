import {
  type Connector,
  type Tool,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { Server } from "@modelcontextprotocol/server";
import { isStopped, mayCall, refusalFor } from "../access/may-call";
import { MANY_TOOLS } from "../access/tool-list";
import { ANSWER_TOOL, getAnswer } from "../approvals/answer";
import type { Caller } from "../auth/caller";
import { attempt } from "../server/attempt";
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
import { toMcp } from "./mcp-result";
import { toMcpTool } from "./mcp-tool";
import { offeredConnectors } from "./offered";

const ASKS_FIRST = "The owner has to approve each call before it runs.";

/** The tool as this caller sees it, or nothing when it may not call it. */
function show(caller: Caller, connector: Connector, tool: Tool): Tool[] {
  const verdict = mayCall(caller, connector, tool);
  if (verdict === "refuse") return [];
  if (verdict === "run") return [tool];
  return [{ ...tool, description: `${tool.description} ${ASKS_FIRST}` }];
}

/** A machine gets every tool. An agent only gets what it may call, of services that are connected. Services without any are left out. */
async function connectorsFor(caller: Caller): Promise<Connector[]> {
  const isMachine = caller.kind === "machine";
  const list = isMachine ? offeredConnectors : connectedConnectors;
  return (await list(caller.userId))
    .map((connector) => ({
      ...connector,
      tools: connector.tools.flatMap((tool) => show(caller, connector, tool)),
    }))
    .filter(({ tools }) => tools.length > 0);
}

async function listTools(caller: Caller) {
  const connectors = await connectorsFor(caller);
  const all = connectors.flatMap(({ tools }) => tools);
  if (caller.kind === "machine") return all;

  const { toolList, isWaiting } = caller;
  const isSearch =
    toolList === "auto" ? all.length > MANY_TOOLS : toolList === "search";
  // Many agents read their list only once. With these two and the one for
  // answers, one that waits can start as soon as it's allowed.
  const tools =
    isWaiting || isSearch
      ? describeFewTools(connectors, refusalFor(caller, "any tool"))
      : all;
  // Also with nothing on Ask: a tool may just have gone to Allow while its
  // answer is still there, and a service can ask the owner by itself.
  return isWaiting || all.length > 0 ? [ANSWER_TOOL, ...tools] : tools;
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
    return attempt(async () => {
      const whyNone = refusalFor(caller, "any tool");
      if (isStopped(caller)) throw new ToolError("not_allowed", whyNone);
      return findFor(await connectorsFor(caller), input, whyNone);
    });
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
    {
      capabilities: { tools: {} },
      ...(caller.kind === "agent" &&
        caller.isWaiting && { instructions: refusalFor(caller, "any tool") }),
    },
  );
  server.setRequestHandler("tools/list", async () => ({
    tools: (await listTools(caller)).map(toMcpTool),
  }));
  server.setRequestHandler("tools/call", async ({ params }) =>
    toMcp(await call(caller, params.name, params.arguments ?? {})),
  );
  return server;
}
