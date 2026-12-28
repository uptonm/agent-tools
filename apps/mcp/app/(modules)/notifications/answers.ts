import type { NotificationEntry } from "../../../db/notifications";
import { notificationDecisionState } from "../../../decisions/look";
import { retirement } from "../../../inbox/terminal";

export async function withDecisionAnswers(
  userId: string,
  entries: NotificationEntry[],
): Promise<NotificationEntry[]> {
  return Promise.all(
    entries.map(async (entry) => {
      const { requestId, approvalStatus } = entry;
      const decision =
        requestId && !approvalStatus
          ? await notificationDecisionState(userId, requestId)
          : undefined;
      const terminal =
        requestId &&
        (approvalStatus === "expired" ||
          decision?.expired ||
          decision?.withdrawn ||
          decision?.superseded)
          ? await retirement(userId, requestId)
          : undefined;
      return {
        ...entry,
        expired: decision?.expired,
        withdrawn: decision?.withdrawn,
        superseded: decision?.superseded,
        answered: entry.answered || decision?.answered === true,
        terminal,
      };
    }),
  );
}
