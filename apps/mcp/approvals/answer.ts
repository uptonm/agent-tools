import { ToolError, type ToolResult } from "@agent-tools/internal";
import { z } from "zod";
import { attempt } from "../attempt";
import type { Caller } from "../auth/caller";
import { fetchAnswer, HOURS_TO_DECIDE, tidyRequests } from "../db/approvals";
import type { ApprovalStatus } from "../db/schema";
import { isWaiting, refusalFor } from "../may-call";

const inputSchema = z.strictObject({
  request: z.uuid().describe("The request's ID, from the call that asked."),
});

/** What an agent asks for the answer with. It belongs to no service, so it isn't in the catalog. */
export const ANSWER_TOOL = {
  name: "get_approval_result",
  description:
    "Get the result of a change that the owner had to approve first: the tool's own answer, or that it's still waiting, was denied or ran out. Only your own requests.",
  effect: "read" as const,
  inputSchema: z.toJSONSchema(inputSchema, { io: "input" }),
};

/** What to tell the agent when there's no answer of the tool itself. */
const EXPLANATIONS: Record<ApprovalStatus, string> = {
  waiting:
    "The owner hasn't decided yet. Nothing was changed. Check again later, and don't send the call again.",
  denied:
    "The owner said no. Nothing was changed. Don't ask for the same again, unless they tell you to.",
  expired: `The owner didn't decide within ${HOURS_TO_DECIDE} hours. Nothing was changed. Ask again only if it's still needed.`,
  cancelled:
    "This can't run any more, because your access, the service's connection or the tool changed after you asked. Nothing was changed. Ask again if it's still needed.",
  running: "The owner approved it, and it's running now. Check again soon.",
  done: "The owner approved it, and it ran. Its answer was already deleted.",
  unknown:
    "The owner approved it, but the server stopped before it had an answer. The change may have been made, so check before you ask again.",
};

/** An agent sees its own requests only. A machine never has any. */
export function getAnswer(caller: Caller, input: unknown): Promise<ToolResult> {
  return attempt(async () => {
    if (isWaiting(caller)) {
      throw new ToolError("not_allowed", refusalFor(caller, ANSWER_TOOL.name));
    }
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) {
      throw new ToolError("invalid_input", z.prettifyError(parsed.error));
    }
    await tidyRequests();
    const { request } = parsed.data;
    const answer =
      caller.kind === "agent" && (await fetchAnswer(caller.agentId, request));
    if (!answer) {
      throw new ToolError("not_found", "You have no request with this ID.");
    }
    const { status, result } = answer;
    if (!result) return { status, message: EXPLANATIONS[status] };
    if (result.ok) return result.output;
    const { code, message, preview } = result.error;
    throw new ToolError(code, message, { preview });
  });
}
