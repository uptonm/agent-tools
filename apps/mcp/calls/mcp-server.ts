import { type Tool, ToolError, type ToolResult } from "@agent-tools/internal";
import { Server } from "@modelcontextprotocol/server";
import { hasApiSetting, loadApi } from "../access/api-catalog";
import { isStopped, mayCall, refusalFor } from "../access/may-call";
import { MANY_TOOLS } from "../access/tool-list";
import { ANSWER_TOOL, getAnswer } from "../approvals/answer";
import type { Caller } from "../auth/caller";
import { attempt } from "../server/attempt";
import { type AnyToolbox, isOwn, ownToolboxes } from "../toolboxes";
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
import { offeredToolboxes } from "./run-tool";

const ASKS_FIRST = "The owner has to approve each call before it runs.";

/** The tool as this caller sees it, or nothing when it may not call it. */
function show(caller: Caller, toolbox: AnyToolbox, tool: Tool): Tool[] {
  const verdict = mayCall(caller, toolbox, tool);
  if (verdict === "refuse") return [];
  if (verdict === "run") return [tool];
  return [{ ...tool, description: `${tool.description} ${ASKS_FIRST}` }];
}

/** The parts of Agent Tools itself are always there. Nothing has to be connected for them. */
const connectedToolboxes = async (
  userId: string,
): Promise<readonly AnyToolbox[]> => [
  ...(await connectedConnectors(userId)),
  ...ownToolboxes,
];

/** A machine gets every tool. An agent only gets what it may call, of services that are connected. Services without any are left out. */
async function toolboxesFor(
  caller: Caller,
  includeApi = false,
): Promise<AnyToolbox[]> {
  const list =
    caller.kind === "machine" ? offeredToolboxes : connectedToolboxes;
  const boxes = await Promise.all(
    (await list(caller.userId)).map(async (toolbox) => {
      const named = toolbox.tools
        .filter((tool) => !tool.fromApi)
        .flatMap((tool) => show(caller, toolbox, tool));
      if (
        !includeApi ||
        isOwn(toolbox) ||
        caller.kind !== "agent" ||
        caller.isWaiting ||
        !hasApiSetting(toolbox.service, caller.permissions)
      )
        return { ...toolbox, tools: named };
      const loaded = await loadApi(toolbox);
      if (!loaded) return { ...toolbox, tools: named };
      return {
        ...toolbox,
        tools: [
          ...named,
          ...loaded.tools.flatMap((tool) => show(caller, loaded.toolbox, tool)),
        ],
      };
    }),
  );
  return boxes.filter(({ tools }) => tools.length > 0);
}

async function listTools(caller: Caller) {
  const toolboxes = await toolboxesFor(caller, caller.kind === "agent");
  const all = toolboxes.flatMap(({ tools }) => tools);
  if (caller.kind === "machine") return all;

  const { toolList, isWaiting } = caller;
  const handmade = all.filter(({ fromApi }) => !fromApi);
  const hasApi = handmade.length < all.length;
  const isSearch =
    toolList === "auto" ? handmade.length > MANY_TOOLS : toolList === "search";
  const search =
    isWaiting || isSearch || hasApi
      ? describeFewTools(toolboxes, refusalFor(caller, "any tool"))
      : [];
  const tools = isWaiting || isSearch ? search : [...handmade, ...search];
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
      return findFor(await toolboxesFor(caller, true), input, whyNone);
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
