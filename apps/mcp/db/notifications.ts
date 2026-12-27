import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { note } from "../server/note";
import { db } from "./client";
import { approvals } from "./schema/approvals";
import { decisions } from "./schema/decisions";
import { type NotificationReason, notifications } from "./schema/notifications";
import { openValues, sealValues } from "./sealed-values";

const contentSchema = z.object({
  title: z.string(),
  text: z.string(),
  path: z.string(),
  from: z.string().optional(),
  model: z.string().optional(),
  context: z.string().optional(),
});

const deliverySchema = z.object({
  id: z.string(),
  name: z.string(),
  result: z.enum(["sent", "ended", "failed"]),
  loud: z.boolean(),
});

type Content = z.infer<typeof contentSchema>;
export type Delivery = z.infer<typeof deliverySchema>;

type Key = { userId: string; id: string };
const labelOf = ({ userId, id }: Key) => `${userId}/notification/${id}`;
const one = ({ userId, id }: Key) =>
  and(eq(notifications.userId, userId), eq(notifications.id, id));

export async function startNotification(
  key: Key,
  reason: NotificationReason,
  content: Content,
): Promise<void> {
  const requestId = z
    .uuid()
    .safeParse(content.path.match(/^\/approvals\/([^/]+)$/)?.[1]).data;
  await db()
    .insert(notifications)
    .values({
      ...key,
      reason,
      requestId,
      content: sealValues(labelOf(key), {
        title: content.title,
        text: content.text,
        path: content.path,
        ...(content.from && { from: content.from }),
        ...(content.context && { context: content.context }),
        ...(content.model && { model: content.model }),
      }),
    })
    .onConflictDoNothing();
}

export async function finishNotification(
  key: Key,
  deliveries: Delivery[],
): Promise<void> {
  await db()
    .update(notifications)
    .set({
      deliveries: sealValues(`${labelOf(key)}/deliveries`, {
        results: JSON.stringify(deliveries),
      }),
    })
    .where(one(key));
}

export async function openNotification(key: Key): Promise<string | undefined> {
  const [row] = await db()
    .select({ content: notifications.content })
    .from(notifications)
    .where(one(key));
  if (!row) return undefined;
  const { path } = contentSchema.parse(openValues(labelOf(key), row.content));
  await note("that a notification was opened", async () => {
    await db()
      .update(notifications)
      .set({ openedAt: sql`now()` })
      .where(and(one(key), isNull(notifications.openedAt)));
  });
  return path;
}

const logRows = () =>
  db()
    .select({
      id: notifications.id,
      userId: notifications.userId,
      reason: notifications.reason,
      content: notifications.content,
      deliveries: notifications.deliveries,
      createdAt: notifications.createdAt,
      openedAt: notifications.openedAt,
      approvalStatus: approvals.status,
      decisionAnswer: decisions.answer,
    })
    .from(notifications)
    .leftJoin(
      approvals,
      and(
        eq(approvals.userId, notifications.userId),
        eq(approvals.id, notifications.requestId),
      ),
    )
    .leftJoin(
      decisions,
      and(
        eq(decisions.userId, notifications.userId),
        eq(decisions.id, notifications.requestId),
      ),
    );

function entryOf(row: Awaited<ReturnType<typeof logRows>>[number]) {
  const label = labelOf(row);
  const content = contentSchema.parse(openValues(label, row.content));
  const deliveries = z
    .array(deliverySchema)
    .parse(
      JSON.parse(
        openValues(`${label}/deliveries`, row.deliveries ?? "").results ?? "[]",
      ),
    );
  return {
    id: row.id,
    reason: row.reason,
    createdAt: row.createdAt,
    openedAt: row.openedAt,
    answered:
      row.approvalStatus === "denied" ||
      row.approvalStatus === "running" ||
      row.approvalStatus === "done" ||
      row.approvalStatus === "unknown" ||
      row.decisionAnswer === "yes" ||
      row.decisionAnswer === "no" ||
      row.decisionAnswer === "choice",
    ...content,
    deliveries,
  };
}

export type NotificationEntry = ReturnType<typeof entryOf>;
export const LOG_SIZE = 100;

export async function listNotifications(
  userId: string,
): Promise<NotificationEntry[]> {
  const rows = await logRows()
    .where(
      and(
        eq(notifications.userId, userId),
        isNotNull(notifications.deliveries),
      ),
    )
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(LOG_SIZE);
  return rows.map(entryOf);
}

export async function readNotification(
  key: Key,
): Promise<NotificationEntry | undefined> {
  const [row] = await logRows().where(
    and(one(key), isNotNull(notifications.deliveries)),
  );
  return row && entryOf(row);
}
