import { ToolError, type ToolResult } from "@agent-tools/internal";
import { API_SEARCH_AGENTS_ONLY } from "../access/machine-tools";
import { isStopped, refusalFor } from "../access/may-call";
import { ANSWER_TOOL, getAnswer, getAnswerInParts } from "../approvals/answer";
import type { Caller } from "../auth/caller";
import { WORKER_RUN_TOOLS, WORKER_SPEC_TOOLS } from "../queue/tool-names";
import { attempt } from "../server/attempt";
import { callTool } from "./call-tool";
import { catalogEntry } from "./catalog-entry";
import { CALL_TOOL, callInput, FIND_TOOLS, findFor, refuse } from "./few-tools";
import { toolboxesFor } from "./toolboxes-for";

/** The same search, approval lookup and tool calls for the CLI and MCP. */
export async function dispatchTool(
  caller: Caller,
  via: "cli" | "mcp",
  name: string,
  input: unknown,
): Promise<ToolResult> {
  if (name === ANSWER_TOOL.name) {
    return via === "cli"
      ? getAnswerInParts(caller, input)
      : getAnswer(caller, input);
  }
  if (name !== FIND_TOOLS && name !== CALL_TOOL) {
    return callTool(caller, via, name, input);
  }
  if (caller.kind === "machine") {
    if (via === "mcp") return callTool(caller, via, name, input);
    return {
      ok: false,
      error: { code: "not_allowed", message: API_SEARCH_AGENTS_ONLY },
    };
  }
  if (name === FIND_TOOLS) {
    return attempt(async () => {
      const whyNone = refusalFor(caller, "any tool");
      if (isStopped(caller)) throw new ToolError("not_allowed", whyNone);
      const toolboxes = await toolboxesFor(caller, true, via);
      return findFor(
        toolboxes,
        input,
        whyNone,
        via === "cli" ? catalogEntry : undefined,
      );
    });
  }
  const { data, error } = callInput.safeParse(input);
  if (
    isStopped(caller) &&
    (!data || ![...WORKER_RUN_TOOLS, ...WORKER_SPEC_TOOLS].includes(data.name))
  ) {
    return callTool(caller, via, name, input);
  }
  if (error) return attempt(async () => refuse(error));
  return dispatchTool(caller, via, data.name, data.input);
}
