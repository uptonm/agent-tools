import { waitUntil } from "@vercel/functions";
import { agentIdentity } from "../db/agent-profiles";
import {
  countUnseen,
  listDevices,
  listTargets,
  markSeen,
  recordArrival,
  recordFailure,
  type Target,
} from "../db/devices";
import { mutedNotificationReasons } from "../db/notification-sounds";
import {
  type Delivery,
  finishNotification,
  startNotification,
} from "../db/notifications";
import type { NotificationReason } from "../db/schema/notifications";
import { note } from "../server/note";
import { ownAddress } from "../server/own-address";
import { traceOf } from "../server/trace";
import type { Subscription } from "./encrypt";
import { type PushKeys, pushKeys } from "./keys";
import { type Pushed, push } from "./push";
import { quoted } from "./quoted";

/** Longer than any agent's real name. */
const NAME_CHARACTERS = 40;

/**
 * One notification. Anybody can read it on a lock screen, so nothing private
 * may be in it.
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

/** As WebKit's Declarative Web Push has it. Safari shows it by itself, elsewhere public/notifications.js does. */
const bodyOf = (
  { title, from, text, path }: Notice,
  navigate: string,
  isSilent: boolean,
): string =>
  JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body: from ? `${quoted(from, NAME_CHARACTERS)} ${text}` : text,
      navigate: `${ownAddress()}${navigate}`,
      // The next one about the same takes its place, and so does a second copy
      // after a try that seemed to fail.
      tag: path,
      renotify: !isSilent,
      silent: isSilent,
      lang: "en",
      dir: "ltr",
    },
  });

/** Sends to one device, and remembers how that went. It never throws, so one can't keep the others from theirs. */
async function sendTo(
  userId: string,
  { id, subscription }: Target,
  {
    notice,
    keys,
    navigate,
  }: { notice: Notice; keys: PushKeys; navigate: string },
  { isSilent, isCounted }: { isSilent: boolean; isCounted: boolean },
): Promise<Pick<Delivery, "result" | "attemptedAt" | "elapsedMs">> {
  let pushed: Pushed = "failed";
  const attemptedAt = new Date().toISOString();
  const started = performance.now();
  try {
    const { address = "", key = "", secret = "" } = subscription();
    pushed = await push(
      { address, key, secret } satisfies Subscription,
      bodyOf(notice, navigate, isSilent),
      keys,
      notice.endsAt,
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
        }),
  );
  return { result: pushed, attemptedAt, elapsedMs };
}

async function sendToAll(
  userId: string,
  write: () => Promise<Notice | undefined>,
  keys: PushKeys,
): Promise<void> {
  const pending = await write();
  if (!pending) return;
  const agent =
    pending.agentId && (await agentIdentity(userId, pending.agentId));
  const notice = agent ? { ...pending, from: agent.name } : pending;
  const { path, isMessage = false } = notice;
  const reasonMuted = (await mutedNotificationReasons(userId)).includes(
    notice.reason,
  );
  const targets = await countUnseen(userId, path, isMessage, reasonMuted);
  await deliver(userId, notice, keys, targets, true, reasonMuted);
}

async function deliver(
  userId: string,
  notice: Notice,
  keys: PushKeys,
  targets: (Target & { isLoud: boolean })[],
  isCounted: boolean,
  reasonMuted: boolean,
  onlyDevice?: string,
): Promise<Delivery[]> {
  const attempted = new Set(targets.map((target) => target.id));
  const devices = onlyDevice ? [] : await listDevices(userId).catch(() => []);
  const disabled = devices
    .filter(({ id, isOn }) => !isOn && !attempted.has(id))
    .map(({ id, name }) => ({ id, name }));
  const expired: Delivery[] = devices
    .filter(({ id, isOn, hasEnded }) => isOn && hasEnded && !attempted.has(id))
    .map(({ id, name }) => ({ id, name, result: "ended", loud: false }));
  if (targets.length === 0 && expired.length === 0) return [];

  const id = crypto.randomUUID();
  const key = { userId, id };
  let navigate = notice.path;
  const { title, from, agentId, text, path, context, model } = notice;
  await note("the notification log entry", async () => {
    await startNotification(key, notice.reason, {
      title,
      from,
      agentId,
      text,
      path,
      context,
      model,
    });
    navigate = `/notifications/${id}/open`;
  });
  const results = await Promise.all(
    targets.map(
      async (target): Promise<Delivery> => ({
        id: target.id,
        name: target.name,
        ...(await sendTo(
          userId,
          target,
          { notice, keys, navigate },
          {
            isSilent: !target.isLoud,
            isCounted,
          },
        )),
        loud: target.isLoud,
        silence: target.isLoud
          ? undefined
          : reasonMuted || target.soundMuted
            ? "muted"
            : "recent",
      }),
    ),
  );
  const deliveries = [...results, ...expired];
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
  try {
    const keys = pushKeys();
    if (!keys) return;
    waitUntil(
      sendToAll(userId, write, keys).catch((error) =>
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
  const notice: Notice = {
    reason: "test",
    title: "Test",
    text: "Notifications get here.",
    path: "/notifications",
    endsAt: new Date(Date.now() + 60_000),
  };
  const [targets, mutedReasons] = await Promise.all([
    listTargets(userId),
    mutedNotificationReasons(userId),
  ]);
  const reasonMuted = mutedReasons.includes(notice.reason);
  const deliveries = await deliver(
    userId,
    notice,
    keys,
    targets
      .filter(({ id }) => onlyDevice === undefined || id === onlyDevice)
      .map((target) => ({
        ...target,
        isLoud: !reasonMuted && !target.soundMuted,
      })),
    false,
    reasonMuted,
    onlyDevice,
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
