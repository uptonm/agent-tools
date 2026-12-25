import { z } from "zod";
import type { T3CodeClient } from "../client";

/**
 * Whether the last run of a thread failed because the user's plan is used up.
 * T3 Code knows that exactly, and shows it in its own app. An app from outside
 * only gets the words, so those are read here.
 */

/** The end of a run: its error, and the notices right before it. */
const LAST_ITEMS = 20;
const MOST_LETTERS = 2_000;

const itemsSchema = z.object({
  items: z.array(
    z.object({
      type: z.string(),
      runId: z.string().nullable(),
      text: z.string().nullable(),
      updatedAt: z.iso.datetime({ offset: true }),
    }),
  ),
});

/**
 * What the providers and T3 Code 0.1.17 write, such as "You've hit your weekly
 * limit" and "Claude usage limit reached". With words that aren't here, the run
 * just failed.
 */
const USED_UP =
  /\b(?:usage|rate) limit (?:was )?reached\b|\byou[’']ve hit your [^\n·]*\blimit\b|\byou[’']re out of extra usage\b|\bhas reached their Subscription Sharing usage limit\b|\byou reached your workspace's limit\b/i;

/**
 * T3 Code's own notice for Claude. It's the only text with a time that's sure:
 * so long after the notice. The others name one on the clock of the machine,
 * and nobody says which time zone that is.
 */
const PAUSED =
  /^Claude usage limit reached\. This turn is paused until the (?:.+ )?limit resets(?: in (?:(\d{1,3})h)? ?(?:(\d{1,2})m)?)?\.$/;

/** Undefined when it failed for something else. `backAt` is only there when T3 Code said it for sure. */
export async function readUsedUp(
  client: T3CodeClient,
  { threadId, run }: { threadId: string; run: string },
): Promise<{ backAt?: Date } | undefined> {
  const { items } = await client.look(
    "t3_thread_read",
    {
      ...{ threadId, view: "activity" },
      ...{ limit: LAST_ITEMS, maxCharsPerItem: MOST_LETTERS },
    },
    itemsSchema,
  );
  // Both types only come from T3 Code itself. What an agent writes is a message.
  const ofRun = items.filter(({ runId }) => runId === run);
  const error = ofRun.findLast(({ type }) => type === "error");
  const times = ofRun.flatMap(({ type, text, updatedAt }) => {
    const notice = type === "system_notice" && PAUSED.exec(text ?? "");
    if (!notice) return [];
    const [, hours = "0", minutes = "0"] = notice;
    const wait = (Number(hours) * 60 + Number(minutes)) * 60_000;
    return [wait > 0 ? Date.parse(updatedAt) + wait : Number.NaN];
  });
  const isUsedUp = error ? USED_UP.test(error.text ?? "") : times.length > 0;
  if (!isUsedUp) return undefined;
  // With two limits at once, it's the later one. One without a time could be later still, and makes it NaN.
  const backAt = Math.max(...times);
  return Number.isFinite(backAt) ? { backAt: new Date(backAt) } : {};
}
