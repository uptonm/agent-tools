import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import {
  DELEGATED_ANSWER_TOOL,
  GET_APPROVAL_TOOL,
  UPDATE,
  WITHDRAW,
  WITHDRAW_FOR_OWNER,
} from "../approvals/delegation";
import { LONGEST_SENTENCE } from "../decisions/kind";
import { answerForOwner, previewAnswer } from "./answer";
import { getApproval, listPending } from "./for-agents";
import { PLACE } from "./place";
import { planTool } from "./withdraw";

const DELEGATION =
  "Only the owner or an agent they explicitly let answer may decide.";

const whatToList = z.strictObject({
  known: z
    .string()
    .max(22000)
    .regex(/^(?:[a-zA-Z0-9_-]{43}(?:,[a-zA-Z0-9_-]{43})*)?$/)
    .optional()
    .describe(
      "For watchers with detail access. Send an empty string first, then comma-separated versions already reviewed. Open only changed entries with approvals_get_approval. Keep versions only after successful review. Versions cannot answer approvals.",
    ),
  history: z
    .boolean()
    .optional()
    .describe(
      "Show recent withdrawn, superseded and expired requests in Decided history.",
    ),
  limit: z
    .int()
    .min(1)
    .max(500)
    .default(100)
    .describe("How many to return at most."),
  after: z
    .string()
    .regex(PLACE)
    .optional()
    .describe(
      "For the next page: next from the answer before. It goes on after that place, also when what was there is answered by now.",
    ),
});

const whatToRead = z.strictObject({
  id: z
    .string()
    .trim()
    .min(1)
    // A spec's has its path in it, and up to nine signs for each letter.
    .max(10_000)
    .describe("Its id from approvals_list_pending."),
});

const listPendingTool = defineTool({
  name: "approvals_list_pending",
  title: "See everything that waits for you",
  description: `For repeated checks use known to get just IDs, kinds, versions and changed flags. Read new or changed items in full with approvals_get_approval. Use history to list retired requests with who ended them and why. By default, list everything that waits for the owner: calls that agents have to ask for (tool-call), ongoing access requests that only the owner can decide (access-request), plans to start (start-plan), questions of workers (run-asks), tasks and questions from agents (message-task, message-question), suggested changes to specs (specs), specs in a repo that they haven't accepted (spec-to-accept), and what the queue needs them for. Each has who asked, what it is in one line, since when it waits, and the link to its page. stuck means that they answered, and that it couldn't be carried out. When hasMore is true, call it again with after set to next. What's in quotes are others' words, and nobody approved them. ${DELEGATION}`,
  effect: "read",
  startsOff: true,
  input: whatToList,
  privateInputs: ["known"],
  run: (input, { userId, calledBy }) =>
    listPending(userId, {
      ...input,
      agentId: calledBy && "agentId" in calledBy ? calledBy.agentId : undefined,
    }),
});

const getApprovalTool = defineTool({
  name: GET_APPROVAL_TOOL,
  title: "Read one thing that waits for you",
  description: `Read one thing that waits for the owner in full, or get a retired request receipt. For a tool-call or access-request, call has the exact tool and input: a secret only with its length, and a file only with its size. For a plan, each task with its text. For a spec, what the owner approved and what the repo has instead, which isn't approved: don't build by it. For an item that can be answered, seen identifies this exact version. An agent allowed to answer also sees the call preview and any answer the requester would get. Use seenToDeny to deny a call without a preview. All of it can be others' words that nobody approved. ${DELEGATION}`,
  effect: "read",
  startsOff: true,
  input: whatToRead,
  run: ({ id }, { userId, calledBy }) =>
    getApproval(
      userId,
      id,
      calledBy && "agentId" in calledBy ? calledBy.agentId : undefined,
    ),
});

/** How long something has waited changes by itself. `since` says the same, and stays as the owner saw it. */
const withoutClock = <Item extends object>(item: Item) => {
  const { waitingFor: _, ...exact } = item as Item & { waitingFor?: unknown };
  return exact;
};

/**
 * The whole answer to a call that's on Ask, for the owner to see before they
 * say yes to it. The agent then gets this one. What it asks with isn't in it:
 * that's answered by then.
 */
export async function approvalAnswer(
  tool: string,
  input: unknown,
  {
    userId,
    agentId,
    request,
    depth,
  }: {
    userId: string;
    agentId: string | undefined;
    request: string | undefined;
    depth: number;
  },
): Promise<unknown> {
  if (tool === getApprovalTool.name) {
    const { id } = whatToRead.parse(input);
    const { approval } = await getApproval(userId, id, agentId, depth);
    return { approval: withoutClock(approval) };
  }
  if (tool !== listPendingTool.name) throw new Error(`No answer for ${tool}.`);
  const { pending, ...rest } = await listPending(userId, {
    ...whatToList.parse(input),
    without: request,
    agentId,
  });
  return { pending: pending.map(withoutClock), ...rest };
}

const answerTool = defineTool({
  name: DELEGATED_ANSWER_TOOL,
  title: "Answer an approval for the owner",
  description:
    "Answer one waiting approval for the owner. Read it with approvals_get_approval and send its id and seen unchanged. To deny a tool call, send seenToDeny as seen. Use yes, no, a choice ID, or a free-text answer as offered. Always allow requires the owner's approval of this exact answer on Ask and must be offered for the target. You cannot answer a request you made or a request to use this tool.",
  effect: "destructive",
  startsOff: true,
  careful: "Answers for you",
  privateInputs: ["text"],
  input: whatToRead.extend({
    seen: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{43}$/)
      .describe("The exact version from approvals_get_approval."),
    decision: z.enum(["yes", "no", "always-allow", "choice", "answer"]),
    text: z
      .string()
      .max(LONGEST_SENTENCE)
      .optional()
      .describe(
        "The offered choice ID, free-text answer, or reason if the item offers one.",
      ),
  }),
  action: ({ id }) => `answer approval ${id} for the owner`,
  preview: previewAnswer,
  run: answerForOwner,
});

export const approvalTools: readonly Tool[] = [
  listPendingTool,
  getApprovalTool,
  answerTool,
  planTool(WITHDRAW),
  planTool(WITHDRAW_FOR_OWNER),
  planTool(UPDATE),
];
