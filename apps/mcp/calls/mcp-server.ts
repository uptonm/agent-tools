import { Server } from "@modelcontextprotocol/server";
import { refusalFor } from "../access/may-call";
import { MANY_TOOLS } from "../access/tool-list";
import { ANSWER_TOOL } from "../approvals/answer";
import type { Caller } from "../auth/caller";
import { dispatchTool } from "./dispatch-tool";
import { describeFewTools } from "./few-tools";
import { toMcp } from "./mcp-result";
import { toMcpTool } from "./mcp-tool";
import { toolboxesFor } from "./toolboxes-for";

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
    toMcp(
      await dispatchTool(caller, "mcp", params.name, params.arguments ?? {}),
    ),
  );
  return server;
}
