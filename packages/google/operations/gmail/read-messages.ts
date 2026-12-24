import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GoogleClient } from "../../client";
import { concurrently } from "../../concurrently";
import { messageSchema, readable, SUMMARY_HEADERS, summarize } from "./message";

export interface Search {
  q?: string;
  labelIds?: string[];
  maxResults: number;
  pageToken?: string;
  includeSpamTrash?: boolean;
}

const pageSchema = z.object({
  messages: z
    .array(z.object({ id: z.string(), threadId: z.string().optional() }))
    .default([]),
  nextPageToken: z.string().optional(),
  resultSizeEstimate: z.number().optional(),
});

export function listMessages(client: GoogleClient, search: Search) {
  return client.json({ path: ["messages"], query: { ...search } }, pageSchema);
}

export const MESSAGE_FORMATS = ["full", "metadata", "minimal", "raw"] as const;
export type MessageFormat = (typeof MESSAGE_FORMATS)[number];

export async function getMessage(
  client: GoogleClient,
  id: string,
  format: MessageFormat,
) {
  const request = { path: ["messages", id], query: { format } };
  return readable(await client.json(request, messageSchema));
}

/** Who sent each message, its subject, date and snippet. */
export const summariesOf = <Found extends { id: string }>(
  client: GoogleClient,
  messages: readonly Found[],
) =>
  concurrently(messages, async (found) => {
    const request = {
      path: ["messages", found.id],
      query: { format: "metadata", metadataHeaders: SUMMARY_HEADERS },
    };
    try {
      return summarize(await client.json(request, messageSchema));
    } catch (error) {
      // It may have been deleted since the search. The rest still counts.
      if (!(error instanceof ToolError)) throw error;
      return { ...found, error: error.message };
    }
  });

/** One page of messages, each with its summary. */
export async function listMessageSummaries(
  client: GoogleClient,
  search: Search,
) {
  const page = await listMessages(client, search);
  return { ...page, messages: await summariesOf(client, page.messages) };
}
