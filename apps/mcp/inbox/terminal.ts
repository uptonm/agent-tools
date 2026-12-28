import { readRequest, type SavedRequest } from "../db/approvals";
import { type Decision, findDecision } from "../decisions/look";

const deadline = {
  actor: { name: "Agent Tools" },
  reason: "The deadline passed before anyone answered.",
};

export function retiredDecision(decision: Decision) {
  if (decision.status === "late")
    return { state: "expired" as const, ...deadline };
  const withdrawal = decision.ending?.withdrawal;
  if (decision.status !== "withdrawn" || !withdrawal) return;
  const { supersededBy, actor, reason } = withdrawal;
  return {
    state: supersededBy ? ("superseded" as const) : ("withdrawn" as const),
    actor: actor
      ? {
          name: actor.name,
          address: actor.returnsTo,
          forOwner: actor.delegated,
        }
      : { name: "The owner" },
    reason,
    ...(supersededBy && { supersededBy }),
  };
}

export function retiredCall(request: SavedRequest) {
  if (
    request.status === "expired" ||
    (request.status === "waiting" && request.expiresAt <= new Date())
  )
    return { state: "expired" as const, ...deadline };
}

export async function retirement(userId: string, id: string) {
  const request = await readRequest(userId, id);
  if (request) return retiredCall(request);
  const decision = await findDecision(userId, id, { onlyLooks: true });
  if (decision && !decision.isUnreadable) return retiredDecision(decision);
}
