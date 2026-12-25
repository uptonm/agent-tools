import { z } from "zod";
import type { T3CodeClient } from "../client";
import type { Level } from "../levels";
import { formOf } from "./result";
import { checkText } from "./start";

/**
 * Writing to a thread, and stopping it. Both are sent once, and never again by
 * themselves.
 *
 * T3 Code knows a message again like a start: with the same request ID and the
 * same sign-in it's written once, and another text under that ID is dropped
 * without a word. Stopping twice is harmless, but a stop with an ID that was
 * used before doesn't stop what has started since. So each press gets its own.
 */

export interface Message {
  /** Made and saved before this is sent. */
  readonly requestId: string;
  readonly threadId: string;
  readonly text: string;
  /** The one the thread was started with. T3 Code refuses when somebody has given it more since. */
  readonly level: Level;
  /** `now` reaches an agent in the middle of its work. `next` waits until it's done, and a result always does. */
  readonly when: "now" | "next";
  readonly result?: z.ZodType;
}

const sentSchema = z.object({
  runId: z.string(),
  delivery: z.enum(["started", "queued", "steered", "restarted"]),
});

export interface Sent {
  /** The run that it's in. */
  readonly run: string;
  /** Whether it waits for the agent to be done with something else. */
  readonly waits: boolean;
}

export async function sendMessage(
  client: T3CodeClient,
  { requestId, threadId, text, level, when, result }: Message,
): Promise<Sent> {
  const { runId, delivery } = await client.change(
    "t3_thread_send",
    {
      threadId,
      message: checkText(text),
      mode: when === "now" ? "auto" : "queue",
      clientRequestId: requestId,
      ...(result && { outputSchema: formOf(result) }),
    },
    sentSchema,
    level,
  );
  return { run: runId, waits: delivery === "queued" };
}

const stoppedSchema = z.object({ status: z.string() });

/**
 * Stops whatever a thread does, like the Stop button in T3 Code: its run, what
 * waits in it, and the agents that it started there. `wasWorking` says whether
 * there was a run to stop.
 *
 * T3 Code refuses when somebody gave the thread, or an agent that it started,
 * more access than the sign-in has. The thread itself may have been stopped
 * then all the same, so read its state after this, whatever comes of it.
 */
export async function stopThread(
  client: T3CodeClient,
  { requestId, threadId }: Pick<Message, "requestId" | "threadId">,
): Promise<{ wasWorking: boolean }> {
  const { status } = await client.change(
    "t3_thread_interrupt",
    {
      threadId,
      stop: true,
      reason: "Stopped in Agent Tools.",
      clientRequestId: requestId,
    },
    stoppedSchema,
  );
  return { wasWorking: status === "interrupt_requested" };
}
