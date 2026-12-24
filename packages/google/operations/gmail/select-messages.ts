import { ToolError } from "@agent-tools/internal";
import type { GoogleClient } from "../../client";
import { listMessageSummaries, listMessages } from "./read-messages";

/** Gmail's largest page. */
const PAGE = 500;
const SAMPLE = 10;

/** Messages picked by a search, or by ID. */
export type Selection =
  { q: string; includeSpamTrash?: boolean } | { ids: string[] };

export function selectionFrom(
  q: string | undefined,
  ids: string[],
  { inTrash = false } = {},
): Selection {
  // A search skips Trash unless it asks for it in both ways.
  if (q && ids.length === 0) {
    return inTrash ? { q: `in:trash (${q})`, includeSpamTrash: true } : { q };
  }
  if (!q && ids.length > 0) return { ids };
  throw new ToolError(
    "invalid_input",
    "Pick messages with either q or ids, and not both.",
  );
}

/** The IDs of up to `limit` selected messages, and whether there are more. */
export async function findIds(
  client: GoogleClient,
  selection: Selection,
  limit: number,
): Promise<{ ids: string[]; hasMore: boolean }> {
  if ("ids" in selection) {
    const { ids } = selection;
    return { ids: ids.slice(0, limit), hasMore: ids.length > limit };
  }
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const maxResults = Math.min(PAGE, limit - ids.length);
    const page = await listMessages(client, {
      ...selection,
      maxResults,
      pageToken,
    });
    ids.push(...page.messages.map(({ id }) => id));
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < limit);
  return { ids, hasMore: pageToken !== undefined };
}

/** The first few selected messages, to check before changing them all. */
export async function sampleOf(client: GoogleClient, selection: Selection) {
  if ("ids" in selection) {
    return selection.ids.slice(0, SAMPLE).map((id) => ({ id }));
  }
  const search = { ...selection, maxResults: SAMPLE };
  const { messages } = await listMessageSummaries(client, search);
  return messages.map((message) => ({
    id: message.id,
    ...("from" in message && { from: message.from, subject: message.subject }),
  }));
}
