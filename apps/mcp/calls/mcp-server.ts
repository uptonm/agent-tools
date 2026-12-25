import { ToolError, type ToolResult } from "@agent-tools/internal";
import { Server } from "@modelcontextprotocol/server";
import { isStopped, refusalFor } from "../access/may-call";
import { MANY_TOOLS } from "../access/tool-list";
import { ANSWER_TOOL, getAnswer } from "../approvals/answer";
import type { Caller } from "../auth/caller";
import { attempt } from "../server/attempt";
import { callTool } from "./call-tool";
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
import { toolboxesFor } from "./toolboxes-for";

async function listTools(caller: Caller) {
  const toolboxes = await toolboxesFor(caller);
  const all = toolboxes.flatMap(({ tools }) => tools);
  if (caller.kind === "machine") return all;

  const { toolList, isWaiting } = caller;
  const isSearch =
    toolList === "auto" ? all.length > MANY_TOOLS : toolList === "search";
  // Many agents read their list only once. With these two and the one for
  // answers, one that waits can start as soon as it's allowed.
  const tools =
    isWaiting || isSearch
      ? describeFewTools(toolboxes, refusalFor(caller, "any tool"))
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
      return findFor(await toolboxesFor(caller), input, whyNone);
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
