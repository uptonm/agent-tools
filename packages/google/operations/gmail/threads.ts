import { z } from "zod";
import type { GoogleClient } from "../../client";
import { messageSchema, readable } from "./message";
import type { Search } from "./read-messages";

const pageSchema = z.object({
  threads: z
    .array(z.object({ id: z.string(), snippet: z.string().optional() }))
    .default([]),
  nextPageToken: z.string().optional(),
  resultSizeEstimate: z.number().optional(),
});

export function listThreads(client: GoogleClient, search: Search) {
  return client.json({ path: ["threads"], query: { ...search } }, pageSchema);
}

export const THREAD_FORMATS = ["full", "metadata", "minimal"] as const;
export type ThreadFormat = (typeof THREAD_FORMATS)[number];

const threadSchema = z.looseObject({
  id: z.string(),
  messages: z.array(messageSchema).default([]),
});

export async function getThread(
  client: GoogleClient,
  id: string,
  format: ThreadFormat,
) {
  const request = { path: ["threads", id], query: { format } };
  const thread = await client.json(request, threadSchema);
  return { ...thread, messages: thread.messages.map(readable) };
}
