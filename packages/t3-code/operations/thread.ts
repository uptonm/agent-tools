import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { unexpected } from "../ask";
import type { T3CodeClient } from "../client";
import { readUsedUp } from "./usage";

/** Enough to find the agent's last message behind a few of the user's. */
const MESSAGES = 20;
/** The most that T3 Code gives of one message. */
const MAX_LETTERS = 20_000;
/** Additional page and text reads for one observation, even for a very long turn. */
const HISTORY_READS = 16;

const itemSchema = z.object({
  type: z.string(),
  text: z.string().nullable(),
  textTruncated: z.boolean(),
  runId: z.string().nullish(),
  itemId: z.string().optional(),
  nextTextOffset: z.number().int().nonnegative().nullish(),
  updatedAt: z.string().optional(),
});
type Item = z.infer<typeof itemSchema>;

const threadSchema = z.object({
  thread: z.object({
    // A newer T3 Code may have one more.
    status: z.string(),
    latestRunId: z.string().nullable(),
    pendingRequestCount: z.number(),
    pullRequests: z
      .array(z.object({ watching: z.boolean().optional() }))
      .nullish(),
  }),
  items: z.array(itemSchema),
  hasMore: z.boolean().optional(),
  earlierPosition: z.number().int().nonnegative().nullish(),
});

type State = "works" | "done" | "failed" | "stopped";

const STATES: Readonly<Record<string, State>> = {
  // Nothing ran in it yet, and a start always comes with something to do.
  idle: "works",
  preparing: "works",
  queued: "works",
  starting: "works",
  running: "works",
  // For something that runs in the background, not for a person.
  waiting: "works",
  completed: "done",
  interrupted: "stopped",
  cancelled: "stopped",
  rolled_back: "stopped",
  failed: "failed",
};

export interface Thread {
  /**
   * `asks`: it waits for the user, who answers in T3 Code. `out-of-usage`: its
   * last run failed because of that. It only goes on when somebody writes to
   * it, or when T3 Code is set to do that by itself.
   */
  readonly state: State | "asks" | "out-of-usage" | "gone";
  readonly backAt?: Date;
  /** Markdown that an agent wrote. It may be from before the last thing that was sent. */
  readonly lastMessage?: string;
  readonly turn?: string;
  readonly messageTurn?: string;
  readonly earlierMessages?: readonly string[];
  readonly messageTruncated?: boolean;
  readonly isWatching?: boolean;
}

export interface ThreadHistory {
  readonly afterTurn?: string | undefined;
  readonly since?: Date | undefined;
  readonly onlyCurrentTurn?: true;
}

const isGone = (error: unknown) =>
  error instanceof ToolError && error.code === "not_found";

const wordsOf = (item: Item) =>
  `${item.text ?? ""}${item.textTruncated ? " […]" : ""}`;

const lastAssistant = (items: readonly Item[]) =>
  items.findLastIndex(
    ({ type, text, textTruncated }) =>
      type === "assistant_message" && (text || textTruncated),
  );

/** The last turn with words can be earlier than the latest turn. */
function earlierInTurn(items: readonly Item[], latest: string | null) {
  const last = lastAssistant(items);
  const source =
    items[last]?.runId ??
    items.slice(0, last + 1).findLast(({ runId }) => runId)?.runId ??
    latest;
  const first = source ? items.findIndex(({ runId }) => runId === source) : -1;
  const previous =
    first < 0
      ? -1
      : items
          .slice(0, first)
          .findLastIndex(({ runId }) => runId != null && runId !== source);
  const messages = items
    .slice(previous + 1)
    .filter(
      ({ type, runId }) =>
        type === "assistant_message" && (!source || !runId || runId === source),
    );
  return { messages, foundStart: previous >= 0 && last >= 0 };
}

type Page = z.infer<typeof threadSchema>;

function historySince(
  items: readonly Item[],
  latest: string | null,
  history?: ThreadHistory,
) {
  if (!history) return earlierInTurn(items, latest);
  const { afterTurn, since } = history;
  const boundary = items.findLastIndex(({ runId, updatedAt }) =>
    afterTurn
      ? runId === afterTurn
      : since !== undefined &&
        updatedAt !== undefined &&
        new Date(updatedAt) <= since,
  );
  const messages = items
    .slice(boundary + 1)
    .filter(({ type }) => type === "assistant_message");
  return { messages, foundStart: boundary >= 0 };
}

async function completedTurn(
  first: Page,
  readMore: (input: Record<string, unknown>) => Promise<Page | undefined>,
  history?: ThreadHistory,
) {
  const { latestRunId } = first.thread;
  let page = first;
  let items = first.items;
  let group = historySince(items, latestRunId, history);
  let before: number | undefined;
  let incomplete = false;
  while (
    !group.foundStart &&
    (page.earlierPosition != null ||
      (page.hasMore ?? page.items.length >= MESSAGES))
  ) {
    const cursor = page.earlierPosition;
    if (cursor == null || (before !== undefined && cursor >= before)) {
      incomplete = true;
      break;
    }
    const older = await readMore({ beforePosition: cursor });
    if (!older || older.items.length === 0) {
      incomplete = true;
      break;
    }
    before = cursor;
    page = older;
    items = [...older.items, ...items];
    group = historySince(items, latestRunId, history);
  }

  // A cursor from an earlier look is no proof that the remaining history is complete.
  incomplete ||= Boolean(
    history?.afterTurn &&
      !items.some(({ runId }) => runId === history.afterTurn),
  );
  incomplete ||= items
    .slice(lastAssistant(items) + 1)
    .some(({ type, text }) => type === "assistant_message" && text === null);
  const messages: Item[] = [];
  for (const item of group.messages) {
    let fragment = item;
    let text = item.text ?? "";
    let previousOffset = 0;
    while (item.itemId && fragment.textTruncated) {
      const offset = fragment.nextTextOffset;
      if (offset == null || offset <= previousOffset) break;
      const read = await readMore({ itemId: item.itemId, textOffset: offset });
      const next = read?.items.find(({ itemId }) => itemId === item.itemId);
      if (!next?.text) break;
      previousOffset = offset;
      text += next.text;
      fragment = next;
    }
    incomplete ||= !item.runId || item.text === null || fragment.textTruncated;
    if (text || fragment.textTruncated) {
      messages.push({ ...item, text, textTruncated: fragment.textTruncated });
    }
  }
  const last = messages.at(-1);
  const earlier = messages.slice(0, -1);
  return {
    ...(last && {
      lastMessage: wordsOf(last),
      ...(last.runId && { messageTurn: last.runId }),
    }),
    ...(earlier.length > 0 && { earlierMessages: earlier.map(wordsOf) }),
    ...(incomplete && { messageTruncated: true }),
  };
}

export async function readThread(
  client: T3CodeClient,
  threadId: string,
  history?: ThreadHistory,
): Promise<Thread> {
  const input = {
    ...{ threadId, view: "messages" },
    limit: history?.onlyCurrentTurn ? 1 : MESSAGES,
    maxCharsPerItem: history?.onlyCurrentTurn ? 1 : MAX_LETTERS,
  };
  const read = await client
    .look("t3_thread_read", input, threadSchema)
    .catch((error) => {
      if (isGone(error)) return undefined;
      throw error;
    });
  if (!read) return { state: "gone" };
  const { thread, items } = read;
  const turn = thread.latestRunId;
  const current = turn ? { turn } : {};
  if (history?.onlyCurrentTurn && thread.pendingRequestCount > 0)
    return { state: "asks", ...current };
  const last = items[lastAssistant(items)];
  const said = last && {
    lastMessage: wordsOf(last),
    ...(last.runId && { messageTurn: last.runId }),
    ...(last.textTruncated && { messageTruncated: true }),
  };
  if (thread.pendingRequestCount > 0) return { state: "asks", ...said };
  const state = Object.hasOwn(STATES, thread.status) && STATES[thread.status];
  if (!state) throw unexpected();
  if (history?.onlyCurrentTurn) return { state, ...current };
  let reads = HISTORY_READS;
  const messages =
    state === "done"
      ? await completedTurn(
          read,
          (more) =>
            reads-- > 0
              ? client.look(
                  "t3_thread_read",
                  { ...input, ...more },
                  threadSchema,
                )
              : Promise.resolve(undefined),
          history,
        )
      : said;
  // Asked only then, because the reason isn't among the messages.
  const usedUp =
    state === "failed" && thread.latestRunId
      ? await readUsedUp(client, { threadId, run: thread.latestRunId })
      : undefined;
  return usedUp
    ? { state: "out-of-usage", ...usedUp, ...said }
    : {
        state,
        ...messages,
        ...(turn && { turn }),
        ...(thread.pullRequests?.some(({ watching }) => watching) && {
          isWatching: true,
        }),
      };
}
