import {
  type ApprovalAnswer,
  localRunSchema,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { z } from "zod";
import { isStopped, refusalFor } from "../access/may-call";
import type { Caller } from "../auth/caller";
import { heardBy } from "../calls/heard";
import { markOutside, OUTSIDE_NOTICE } from "../calls/outside-text";
import { withReturnedFile } from "../calls/returned-file";
import { findShownTool } from "../calls/run-tool";
import { delegatedAnswer, delegatedIdentity } from "../db/approval-answers";
import { fetchAnswer, HOURS_TO_DECIDE, tidyRequests } from "../db/approvals";
import type { ApprovalStatus } from "../db/schema/approvals";
import { APPROVAL_RESULT_TOOL } from "../queue/tool-names";
import { attempt } from "../server/attempt";
import { GET_APPROVAL_TOOL, originalRequest } from "./delegation";
import { maySeeApprovalPreview } from "./describe-access";

const inputSchema = z.strictObject({
  request: z.uuid().describe("The request's ID, from the call that asked."),
});
const cliInputSchema = inputSchema.extend({ run: z.uuid().optional() });

/** What an agent asks for the answer with. It belongs to no service, so it isn't in the catalog. */
export const ANSWER_TOOL = {
  name: APPROVAL_RESULT_TOOL,
  description:
    "Get the result of a call that the owner had to approve first: the tool's own answer, or that it's still waiting, was denied or ran out. Only your own requests.",
  effect: "read" as const,
  inputSchema: z.toJSONSchema(inputSchema, { io: "input" }),
};

/** What to tell the agent when there's no answer of the tool itself. */
const EXPLANATIONS: Record<ApprovalStatus, string> = {
  waiting:
    "The owner hasn't decided yet. It didn't run. Check again later, and don't send the call again.",
  denied:
    "The owner said no. It didn't run. Don't ask for the same again, unless they tell you to.",
  expired: `The owner didn't decide within ${HOURS_TO_DECIDE} hours. It didn't run. Ask again only if it's still needed.`,
  cancelled:
    "This can't run any more, because your access, the service's connection or the tool changed after you asked. It didn't run. Ask again if it's still needed.",
  running: "The owner approved it, and it's running now. Check again soon.",
  done: "The owner approved it, and it ran. Its answer was already deleted.",
  unknown:
    "The owner approved it, but the server stopped before it had an answer. It may have run, so check before you ask again.",
};

const DELEGATED_EXPLANATIONS: Partial<Record<ApprovalStatus, string>> = {
  denied:
    "An agent denied this for the owner. It didn't run. Don't ask for the same again, unless the owner tells you to.",
  running:
    "An agent approved this for the owner, and it's running now. Check again soon.",
  done: "An agent approved this for the owner, and it ran. Its answer was already deleted.",
  unknown:
    "An agent approved this for the owner, but the server stopped before it had an answer. It may have run, so check before you ask again.",
};

/** A preview approved earlier is still available only while the agent has its grant. */
async function withoutRevokedPreview(
  caller: Caller,
  name: string,
  result: ToolResult,
) {
  if (name !== GET_APPROVAL_TOOL || !result.ok) return result;
  const output = Object(result.output);
  const approval = Object(output.approval);
  if (
    !Object.hasOwn(approval, "seenToDeny") ||
    (caller.kind === "agent" &&
      (await maySeeApprovalPreview(caller.userId, caller.agentId)))
  ) {
    return result;
  }
  const {
    action: _action,
    preview: _preview,
    answer: _answer,
    aboutLasting: _aboutLasting,
    previewProblem: _problem,
    seen: _seen,
    seenToDeny,
    ...basic
  } = approval;
  return {
    ...result,
    output: { ...output, approval: { ...basic, seen: seenToDeny } },
  };
}

/** What became of a request, and the tool's own result once there is one. Throws what an agent hears instead. */
async function readAnswer(caller: Caller, input: unknown, viaCli = false) {
  const stopped = isStopped(caller);
  const canReadWorkerAnswer =
    viaCli &&
    caller.kind === "agent" &&
    caller.machine &&
    !caller.isWaiting &&
    (caller.isIndividuallyPaused || caller.isSignInPaused) &&
    !caller.isGloballyPaused;
  if (stopped && !canReadWorkerAnswer) {
    throw new ToolError("not_allowed", refusalFor(caller, ANSWER_TOOL.name));
  }
  const parsed = (viaCli ? cliInputSchema : inputSchema).safeParse(input);
  if (!parsed.success) {
    if (stopped)
      throw new ToolError("not_allowed", refusalFor(caller, ANSWER_TOOL.name));
    throw new ToolError("invalid_input", z.prettifyError(parsed.error));
  }
  await tidyRequests();
  const { request, run } = parsed.data as z.infer<typeof cliInputSchema>;
  if (stopped && !run) {
    throw new ToolError("not_allowed", refusalFor(caller, ANSWER_TOOL.name));
  }
  const answer =
    caller.kind === "agent" &&
    (await fetchAnswer(caller.agentId, request, run, stopped));
  if (!answer) {
    if (stopped)
      throw new ToolError("not_allowed", refusalFor(caller, ANSWER_TOOL.name));
    throw new ToolError("not_found", "You have no request with this ID.");
  }
  const { status, tool } = answer;
  const found = await findShownTool(tool);
  // What it may read can have changed since it asked.
  const result =
    found && answer.result
      ? await withoutRevokedPreview(
          caller,
          tool,
          heardBy(caller, found, answer.result),
        )
      : undefined;
  if (found?.tool.approvesLocalOutput && result?.ok) {
    const grant = localRunSchema.safeParse(result.output);
    if (!grant.success || grant.data.approvedOutput === undefined) {
      throw new ToolError(
        "not_allowed",
        "This request needs approval of the Graphite output. Ask again.",
      );
    }
  }
  if (found?.tool.localChangePreview && result?.ok) {
    const grant = localRunSchema.safeParse(result.output);
    if (!grant.success || grant.data.approvedPlan === undefined) {
      throw new ToolError(
        "not_allowed",
        "This request needs approval of the Graphite stack and revisions. Ask again.",
      );
    }
  }
  const delegated = answer.delegatedActivityId
    ? await delegatedAnswer(caller.userId, answer.delegatedActivityId)
    : undefined;
  const answeredForOwner = delegated && {
    ...delegatedIdentity(delegated),
    at: delegated.answeredAt.toISOString(),
    text: delegated.answer,
    request: originalRequest(delegated.context),
  };
  return {
    status,
    tool,
    result,
    found,
    answeredForOwner,
  };
}

/** An agent sees its own requests only. A machine never has any. */
export function getAnswer(caller: Caller, input: unknown): Promise<ToolResult> {
  return attempt(async () => {
    const {
      status,
      result,
      found,
      answeredForOwner: answer,
    } = await readAnswer(caller, input);
    if (found?.tool.onCallingMachine) {
      throw new ToolError("not_found", "You have no request with this ID.");
    }
    if (!result) {
      return answer
        ? markOutside({ status, answeredForOwner: answer })
        : { status, message: EXPLANATIONS[status] };
    }
    if (result.ok) {
      if (!answer) return result.output;
      const output = result.output;
      return markOutside(
        output && typeof output === "object" && !Array.isArray(output)
          ? { ...output, answeredForOwner: answer }
          : { result: output, answeredForOwner: answer },
      );
    }
    const { code, message, preview } = result.error;
    const context =
      answer && JSON.stringify(markOutside({ answeredForOwner: answer }));
    throw new ToolError(code, message, {
      preview: [preview, context].filter(Boolean).join("\n\n") || undefined,
    });
  });
}

/**
 * The same for a CLI, which waits for the owner and has to know when to stop:
 * always the status, and the tool's own result next to it once there is one.
 */
export function getAnswerInParts(
  caller: Caller,
  input: unknown,
): Promise<ToolResult> {
  return attempt(async (): Promise<ApprovalAnswer> => {
    const { status, tool, result, found, answeredForOwner } = await readAnswer(
      caller,
      input,
      true,
    );
    const message =
      (answeredForOwner && DELEGATED_EXPLANATIONS[status]) ??
      EXPLANATIONS[status];
    return {
      status,
      message,
      tool,
      ...(found && result && { result: withReturnedFile(found.tool, result) }),
      ...(answeredForOwner && {
        delegation: { notice: OUTSIDE_NOTICE, answeredForOwner },
      }),
    };
  });
}
