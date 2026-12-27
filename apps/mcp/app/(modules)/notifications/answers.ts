import type { NotificationEntry } from "../../../db/notifications";
import { answeredDecisionIds } from "../../../decisions/look";

export async function withDecisionAnswers(
  userId: string,
  entries: NotificationEntry[],
): Promise<NotificationEntry[]> {
  const ids = entries.flatMap(({ answered, requestId }) =>
    !answered && requestId ? [requestId] : [],
  );
  const replied = await answeredDecisionIds(userId, ids);
  return entries.map((entry) => ({
    ...entry,
    answered:
      entry.answered ||
      (entry.requestId !== null && replied.has(entry.requestId)),
  }));
}
