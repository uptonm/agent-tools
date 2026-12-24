import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GoogleClient } from "../../client";
import { concurrently } from "../../concurrently";

/** The most messages Gmail relabels in one request. */
const BATCH = 1000;

export interface LabelChange {
  addLabelIds: string[];
  removeLabelIds: string[];
}

export async function relabel(
  client: GoogleClient,
  ids: string[],
  change: LabelChange,
): Promise<void> {
  for (let start = 0; start < ids.length; start += BATCH) {
    const request = {
      method: "POST",
      path: ["messages", "batchModify"],
      body: { ids: ids.slice(start, start + BATCH), ...change },
    } as const;
    try {
      await client.done(request);
    } catch (error) {
      if (!(error instanceof ToolError) || start === 0) throw error;
      const done = `The first ${start} messages were already changed.`;
      throw new ToolError(error.code, `${error.message} ${done}`);
    }
  }
}

/**
 * Moves messages to or from Trash. Gmail only does this one at a time, so some
 * can fail while the rest go through. Says which.
 */
export async function moveAll(
  client: GoogleClient,
  ids: string[],
  action: "trash" | "untrash",
) {
  const failed: { id: string; error: string }[] = [];
  await concurrently(ids, async (id) => {
    const path = ["messages", id, action];
    try {
      await client.json({ method: "POST", path }, z.object({ id: z.string() }));
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      failed.push({ id, error: error.message });
    }
  });
  return { affected: ids.length - failed.length, failed };
}
