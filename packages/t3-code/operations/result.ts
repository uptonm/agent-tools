import { z } from "zod";
import type { T3CodeClient } from "../client";

/** What a thread hands back as data, for a program to read. It's still what an agent wrote. */

/** What T3 Code tells the agent to fill in. It checks that itself, too. */
export function formOf(result: z.ZodType) {
  const { $schema, ...form } = z.toJSONSchema(result);
  return form;
}

/**
 * What the agent gets after a text that asks for a result, word for word as
 * T3 Code 0.1.17 adds it. The owner has to see that, too.
 * https://github.com/pingdotgg/t3code/blob/v0.1.17/apps/server/src/orchestration-v2/runOutput.ts
 */
export const addedText = (result: z.ZodType) =>
  [
    "A program reads the result of this turn, not a person.",
    "When the work is done, call the `t3_submit_output` tool once with `json` set to JSON text matching this JSON Schema:",
    JSON.stringify(formOf(result)),
    "If you could not finish, still submit, with the fields that say so. A rejected submission names what did not fit: correct it and submit again.",
  ].join("\n");

const waitSchema = z.object({
  status: z.string(),
  output: z.unknown().optional(),
});

/**
 * What a run handed back. Undefined while there's nothing: the agent is still
 * at it, or it ended without. Then the thread's state says which. Also when it
 * isn't what was asked for, because then nobody should count on it.
 */
export async function readResult<Schema extends z.ZodType>(
  client: T3CodeClient,
  { threadId, run }: { threadId: string; run: string },
  schema: Schema,
): Promise<z.output<Schema> | undefined> {
  const { output } = await client.look(
    "t3_thread_wait",
    // As short as it can be: this only looks.
    { threadId, runId: run, timeoutMs: 1 },
    waitSchema,
  );
  return schema.safeParse(output).data;
}
