import { z } from "zod";
import type { T3CodeClient } from "../client";

/**
 * Why the last run of a thread failed, and whether the provider's credits are
 * used up. T3 Code knows both exactly, and shows them in its own app. An app
 * from outside only gets the words, so those are read here.
 */

/** The end of a run: its error, and the notices right before it. */
const LAST_ITEMS = 20;
const MOST_LETTERS = 2_000;

export interface Failure {
  /** In the words of T3 Code or the provider. */
  readonly text: string | undefined;
  /** Undefined when it failed for something else. */
  readonly noCredits: NoCredits | undefined;
}

export interface NoCredits {
  /** When they're back, as an ISO date. Undefined when T3 Code didn't say it for sure. */
  readonly backAt: string | undefined;
  /** Whether other models of the same provider still have some, as with Claude's weekly limit for Opus. */
  readonly isOnlyThisModel: boolean;
}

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
 * just failed, and the page still shows them.
 */
const NO_CREDITS =
  /\b(?:usage|rate) limit (?:was )?reached\b|\byou[’']ve hit your [^\n·]*\blimit\b|\byou[’']re out of extra usage\b|\bhas reached their Subscription Sharing usage limit\b|\byou reached your workspace's limit\b/i;

/**
 * T3 Code's own notice for Claude. It's the only text with a time that's sure:
 * so long after the notice. The others name one on the clock of the machine,
 * and nobody says which time zone that is.
 */
const PAUSED =
  /^Claude usage limit reached\. This turn is paused until the (?:(.+) )?limit resets(?: in (?:(\d{1,3})h)? ?(?:(\d{1,2})m)?)?\.$/;
/** The windows that hold for every model. The others are named after one, such as "7-day Opus". */
const FOR_ALL_MODELS: readonly (string | undefined)[] = [
  "5-hour",
  "7-day",
  "overage",
  undefined,
];

function readNotice(text: string, at: string) {
  const match = PAUSED.exec(text);
  if (!match) return undefined;
  const [, window, hours = "0", minutes = "0"] = match;
  const wait = (Number(hours) * 60 + Number(minutes)) * 60_000;
  return {
    backAt: wait > 0 ? Date.parse(at) + wait : undefined,
    isOnlyThisModel: !FOR_ALL_MODELS.includes(window),
  };
}

export async function readFailure(
  client: T3CodeClient,
  { threadId, run }: { threadId: string; run: string },
): Promise<Failure> {
  const { items } = await client.look(
    "t3_thread_read",
    {
      threadId,
      view: "activity",
      limit: LAST_ITEMS,
      maxCharsPerItem: MOST_LETTERS,
    },
    itemsSchema,
  );
  // Both types only come from T3 Code itself. What an agent writes is a message.
  const ofRun = items.filter(({ runId }) => runId === run);
  const error = ofRun.findLast(({ type }) => type === "error");
  const notices = ofRun.flatMap(({ type, text, updatedAt }) => {
    const notice =
      type === "system_notice" ? readNotice(text ?? "", updatedAt) : undefined;
    return notice ? [notice] : [];
  });
  const isOut = error ? NO_CREDITS.test(error.text ?? "") : notices.length > 0;
  const times = notices.map(({ backAt }) => backAt);
  // With two limits at once, it's the later one. One without a time could be later still.
  const isKnown = times.length > 0 && !times.includes(undefined);
  return {
    text: error?.text ?? undefined,
    noCredits: isOut
      ? {
          backAt: isKnown
            ? new Date(
                Math.max(...times.filter((time) => time !== undefined)),
              ).toISOString()
            : undefined,
          isOnlyThisModel:
            notices.length > 0 &&
            notices.every(({ isOnlyThisModel }) => isOnlyThisModel),
        }
      : undefined,
  };
}
