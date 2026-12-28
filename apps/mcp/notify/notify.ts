import { setTimeout as sleep } from "node:timers/promises";
import { waitUntil } from "@vercel/functions";
import { z } from "zod";
import { agentIdentity } from "../db/agent-profiles";
import {
  countUnseen,
  isReachable,
  listDevices,
  listTargets,
  markSeen,
  recordArrival,
  recordFailure,
  type Target,
} from "../db/devices";
import { hashOf } from "../db/hash";
import { mutedNotificationReasons } from "../db/notification-sounds";
import {
  type Delivery,
  finishNotification,
  startNotification,
} from "../db/notifications";
import type { NotificationReason } from "../db/schema/notifications";
import {
  latestNotification,
  notificationRequestExists,
} from "../decisions/notification-requests";
import { note } from "../server/note";
import { ownAddress } from "../server/own-address";
import { traceOf } from "../server/trace";
import type { Subscription } from "./encrypt";
import { type PushKeys, pushKeys } from "./keys";
import { type Pushed, push } from "./push";

const PUSH_LIFETIME_MS = 60_000;
const BURST_MS = 500;
const reasons = new Set<NotificationReason>([
  "question",
  "approval",
  "test",
  "access",
]);

/**
 * One notification's entry in the owner's signed-in log.
 */
export interface Notice {
  readonly reason: NotificationReason;
  /** Starts with what it is, such as "Approval". Never an agent's words. */
  readonly title: string;
  /** Which agent it's from. It named itself, so here its name is put in quotes, before the text. */
  readonly from?: string;
  readonly agentId?: string | undefined;
  /** Agent Tools' own words too, such as "suggests a change." */
  readonly text: string;
  /** The page that a tap opens. */
  readonly path: string;
  /** Only shown in the owner's log. */
  readonly context?: string | undefined;
  readonly model?: string | undefined;
  /** From then on, it's no use any more. */
  readonly endsAt?: Date;
  /** An agent sent it by itself, as often as it liked. So its sound is counted apart, and never makes anything else silent. */
  readonly isMessage?: boolean;
}

export const RULES_NOTICE_PATH = "/rules";

interface RulesNotice {
  readonly id: string;
  readonly stillRelevant: () => Promise<boolean>;
}

/** As WebKit's Declarative Web Push has it. Safari shows it by itself, elsewhere public/notifications.js does. */
const bodyOf = (
  title: string,
  count: number,
  tag: string,
  navigate: string,
  isSilent: boolean,
  waiting: number | undefined,
): string =>
  JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body: `${count} received`,
      navigate: `${ownAddress()}${navigate}`,
      tag,
      renotify: !isSilent,
      silent: isSilent,
      lang: "en",
      dir: "ltr",
      app_badge: waiting?.toString(),
    },
  });

/** Sends to one device, and remembers how that went. It never throws, so one can't keep the others from theirs. */
async function sendTo(
  userId: string,
  { id, subscription }: Target,
  {
    notice,
    keys,
    payload,
    endsAt,
    topic,
    stillRelevant,
  }: {
    notice: Notice;
    keys: PushKeys;
    payload: string;
    endsAt: Date;
    topic: string;
    stillRelevant?: (() => Promise<boolean>) | undefined;
  },
  { isSilent, isCounted }: { isSilent: boolean; isCounted: boolean },
): Promise<Pick<Delivery, "result" | "attemptedAt" | "elapsedMs"> | undefined> {
  let pushed: Pushed = "failed";
  const attemptedAt = new Date().toISOString();
  const started = performance.now();
  try {
    const { address = "", key = "", secret = "" } = subscription();
    pushed = await push(
      { address, key, secret } satisfies Subscription,
      payload,
      keys,
      {
        endsAt,
        topic,
        canSend: async () =>
          (await isReachable(userId, id)) &&
          (!stillRelevant || (await stillRelevant())),
      },
    );
  } catch (error) {
    console.error(`Notification not sent to a device: ${traceOf(error)}`);
  }
  const elapsedMs = Math.round(performance.now() - started);
  await note("how a notification went", () =>
    pushed === "sent"
      ? recordArrival(userId, id)
      : recordFailure(userId, id, {
          hasEnded: pushed === "ended",
          wasCounted: isCounted,
          wasSilent: isSilent,
          isMessage: notice.isMessage === true,
          wasSkipped: pushed === "skipped",
        }),
  );
  return pushed === "skipped"
    ? undefined
    : { result: pushed, attemptedAt, elapsedMs };
}

async function sendToAll(
  userId: string,
  write: () => Promise<Notice | undefined>,
  keys: PushKeys,
  rules?: RulesNotice,
): Promise<void> {
  const receivedAt = Date.now();
  const pending = await write();
  if (!pending) return;
  if (!reasons.has(pending.reason)) return;
  const id =
    rules?.id ??
    z.uuid().safeParse(pending.path.match(/^\/approvals\/([^/]+)$/)?.[1]).data;
  if (!id) return;
  const endsAt = new Date(
    Math.min(
      receivedAt + PUSH_LIFETIME_MS,
      pending.endsAt?.getTime() ?? Infinity,
    ),
  );
  if (
    endsAt.getTime() <= Date.now() ||
    !(await (rules
      ? rules.stillRelevant()
      : notificationRequestExists(userId, id, { waiting: true })))
  )
    return;
  const devices = await listDevices(userId);
  if (!devices.some(({ isOn }) => isOn)) return;
  const agent =
    pending.agentId && (await agentIdentity(userId, pending.agentId));
  const notice = agent ? { ...pending, from: agent.name } : pending;
  const { path, isMessage = false } = notice;
  // The request or rule revision is the idempotency key across app instances.
  if (!(await startNotification({ userId, id }, notice.reason, notice))) return;
  await sleep(BURST_MS);
  const latest = rules
    ? { id, count: 1 }
    : await latestNotification(userId, notice.reason);
  if (latest?.id !== id || endsAt.getTime() <= Date.now()) return;
  const reasonMuted = (await mutedNotificationReasons(userId)).includes(
    notice.reason,
  );
  const targets = await countUnseen(userId, path, isMessage, reasonMuted);
  await deliver(userId, notice, keys, targets, {
    id,
    count: latest.count,
    endsAt,
    reasonMuted,
    stillRelevant:
      rules?.stillRelevant ??
      (async () =>
        (await latestNotification(userId, notice.reason))?.id === id),
    devices,
  });
}

async function deliver(
  userId: string,
  notice: Notice,
  keys: PushKeys,
  targets: (Target & { isLoud: boolean })[],
  {
    id,
    count,
    endsAt,
    reasonMuted,
    stillRelevant,
    devices,
  }: {
    id: string;
    count: number;
    endsAt: Date;
    reasonMuted: boolean;
    stillRelevant?: (() => Promise<boolean>) | undefined;
    devices: Awaited<ReturnType<typeof listDevices>>;
  },
): Promise<Delivery[]> {
  const attempted = new Set(targets.map((target) => target.id));
  const disabled = devices
    .filter(({ id, isOn }) => !isOn && !attempted.has(id))
    .map(({ id, name }) => ({ id, name }));
  const expired: Delivery[] = devices
    .filter(({ id, isOn, hasEnded }) => isOn && hasEnded && !attempted.has(id))
    .map(({ id, name }) => ({ id, name, result: "ended", loud: false }));
  const key = { userId, id };
  const navigate = `/notifications/${id}/open`;
  const topic = stillRelevant ? notice.reason : "device-test";
  const title = stillRelevant ? "Agent Tools" : "Test";
  // The notification's burst count and the app's waiting count serve different purposes.
  // The registry for waiting decisions includes kinds that call notify.
  const waiting = targets.length
    ? await import("../inbox/count")
        .then(({ countWaiting }) => countWaiting(userId))
        .catch(() => undefined)
    : undefined;
  const results = await Promise.all(
    targets.map(async (target): Promise<Delivery | undefined> => {
      const attempted = await sendTo(
        userId,
        target,
        {
          notice,
          keys,
          endsAt,
          topic: hashOf(`${userId}/push/${topic}`).slice(0, 32),
          stillRelevant,
          payload: bodyOf(
            title,
            count,
            topic,
            navigate,
            !target.isLoud,
            waiting,
          ),
        },
        {
          isSilent: !target.isLoud,
          isCounted: !!stillRelevant,
        },
      );
      if (!attempted) return undefined;
      return {
        id: target.id,
        name: target.name,
        ...attempted,
        loud: target.isLoud,
        silence: target.isLoud
          ? undefined
          : reasonMuted || target.soundMuted
            ? "muted"
            : "recent",
      };
    }),
  );
  const deliveries = [
    ...results.filter((entry) => entry !== undefined),
    ...expired,
  ];
  await note("the notification delivery results", () =>
    finishNotification(key, deliveries, disabled),
  );
  return deliveries;
}

/**
 * Tells the owner that something waits for them, on every device that they
 * turned on. The first one makes a sound. Until they've looked, more come
 * without one, but only for some hours. After a message from an agent, the
 * first one that isn't a message still makes its sound.
 *
 * Call it after what waits is saved. It never throws, and nobody waits for it:
 * `write` and everything after it run in the background. Without a notice,
 * nothing is sent.
 */
export function notify(
  userId: string,
  write: () => Promise<Notice | undefined>,
): void {
  backgroundNotice(userId, write);
}

export function notifyRuleSuggestion(userId: string, rules: RulesNotice): void {
  backgroundNotice(
    userId,
    async () => ({
      reason: "approval",
      title: "Approval: Suggested rule change",
      text: "A rule change is ready to review.",
      path: RULES_NOTICE_PATH,
      context: "Rules and skills",
    }),
    rules,
  );
}

function backgroundNotice(
  userId: string,
  write: () => Promise<Notice | undefined>,
  rules?: RulesNotice,
): void {
  try {
    const keys = pushKeys();
    if (!keys) return;
    waitUntil(
      sendToAll(userId, write, keys, rules).catch((error) =>
        console.error(`Notification not sent: ${traceOf(error)}`),
      ),
    );
  } catch (error) {
    console.error(`Notification not sent: ${traceOf(error)}`);
  }
}

/** Sends one to the selected device or all enabled devices, skipping the timer but honoring sound settings. */
export async function sendTest(
  userId: string,
  onlyDevice?: string,
): Promise<{ sent: number; failed: number; deliveries: Delivery[] }> {
  const keys = pushKeys();
  if (!keys) return { sent: 0, failed: 0, deliveries: [] };
  const endsAt = new Date(Date.now() + PUSH_LIFETIME_MS);
  const notice: Notice = {
    reason: "test",
    title: "Test",
    text: "Notifications get here.",
    path: "/notifications",
  };
  const [targets, mutedReasons, devices] = await Promise.all([
    listTargets(userId),
    mutedNotificationReasons(userId),
    onlyDevice ? [] : listDevices(userId),
  ]);
  const reasonMuted = mutedReasons.includes(notice.reason);
  const selected = targets.filter(
    ({ id }) => onlyDevice === undefined || id === onlyDevice,
  );
  if (
    !selected.length &&
    !devices.some(({ isOn, hasEnded }) => isOn && hasEnded)
  )
    return { sent: 0, failed: 0, deliveries: [] };
  const id = crypto.randomUUID();
  await startNotification({ userId, id }, notice.reason, notice);
  const deliveries = await deliver(
    userId,
    notice,
    keys,
    selected.map((target) => ({
      ...target,
      isLoud: !reasonMuted && !target.soundMuted,
    })),
    { id, count: 1, endsAt, reasonMuted, devices },
  );
  const sent = deliveries.filter(({ result }) => result === "sent").length;
  return { sent, failed: deliveries.length - sent, deliveries };
}

/** For the pages that show what waits. They have to open, whatever happens here. */
export async function seen(userId: string): Promise<void> {
  try {
    if (pushKeys()) await markSeen(userId);
  } catch (error) {
    console.error(`Not saved: that the owner looked. ${traceOf(error)}`);
  }
}
