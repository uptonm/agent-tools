import { readDecision, withdrawPlan } from "../db/decisions";
import { LONGEST_SENTENCE } from "./kind";
import { lookUp } from "./look";

export { withdrawPlan };

export async function planRequest(userId: string, id: string) {
  const row = await readDecision(userId, id);
  return row?.kind === "start-plan" ? row : undefined;
}

export async function withdrawAsOwner(
  userId: string,
  id: string,
  seen: string,
  reason: string,
) {
  const row = await readDecision(userId, id);
  if (
    row?.kind !== "start-plan" ||
    !reason.trim() ||
    reason.length > LONGEST_SENTENCE
  )
    return "changed";
  if (row.status !== "waiting") return row.status;
  const current = await lookUp(row, { onlyLooks: true });
  if (!current.shown || current.seen !== seen) return "changed";
  if (await withdrawPlan(row, current.shown, { reason, seen }))
    return "withdrawn";
  return (await readDecision(userId, id))?.status ?? "changed";
}
