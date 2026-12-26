import { randomUUID } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { T3CodeClient } from "../client";
import { checkText } from "./start";

// Both are sent once, each with an ID of its own, and never again by
// themselves. When the answer gets lost, the thread's state says more than a
// second message would.

/** Reaches an agent in the middle of its work, and gets one that's done going again. */
export async function sendMessage(
  client: T3CodeClient,
  threadId: string,
  text: string,
  options?: { readonly mode: "steer" | "auto"; readonly requestId: string },
): Promise<string> {
  const { runId } = await client.change(
    "t3_thread_send",
    {
      ...{ threadId, message: checkText(text), mode: options?.mode ?? "auto" },
      clientRequestId: options?.requestId ?? randomUUID(),
    },
    z.object({ runId: z.string() }),
  );
  return runId;
}

/**
 * Stops whatever a thread does, like the Stop button in T3 Code: its run, what
 * waits in it, and the agents that it started there. One that's gone counts as
 * stopped.
 *
 * T3 Code refuses when somebody gave the thread, or an agent that it started,
 * more access than the sign-in has. The thread itself may have been stopped
 * then all the same, so read its state after this, whatever comes of it.
 */
export async function stopThread(
  client: T3CodeClient,
  threadId: string,
): Promise<void> {
  try {
    await client.change(
      "t3_thread_interrupt",
      {
        ...{ threadId, stop: true, reason: "Stopped in Agent Tools." },
        clientRequestId: randomUUID(),
      },
      z.object({ status: z.string() }),
    );
  } catch (error) {
    if (error instanceof ToolError && error.code === "not_found") return;
    throw error;
  }
}
