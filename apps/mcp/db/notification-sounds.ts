import { and, eq } from "drizzle-orm";
import { db } from "./client";
import {
  type NotificationReason,
  notificationSounds,
} from "./schema/notifications";

export async function mutedNotificationReasons(userId: string) {
  const rows = await db()
    .select({ reason: notificationSounds.reason })
    .from(notificationSounds)
    .where(
      and(
        eq(notificationSounds.userId, userId),
        eq(notificationSounds.muted, true),
      ),
    );
  return rows.map(({ reason }) => reason);
}

export async function setNotificationSound(
  userId: string,
  reason: NotificationReason,
  muted: boolean,
): Promise<void> {
  await db()
    .insert(notificationSounds)
    .values({ userId, reason, muted })
    .onConflictDoUpdate({
      target: [notificationSounds.userId, notificationSounds.reason],
      set: { muted },
    });
}
