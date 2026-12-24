import { z } from "zod";
import type { GoogleClient } from "../../client";
import { messageSchema, readable } from "./message";
import { type MessageFormat, type Search, summariesOf } from "./read-messages";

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

/** One page of drafts, each with who it's for, its subject and how it starts. */
export async function listDraftSummaries(client: GoogleClient, search: Search) {
  const { drafts, ...page } = await listDrafts(client, search);
  const messages = drafts.flatMap(({ message }) => message ?? []);
  const summaries = new Map(
    (await summariesOf(client, messages)).map((each) => [each.id, each]),
  );
  return {
    ...page,
    drafts: drafts.map(({ id, message }) => ({
      id,
      message: message && (summaries.get(message.id) ?? message),
    })),
  };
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
