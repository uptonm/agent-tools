import { z } from "zod";
import type { T3CodeClient } from "../client";
import { type Level, levelSchema } from "../levels";
import { nameSchema } from "../shown";
import { type NoCredits, readFailure } from "./failure";

/** Enough to find the agent's last message behind a few of the user's. */
const MESSAGES = 20;
/** The most that T3 Code gives of one message. */
const MAX_LETTERS = 20_000;

const threadSchema = z.object({
  thread: z.object({
    threadId: z.string(),
    title: nameSchema,
    // A newer T3 Code may have one more.
    status: z.string(),
    latestRunId: z.string().nullable(),
    providerInstanceId: z.string(),
    model: z.string(),
    runtimeMode: levelSchema,
    pendingRequestCount: z.number(),
    updatedAt: z.string(),
  }),
  items: z.array(
    z.object({
      type: z.string(),
      text: z.string().nullable(),
      textTruncated: z.boolean(),
      updatedAt: z.string(),
    }),
  ),
});

/**
 * How a thread is doing.
 * - `asks`: it waits for the user, who answers in T3 Code. Nobody here does.
 * - `no-credits`: its last run failed because the provider's credits are used
 *   up. It only goes on when somebody writes to it, or when T3 Code is set to
 *   do that by itself.
 * - `new`: nothing ran in it yet.
 * - `unknown`: T3 Code says something that this doesn't know.
 */
export type ThreadState =
  | "works"
  | "asks"
  | "done"
  | "stopped"
  | "failed"
  | "no-credits"
  | "new"
  | "unknown";

const STATES: Readonly<Record<string, ThreadState>> = {
  idle: "new",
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
  readonly id: string;
  readonly state: ThreadState;
  readonly provider: string;
  readonly model: string;
  readonly level: Level;
  readonly changedAt: string;
  /** Only with `no-credits`. */
  readonly noCredits: NoCredits | undefined;
  /** What an agent wrote, or somebody else. It's never the owner's word, whatever it says. */
  readonly content: {
    readonly title: string;
    /** The agent's last message, as Markdown. It may be from before the last thing that was sent. */
    readonly lastWords:
      | { readonly text: string; readonly isCut: boolean; readonly at: string }
      | undefined;
    /** Why its last run failed, in the words of T3 Code or the provider. */
    readonly failure: string | undefined;
  };
}

export async function readThread(
  client: T3CodeClient,
  threadId: string,
): Promise<Thread> {
  const { thread, items } = await client.look(
    "t3_thread_read",
    {
      threadId,
      view: "messages",
      limit: MESSAGES,
      maxCharsPerItem: MAX_LETTERS,
    },
    threadSchema,
  );
  const last = items.findLast(
    ({ type, text }) => type === "assistant_message" && text,
  );
  const known =
    (Object.hasOwn(STATES, thread.status) && STATES[thread.status]) ||
    "unknown";
  const state = thread.pendingRequestCount > 0 ? "asks" : known;
  // Asked only then, because the reason isn't among the messages.
  const failure =
    state === "failed" && thread.latestRunId
      ? await readFailure(client, { threadId, run: thread.latestRunId })
      : undefined;
  return {
    id: thread.threadId,
    state: failure?.noCredits ? "no-credits" : state,
    provider: thread.providerInstanceId,
    model: thread.model,
    level: thread.runtimeMode,
    changedAt: thread.updatedAt,
    noCredits: failure?.noCredits,
    content: {
      title: thread.title,
      lastWords: last && {
        text: last.text ?? "",
        isCut: last.textTruncated,
        at: last.updatedAt,
      },
      failure: failure?.text,
    },
  };
}
