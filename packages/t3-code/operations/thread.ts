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
    pullRequests: z
      .array(z.object({ watching: z.boolean().optional() }))
      .nullish(),
  }),
  items: z.array(
    z.object({
      type: z.string(),
      text: z.string().nullable(),
      textTruncated: z.boolean(),
      runId: z.string().nullable().optional(),
    }),
  ),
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
  readonly messageTruncated?: boolean;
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
  const last = items.findLast(
    ({ type, text }) => type === "assistant_message" && text,
  );
  const said = last && {
    lastMessage: `${last.text}${last.textTruncated ? " […]" : ""}`,
    ...(last.runId && { messageTurn: last.runId }),
    ...(last.textTruncated && { messageTruncated: true }),
  };
  if (thread.pendingRequestCount > 0) return { state: "asks", ...said };
  const state = Object.hasOwn(STATES, thread.status) && STATES[thread.status];
  if (!state) throw unexpected();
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
        ...(thread.latestRunId && { turn: thread.latestRunId }),
        ...(thread.pullRequests?.some(({ watching }) => watching) && {
          isWatching: true,
        }),
      };
}
