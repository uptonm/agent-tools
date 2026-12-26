import {
  localRunSchema,
  ToolError,
  type ToolErrorCode,
  type ToolResult,
} from "@agent-tools/internal";
import { mayCall, mayHear, refusalFor } from "../access/may-call";
import type { AgentCaller } from "../auth/caller";
import type { AnyToolbox } from "../toolboxes";
import type { FoundTool } from "./run-tool";

/** These say how the connection or this app is doing, and never what is in a service. */
const SAFE_CODES: readonly ToolErrorCode[] = [
  "approval_required",
  "rate_limited",
  "home_box_offline",
  "home_box_outdated",
  "internal",
];

/**
 * What an agent hears of a write that it may make, without being allowed to
 * read there: whether it worked. Everything else could say what is there, such
 * as "a label with that name exists". The owner finds an error in Activity.
 */
function withoutDetails(
  { label }: Pick<AnyToolbox, "label">,
  result: ToolResult,
): ToolResult {
  if (result.ok) {
    const message = `It worked. You don't see more of it, because the owner doesn't let this agent read everything in ${label}.`;
    return { ok: true, output: { message } };
  }
  const { code, message } = result.error;
  if (SAFE_CODES.includes(code)) return { ok: false, error: { code, message } };
  return {
    ok: false,
    error: {
      code: "upstream",
      message: `It didn't work. Only the owner sees why, in Activity, because they don't let this agent read everything in ${label}.`,
    },
  };
}

/** What an agent hears of a call that it made, or that the owner approved for it, by what it may do now. */
export function heardBy(
  caller: AgentCaller,
  { toolbox, tool }: FoundTool,
  result: ToolResult,
): ToolResult {
  if (
    (tool.onCallingMachine || tool.effect === "read") &&
    mayCall(caller, toolbox, tool) === "refuse"
  ) {
    throw new ToolError("not_allowed", refusalFor(caller, tool.name));
  }
  if (tool.onCallingMachine) {
    // The CLI gets permission for this invocation or the exact text approved for it.
    if (!result.ok) return result;
    const grant = localRunSchema.safeParse(result.output);
    return grant.success
      ? {
          ok: true,
          output: {
            ...grant.data,
            details: !grant.data.capture && mayHear(caller, toolbox, tool),
            message:
              grant.data.approvedOutput === undefined
                ? "The CLI can continue this call on the machine that asked."
                : "The owner approved this captured output.",
          },
        }
      : result;
  }
  return mayHear(caller, toolbox, tool)
    ? result
    : withoutDetails(toolbox, result);
}
