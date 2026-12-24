import { z } from "zod";
import type { GoogleClient } from "../../client";
import { messageSchema, readable } from "./message";
import type { MessageFormat, Search } from "./read-messages";

const pageSchema = z.object({
  drafts: z
    .array(
      z.object({
        id: z.string(),
        message: z
          .object({ id: z.string(), threadId: z.string().optional() })
          .optional(),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
  resultSizeEstimate: z.number().optional(),
});

export function listDrafts(client: GoogleClient, search: Search) {
  return client.json({ path: ["drafts"], query: { ...search } }, pageSchema);
}

const draftSchema = z.object({ id: z.string(), message: messageSchema });

export async function getDraft(
  client: GoogleClient,
  id: string,
  format: MessageFormat,
) {
  const request = { path: ["drafts", id], query: { format } };
  const draft = await client.json(request, draftSchema);
  return { ...draft, message: readable(draft.message) };
}
