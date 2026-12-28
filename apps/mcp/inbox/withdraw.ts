import { defineTool, type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { isStopped, mayCall } from "../access/may-call";
import { asLines } from "../approvals/as-lines";
import { WITHDRAW, WITHDRAW_FOR_OWNER } from "../approvals/delegation";
import { findShownTool } from "../calls/run-tool";
import {
  findAgentToCarryOut,
  findAgentWithName,
  holdPermissions,
} from "../db/agents";
import { readRequest } from "../db/approvals";
import { LONGEST_SENTENCE } from "../decisions/kind";

import { planRequest, withdrawPlan } from "../decisions/withdraw";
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
  throw new ToolError("not_allowed", "You can't withdraw this plan request.");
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
    row?.status === "withdrawn"
      ? "Already withdrawn."
      : row?.saved
        ? "Already answered."
        : "The plan changed or no longer waits. Reopen it.",
  );
}

export function withdrawalTool(delegated: boolean) {
  const input = schema();
  const name = delegated ? WITHDRAW_FOR_OWNER : WITHDRAW;
  return defineTool({
    name,
    startsOff: true,
    effect: "destructive",
    careful: "Withdraws a plan",
    privateInputs: ["reason"],
    input,
    ...(delegated && { mostIs: "ask" as const }),
    title: delegated
      ? "Ask to withdraw another agent's plan request"
      : "Withdraw your own plan request",
    description:
      (delegated
        ? "Ask the owner each time to withdraw another agent's waiting start-plan request."
        : "Withdraw your own waiting start-plan request.") +
      " Use id and seen from approvals_get_approval and give a reason. The plan will not start. Unavailable to agents signed in on machines.",
    action: ({ id }) =>
      `withdraw plan request ${id}${delegated ? " for the owner" : ""}`,
    async preview(values, context) {
      const { exact } = await target(context, values, delegated);
      return asLines({ reason: values.reason, plan: exact });
    },
    async run(values, context) {
      const { userId, execution } = context;
      if (!execution) refused();
      const { agentId, decision } = await target(context, values, delegated);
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
      );
      if (!moved) return conflict(userId, id);
      return { id, status: "withdrawn" };
    },
  });
}
