import type { NotificationEntry } from "../../../db/notifications";
import { answeredDecisionIds, withdrawnIds } from "../../../decisions/look";

export async function withDecisionAnswers(
  userId: string,
  entries: NotificationEntry[],
): Promise<NotificationEntry[]> {
  const ids = entries.flatMap(({ answered, requestId }) =>
    !answered && requestId ? [requestId] : [],
  );
  const [replied, withdrawn] = await Promise.all([
    answeredDecisionIds(userId, ids),
    withdrawnIds(userId, ids),
  ]);
  return entries.map((entry) => ({
    ...entry,
    withdrawn:
      entry.requestId !== null && withdrawn.get(entry.requestId) === false,
    superseded:
      entry.requestId !== null && withdrawn.get(entry.requestId) === true,
    answered:
      entry.answered ||
      (entry.requestId !== null && replied.has(entry.requestId)),
  }));
}
