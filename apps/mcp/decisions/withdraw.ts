import { readDecision, retireDecision, withdrawPlan } from "../db/decisions";
import { LONGEST_SENTENCE } from "./kind";
import { lookUp } from "./look";

export { retireDecision, withdrawPlan };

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

function withdrawalConflict(row: Awaited<ReturnType<typeof readDecision>>) {
  if (!row) return "Unavailable";
  if (row.ending?.withdrawal?.supersededBy) return "Superseded";
  if (row.status === "withdrawn") return "Already withdrawn";
  if (row.status === "late") return "Expired";
  if (row.saved) return "Already answered";
  return "Changed";
}

export async function withdrawPlansAsOwner(
  userId: string,
  items: readonly { id: string; seen: string; plan: string }[],
  reason: string,
) {
  const results: { id: string; plan: string; status: string }[] = [];
  for (const { id, seen, plan } of items) {
    try {
      const row = await planRequest(userId, id);
      if (row?.status !== "waiting") {
        results.push({ id, plan, status: withdrawalConflict(row) });
        continue;
      }
      const status = await withdrawAsOwner(userId, id, seen, reason);
      const result =
        status === "withdrawn"
          ? "Withdrawn"
          : withdrawalConflict(await planRequest(userId, id));
      results.push({ id, plan, status: result });
    } catch {
      results.push({ id, plan, status: "Try again" });
    }
  }
  return results;
}
