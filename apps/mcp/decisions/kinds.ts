import { setTimeout as sleep } from "node:timers/promises";
import { ToolError } from "@agent-tools/internal";
import type { Decision } from "../db/decisions";
import { decisionKinds } from "../decision-kinds";
import { traceOf } from "../server/trace";
import { type Asked, type DecisionKind, NotAgain } from "./kind";

/** What this version can show and carry out. Others stay as they are, such as after a rollback. */
export const kindNames = (): string[] => Object.keys(decisionKinds);

export const kindOf = ({
  kind,
}: Pick<Decision, "kind">): DecisionKind | undefined =>
  Object.hasOwn(decisionKinds, kind) ? decisionKinds[kind] : undefined;

export const askedOf = ({ userId, id, about, saved }: Decision): Asked => ({
  userId,
  id,
  about,
  ...(saved?.version !== undefined && { version: saved.version }),
});

/** How long a kind may take to do something. Nothing else may wait for a service that hangs. */
const PATIENCE_MS = 30_000;
/** And to show something. The whole page waits for that, with what agents wait for. */
export const PATIENCE_TO_SHOW_MS = 5_000;

export async function inTime<T>(
  work: Promise<T>,
  patienceMs = PATIENCE_MS,
): Promise<T> {
  const isDone = new AbortController();
  const tooLong = sleep(patienceMs, undefined, {
    ref: false,
    signal: isDone.signal,
  }).then(() => {
    throw new ToolError("upstream", "It took too long.");
  });
  try {
    return await Promise.race([work, tooLong]);
  } finally {
    isDone.abort();
    // It ends with an error then, and nobody waits for that any more.
    tooLong.catch(() => {});
  }
}

/** What the owner may read about an error. The rest is only for the server's log. */
export function problemOf(error: unknown, what: string): string {
  if (error instanceof ToolError || error instanceof NotAgain) {
    return error.message;
  }
  console.error(`${what} failed: ${traceOf(error)}`);
  return "Something went wrong in Agent Tools.";
}
