import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { unexpected } from "../ask";
import type { T3CodeClient } from "../client";
import { readUsedUp } from "./usage";

/** Enough to find the agent's last message behind a few of the user's. */
const MESSAGES = 20;
/** The most that T3 Code gives of one message. */
const MAX_LETTERS = 20_000;

const threadSchema = z.object({
  thread: z.object({
    // A newer T3 Code may have one more.
    status: z.string(),
    latestRunId: z.string().nullable(),
    pendingRequestCount: z.number(),
    waitingForInput: z.boolean().nullish(),
    blockedOnThreadWait: z.boolean().nullish(),
    pendingBackgroundTasks: z
      .array(z.object({ awaited: z.boolean().nullish() }))
      .nullish(),
    pullRequests: z
      .array(z.object({ watching: z.boolean().optional() }))
      .nullish(),
  }),
  items: z.array(
    z.object({
      type: z.string(),
      text: z.string().nullable(),
      textTruncated: z.boolean(),
      runId: z.string().nullish(),
    }),
  ),
  hasMore: z.boolean().optional(),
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
  readonly waitsInBackground?: boolean;
  readonly turn?: string;
  readonly messages?: readonly string[];
  readonly incomplete?: boolean;
  readonly isWatching?: boolean;
}

const isGone = (error: unknown) =>
  error instanceof ToolError && error.code === "not_found";

export async function readThread(
  client: T3CodeClient,
  threadId: string,
): Promise<Thread> {
  const input = {
    ...{ threadId, view: "messages" },
    ...{ limit: MESSAGES, maxCharsPerItem: MAX_LETTERS },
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
  const last = items.findLast(
    ({ type, text }) => type === "assistant_message" && text,
  );
  const said = last && {
    lastMessage: `${last.text}${last.textTruncated ? " […]" : ""}`,
  };
  if (thread.pendingRequestCount > 0 || thread.waitingForInput)
    return { state: "asks", ...said };
  const state = Object.hasOwn(STATES, thread.status) && STATES[thread.status];
  if (!state) throw unexpected();
  const current =
    state === "done"
      ? items.filter(
          (item) =>
            item.type === "assistant_message" &&
            (!turn || !item.runId || item.runId === turn),
        )
      : [];
  const firstInTurn = items.findIndex(({ runId }) => runId === turn);
  const foundStart =
    firstInTurn > 0 &&
    items.slice(0, firstInTurn).some(({ runId }) => runId && runId !== turn);
  const incomplete =
    state === "done" &&
    (current.some(
      ({ runId, text, textTruncated }) =>
        !runId || text === null || textTruncated,
    ) ||
      ((read.hasMore ?? items.length >= MESSAGES) && !foundStart));
  // Asked only then, because the reason isn't among the messages.
  const usedUp =
    state === "failed" && thread.latestRunId
      ? await readUsedUp(client, { threadId, run: thread.latestRunId })
      : undefined;
  return usedUp
    ? { state: "out-of-usage", ...usedUp, ...said }
    : {
        state,
        ...said,
        ...((thread.status === "waiting" ||
          thread.blockedOnThreadWait ||
          thread.pendingBackgroundTasks?.some((task) => task.awaited)) && {
          waitsInBackground: true,
        }),
        ...(turn && { turn }),
        ...(state === "done" && {
          messages: current.flatMap(({ text, textTruncated }) =>
            text ? [`${text}${textTruncated ? " […]" : ""}`] : [],
          ),
        }),
        ...(incomplete && { incomplete: true }),
        ...(thread.pullRequests?.some(({ watching }) => watching) && {
          isWatching: true,
        }),
      };
}
