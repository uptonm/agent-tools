import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { note } from "../server/note";
import { agentIdentities } from "./agent-profiles";
import { statusNow } from "./approvals";
import { db } from "./client";
import { agents } from "./schema/agents";
import { approvals } from "./schema/approvals";
import { decisions } from "./schema/decisions";
import { messagesToOwner } from "./schema/messages";
import { type NotificationReason, notifications } from "./schema/notifications";
import { suggestions } from "./schema/suggestions";
import { openValues, sealValues } from "./sealed-values";

const contentSchema = z.object({
  title: z.string(),
  text: z.string(),
  path: z.string(),
  from: z.string().optional(),
  agentId: z.uuid().optional(),
  model: z.string().optional(),
  context: z.string().optional(),
});

const deliverySchema = z.object({
  id: z.string(),
  name: z.string(),
  result: z.enum(["sent", "ended", "failed"]),
  loud: z.boolean(),
  silence: z.enum(["recent", "muted"]).optional(),
  attemptedAt: z.iso.datetime().optional(),
  elapsedMs: z.number().nonnegative().int().optional(),
});

const disabledDeviceSchema = z.object({ id: z.string(), name: z.string() });
type Content = z.infer<typeof contentSchema>;
export type Delivery = z.infer<typeof deliverySchema>;
type DisabledDevice = z.infer<typeof disabledDeviceSchema>;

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
        ...(content.agentId && { agentId: content.agentId }),
        ...(content.context && { context: content.context }),
        ...(content.model && { model: content.model }),
      }),
    })
    .onConflictDoNothing();
}

export async function finishNotification(
  key: Key,
  deliveries: Delivery[],
  disabled: DisabledDevice[],
): Promise<void> {
  await db()
    .update(notifications)
    .set({
      deliveries: sealValues(`${labelOf(key)}/deliveries`, {
        results: JSON.stringify(deliveries),
        disabled: JSON.stringify(disabled),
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
      requestId: notifications.requestId,
      content: notifications.content,
      deliveries: notifications.deliveries,
      createdAt: notifications.createdAt,
      openedAt: notifications.openedAt,
      approvalStatus: statusNow,
      approvalAgent: approvals.agentId,
      decisionAsker: decisions.askedBy,
      decisionAbout: decisions.about,
      messageAgent: messagesToOwner.agentId,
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
    )
    .leftJoin(
      messagesToOwner,
      and(
        eq(messagesToOwner.userId, notifications.userId),
        eq(messagesToOwner.id, notifications.requestId),
      ),
    );

function entryOf(row: Awaited<ReturnType<typeof logRows>>[number]) {
  const label = labelOf(row);
  const { agentId, ...content } = contentSchema.parse(
    openValues(label, row.content),
  );
  const history = openValues(`${label}/deliveries`, row.deliveries ?? "");
  const deliveries = z
    .array(deliverySchema)
    .parse(JSON.parse(history.results ?? "[]"));
  return {
    id: row.id,
    requestId: row.requestId,
    reason: row.reason,
    createdAt: row.createdAt,
    openedAt: row.openedAt,
    approvalStatus: row.approvalStatus,
    answered:
      row.approvalStatus === "denied" ||
      row.approvalStatus === "running" ||
      row.approvalStatus === "done" ||
      row.approvalStatus === "unknown",
    ...content,
    senderId:
      agentId ??
      row.approvalAgent ??
      row.messageAgent ??
      (row.decisionAsker && "agentId" in row.decisionAsker
        ? row.decisionAsker.agentId
        : undefined),
    decisionAbout: row.decisionAbout,
    deliveries,
    disabledDevices: history.disabled
      ? z.array(disabledDeviceSchema).parse(JSON.parse(history.disabled))
      : undefined,
  };
}

/** Old suggestion notifications have a request and the original sign-in name. */
async function currentSenders(
  userId: string,
  rows: Awaited<ReturnType<typeof logRows>>,
) {
  const entries = rows.map(entryOf);
  const requests = entries.flatMap(({ senderId, decisionAbout, from }) =>
    !senderId &&
    from &&
    z.uuid().safeParse(decisionAbout).success &&
    decisionAbout
      ? [decisionAbout]
      : [],
  );
  const proposals = requests.length
    ? await db()
        .selectDistinct({
          request: suggestions.request,
          id: agents.id,
          name: agents.name,
        })
        .from(suggestions)
        .innerJoin(
          agents,
          and(eq(agents.id, suggestions.agentId), eq(agents.userId, userId)),
        )
        .where(
          and(
            eq(suggestions.userId, userId),
            inArray(suggestions.request, requests),
          ),
        )
    : [];
  const senders = entries.map(({ senderId, decisionAbout, from }) => {
    if (senderId) return senderId;
    const matches = proposals.filter(
      ({ request, name }) => request === decisionAbout && name === from,
    );
    return matches.length === 1 ? matches[0]?.id : undefined;
  });
  const identities = await agentIdentities(userId, senders);
  return entries.map(
    ({ senderId: _sender, decisionAbout: _about, ...entry }, index) => {
      const agent = identities.get(senders[index] ?? "");
      return {
        ...entry,
        from: agent?.name ?? entry.from,
        fromPicture: agent?.picture,
        sentFrom: entry.from,
      };
    },
  );
}

export type NotificationEntry = Awaited<
  ReturnType<typeof currentSenders>
>[number];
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
  return currentSenders(userId, rows);
}

export async function readNotification(
  key: Key,
): Promise<NotificationEntry | undefined> {
  const [row] = await logRows().where(
    and(one(key), isNotNull(notifications.deliveries)),
  );
  return row && (await currentSenders(key.userId, [row]))[0];
}

export async function nearbyNotifications(userId: string, id: string) {
  const read = () => db().select({ id: notifications.id }).from(notifications);
  const scope = and(
    eq(notifications.userId, userId),
    isNotNull(notifications.deliveries),
  );
  const position = sql`(${notifications.createdAt}, ${notifications.id})`;
  const here = db()
    .select({ createdAt: notifications.createdAt, id: notifications.id })
    .from(notifications)
    .where(one({ userId, id }));
  const [[newer], [older]] = await Promise.all([
    read()
      .where(and(scope, sql`${position} > ${here}`))
      .orderBy(asc(notifications.createdAt), asc(notifications.id))
      .limit(1),
    read()
      .where(and(scope, sql`${position} < ${here}`))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(1),
  ]);
  return { newer: newer?.id, older: older?.id };
}
