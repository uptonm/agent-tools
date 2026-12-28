import { randomUUID } from "node:crypto";
import { defineTool, type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { isStopped, mayCall } from "../access/may-call";
import { asLines } from "../approvals/as-lines";
import {
  UPDATE,
  type WITHDRAW,
  WITHDRAW_FOR_OWNER,
} from "../approvals/delegation";
import { findShownTool } from "../calls/run-tool";
import {
  findAgentToCarryOut,
  findAgentWithName,
  holdPermissions,
} from "../db/agents";
import { readRequest } from "../db/approvals";
import { tell } from "../decisions/ask";
import { LONGEST_SENTENCE } from "../decisions/kind";
import { planRequest, withdrawPlan } from "../decisions/withdraw";
import { type PlanToStart, startPlan } from "../queue/kinds";
import { noticeOf, validatePlanRepo } from "../queue/report";
import { approvalToAnswer } from "./for-agents";

function schema() {
  return z.strictObject({
    id: z.uuid(),
    seen: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
    reason: z.string().min(1).max(LONGEST_SENTENCE).regex(/\S/),
  });
}
type Input = z.infer<ReturnType<typeof schema>>;
function refused(): never {
  throw new ToolError("not_allowed", "You can't change this plan request.");
}

async function target(
  { userId, calledBy }: ToolContext,
  { id, seen }: Input,
  delegated: boolean,
) {
  // Workers use machine sign-ins. A missing run flag cannot distinguish
  // two workers sharing the same identity, even on a request of their own.
  if (!calledBy || !("agentId" in calledBy) || calledBy.onMachine) refused();
  const { agentId } = calledBy;
  const agent = await findAgentToCarryOut(userId, agentId);
  if (!agent || agent.machine || isStopped(agent)) refused();
  const row = await planRequest(userId, id);
  if (
    !row?.askedBy ||
    !("agentId" in row.askedBy) ||
    (row.askedBy.agentId === agentId) === delegated
  )
    refused();
  const current = await approvalToAnswer(userId, id);
  if (
    current?.source !== "decision" ||
    current.decision.isUnreadable ||
    current.decision.status !== "waiting" ||
    !current.decision.shown ||
    current.seen !== seen
  )
    return conflict(userId, id);
  return { agentId, decision: current.decision, exact: current.exact };
}

async function conflict(userId: string, id: string): Promise<never> {
  const row = await planRequest(userId, id);
  throw new ToolError(
    "invalid_input",
    row?.ending?.withdrawal?.supersededBy
      ? "Superseded. Reopen the new request."
      : row?.status === "withdrawn"
        ? "Already withdrawn."
        : row?.saved
          ? "Already answered."
          : "The plan changed or no longer waits. Reopen it.",
  );
}

async function successor({ decision }: Awaited<ReturnType<typeof target>>) {
  const { userId, about, id, shown } = decision;
  const brief = (shown?.details as PlanToStart | undefined)?.brief;
  const next = await startPlan.show({ userId, about, id, context: { brief } });
  if (
    !next?.details ||
    next.details.isRepoOff ||
    next.version !==
      (shown?.blocksYes ? shown.replacementVersion : shown?.version)
  )
    return conflict(userId, id);
  if (
    !shown?.blocksYes &&
    (decision.context as { pinned?: unknown } | undefined)?.pinned
  )
    throw new ToolError("invalid_input", "The plan hasn't changed.");
  await validatePlanRepo(userId, next.details);
  const details = { ...next.details, supersedes: id };
  return {
    id: randomUUID(),
    context: { pinned: { ...next, details } },
    details,
  };
}

export function planTool(
  name: typeof UPDATE | typeof WITHDRAW | typeof WITHDRAW_FOR_OWNER,
) {
  const input = schema();
  const replace = name === UPDATE;
  const delegated = name === WITHDRAW_FOR_OWNER;
  return defineTool({
    name,
    startsOff: true,
    effect: "destructive",
    careful: replace ? "Replaces a plan" : "Withdraws a plan",
    privateInputs: ["reason"],
    input,
    ...(delegated && { mostIs: "ask" as const }),
    title: replace
      ? "Replace your own plan request"
      : delegated
        ? "Ask to withdraw another agent's plan request"
        : "Withdraw your own plan request",
    description: replace
      ? "Supersede your own waiting start-plan request with the current eligible Linear tasks and execution settings. Keeps the brief. Requires fresh approval. Give id and seen from approvals_get_approval and a reason."
      : (delegated
          ? "Ask the owner each time to withdraw another agent's waiting start-plan request."
          : "Withdraw your own waiting start-plan request.") +
        " Use id and seen from approvals_get_approval and give a reason. The plan will not start. Unavailable to agents signed in on machines.",
    action: ({ id }) =>
      `${replace ? "replace" : "withdraw"} plan request ${id}${delegated ? " for the owner" : ""}`,
    async preview(values, context) {
      const current = await target(context, values, delegated);
      const { exact } = current;
      if (replace)
        return asLines({
          reason: values.reason,
          original: exact,
          replacement: (await successor(current)).details,
        });
      return asLines({ reason: values.reason, plan: exact });
    },
    async run(values, context) {
      const { userId, execution } = context;
      if (!execution) refused();
      const current = await target(context, values, delegated);
      const { agentId, decision } = current;
      const next = replace ? await successor(current) : undefined;
      const { approvedRequest } = execution;
      const found = await findShownTool(name);
      const agent = await findAgentWithName(userId, agentId);
      if (!found || !agent || isStopped(agent)) refused();
      const approved = approvedRequest
        ? await readRequest(userId, approvedRequest)
        : undefined;
      const saved = Object(approved?.input);
      const matches =
        approved?.status === "running" &&
        approved.agentId === agentId &&
        approved.tool === name &&
        saved.id === values.id &&
        saved.seen === values.seen &&
        saved.reason === values.reason;
      const { id, reason, seen } = values;
      const moved = await withdrawPlan(
        decision,
        decision.shown,
        {
          reason,
          seen,
          actor: {
            agentId,
            name: agent.name,
            returnsTo: agent.returnsTo,
            delegated,
            approvedRequest,
          },
        },
        async (transaction) => {
          const permissions = await holdPermissions(
            transaction,
            userId,
            agentId,
          );
          if (!permissions) refused();
          const verdict = mayCall(
            { ...agent, permissions },
            found.toolbox,
            found.tool,
          );
          if (
            !(verdict === "ask" && matches) &&
            !(verdict === "run" && !delegated)
          )
            refused();
        },
        next,
      );
      if (!moved) return conflict(userId, id);
      if (next) {
        const { plan, repo, tasks } = next.details;
        tell(
          userId,
          {
            kind: decision.kind,
            about: decision.about,
            notice: {
              title: "Replacement plan to start",
              text: noticeOf(tasks.length, plan, repo),
            },
          },
          next.id,
        );
        return { id, status: "superseded", supersededBy: next.id };
      }
      return { id, status: "withdrawn" };
    },
  });
}
