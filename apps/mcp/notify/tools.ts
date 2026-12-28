import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import {
  LOG_SIZE,
  listNotifications,
  type NotificationEntry,
  readNotification,
} from "../db/notifications";
import { notificationDecisionSenders } from "../decisions/look";
import { pushKeys } from "./keys";
import { withDecisionAnswers } from "./log-answers";
import {
  deliveryOf,
  deviceOutcome,
  matchingEntries,
  outcomes,
  reasonOptions,
  requestOf,
  titleOf,
} from "./log-entries";
import { preferences } from "./preferences";

const listInput = z.strictObject({
  limit: z.int().min(1).max(20).default(10),
  after: z.uuid().optional().describe("Pass next from the preceding page."),
  reason: z.enum(reasonOptions).optional(),
  outcome: z.enum(outcomes).optional(),
  q: z
    .string()
    .trim()
    .max(200)
    .optional()
    .describe("Search as on Notifications."),
});
const getInput = z.strictObject({ id: z.uuid() });

function summary(entry: NotificationEntry) {
  const { count: _, problems, ...delivery } = deliveryOf(entry);
  return {
    id: entry.id,
    href: `/notifications/${entry.id}`,
    title: titleOf(entry),
    reason: entry.reason,
    from: entry.from ?? "Agent Tools",
    request: requestOf(entry),
    requestId: entry.requestId ?? null,
    createdAt: entry.createdAt.toISOString(),
    openedAt: entry.openedAt?.toISOString() ?? null,
    delivery: { ...delivery, problems: problems || null },
  };
}

async function readLog(userId: string, input: z.output<typeof listInput>) {
  const enabled = !!pushKeys();
  const entries = enabled
    ? await withDecisionAnswers(
        userId,
        await listNotifications(userId, notificationDecisionSenders),
      )
    : [];
  const selected = matchingEntries(entries, {
    reason: input.reason ?? "",
    outcome: input.outcome ?? "",
    q: input.q ?? "",
  });
  const offset = input.after
    ? selected.findIndex(({ id }) => id === input.after) + 1
    : 0;
  if (enabled && input.after && offset === 0)
    throw new ToolError(
      "invalid_input",
      "This cursor is outside the matching log. Start again without after.",
    );
  const page = selected.slice(offset, offset + input.limit);
  return {
    state: enabled ? "enabled" : "disabled",
    windowLimit: LOG_SIZE,
    ...(enabled && { preferences: await preferences(userId) }),
    total: entries.length,
    matching: selected.length,
    byReason: Object.fromEntries(
      reasonOptions.map((reason) => [
        reason,
        entries.filter((entry) => entry.reason === reason).length,
      ]),
    ),
    entries: page.map(summary),
    next:
      offset + page.length < selected.length ? (page.at(-1)?.id ?? null) : null,
  };
}

async function readEntry(userId: string, id: string) {
  if (!pushKeys())
    throw new ToolError(
      "not_found",
      "Notifications are unavailable on this site.",
    );
  const stored = await readNotification(
    { userId, id },
    notificationDecisionSenders,
  );
  if (!stored)
    throw new ToolError("not_found", "No notification with that ID.");
  const [entry = stored] = await withDecisionAnswers(userId, [stored]);
  return {
    ...summary(entry),
    deliveries: entry.deliveries.map((delivery) => ({
      ...delivery,
      outcome: deviceOutcome[delivery.result],
      attemptedAt: delivery.attemptedAt ?? null,
      elapsedMs: delivery.elapsedMs ?? null,
      silence: delivery.silence ?? null,
    })),
    disabledDevices: entry.disabledDevices ?? null,
  };
}

const list = defineTool({
  name: "notifications_list",
  description:
    "Read the Notifications page's device IDs, sound preferences, recent log and counts, with the same reason, outcome and search filters.",
  effect: "read",
  startsOff: true,
  input: listInput,
  privateInputs: ["q"],
  run: (input, { userId }) => readLog(userId, input),
});

const get = defineTool({
  name: "notifications_get",
  description:
    "Read a notification's log entry and per-device delivery trace by its exact ID.",
  effect: "read",
  startsOff: true,
  input: getInput,
  run: ({ id }, { userId }) => readEntry(userId, id),
});

export const notificationTools = [list, get];

export function notificationsAnswer(
  tool: string,
  input: unknown,
  { userId }: { userId: string },
) {
  if (tool === list.name) return readLog(userId, listInput.parse(input));
  if (tool === get.name) return readEntry(userId, getInput.parse(input).id);
  throw new Error(`No answer for ${tool}.`);
}
