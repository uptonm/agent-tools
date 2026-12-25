import { waitUntil } from "@vercel/functions";
import {
  countUnseen,
  listTargets,
  markSeen,
  recordArrival,
  recordFailure,
  type Target,
} from "../db/devices";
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
  /** Starts with what it is, such as "Approval". Never an agent's words. */
  readonly title: string;
  /** Which agent it's from. It named itself, so here its name is put in quotes, before the text. */
  readonly from?: string;
  /** Agent Tools' own words too, such as "suggests a change." */
  readonly text: string;
  /** The page that a tap opens. */
  readonly path: string;
  /** From then on, it's no use any more. */
  readonly endsAt?: Date;
  /** An agent sent it by itself, as often as it liked. So its sound is counted apart, and never makes anything else silent. */
  readonly isMessage?: boolean;
}

/** As WebKit's Declarative Web Push has it. Safari shows it by itself, elsewhere public/notifications.js does. */
const bodyOf = (
  { title, from, text, path }: Notice,
  isSilent: boolean,
): string =>
  JSON.stringify({
    web_push: 8030,
    notification: {
      title,
      body: from ? `${quoted(from, NAME_CHARACTERS)} ${text}` : text,
      navigate: `${ownAddress()}${path}`,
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
  { notice, keys }: { notice: Notice; keys: PushKeys },
  { isSilent, isCounted }: { isSilent: boolean; isCounted: boolean },
): Promise<Pushed> {
  let pushed: Pushed = "failed";
  try {
    const { address = "", key = "", secret = "" } = subscription();
    pushed = await push(
      { address, key, secret } satisfies Subscription,
      bodyOf(notice, isSilent),
      keys,
      notice.endsAt,
    );
  } catch (error) {
    console.error(`Notification not sent to a device: ${traceOf(error)}`);
  }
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
  return pushed;
}

async function sendToAll(
  userId: string,
  write: () => Promise<Notice | undefined>,
  keys: PushKeys,
): Promise<void> {
  const notice = await write();
  if (!notice) return;
  const { path, isMessage = false } = notice;
  const targets = await countUnseen(userId, path, isMessage);
  await Promise.all(
    targets.map((target) =>
      sendTo(
        userId,
        target,
        { notice, keys },
        { isSilent: !target.isLoud, isCounted: true },
      ),
    ),
  );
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

/** Sends one to every device that is on, with a sound, and says how many got it. */
export async function sendTest(
  userId: string,
): Promise<{ sent: number; failed: number }> {
  const keys = pushKeys();
  if (!keys) return { sent: 0, failed: 0 };
  const notice: Notice = {
    title: "Test",
    text: "Notifications get here.",
    path: "/notifications",
  };
  const targets = await listTargets(userId);
  const pushed = await Promise.all(
    targets.map((target) =>
      sendTo(
        userId,
        target,
        { notice, keys },
        { isSilent: false, isCounted: false },
      ),
    ),
  );
  const sent = pushed.filter((each) => each === "sent").length;
  return { sent, failed: pushed.length - sent };
}

/** For the pages that show what waits. They have to open, whatever happens here. */
export async function seen(userId: string): Promise<void> {
  try {
    if (pushKeys()) await markSeen(userId);
  } catch (error) {
    console.error(`Not saved: that the owner looked. ${traceOf(error)}`);
  }
}
