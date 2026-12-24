import { z } from "zod";
import type { GoogleServers } from "./client";

const labelSchema = z
  .object({
    labelId: z.string(),
    name: z.string().default(""),
    labelType: z.string().optional(),
    messageListVisibility: z.string().optional(),
    labelListVisibility: z.string().optional(),
    messagesTotal: z.number().optional(),
    messagesUnread: z.number().optional(),
    threadsTotal: z.number().optional(),
    threadsUnread: z.number().optional(),
  })
  // As Gmail's API names these two.
  .transform(({ labelId, labelType, ...label }) => ({
    id: labelId,
    type: labelType?.toLowerCase(),
    ...label,
  }));
export type Label = z.output<typeof labelSchema>;

export async function listLabels(google: GoogleServers): Promise<Label[]> {
  const schema = z.object({ labels: z.array(labelSchema).default([]) });
  return (await google.read("gmail", "list_labels", {}, schema)).labels;
}

export const createLabel = (google: GoogleServers, displayName: string) =>
  google.change("gmail", "create_label", { displayName }, labelSchema);

const filterSchema = z.object({
  id: z.string(),
  criteria: z.looseObject({}).default({}),
  action: z.looseObject({}).default({}),
});

/** The most filters Google lists on one page. */
const PAGE = 50;
/** Gmail allows 1,000 filters, so this is only for an answer that never ends. */
const MOST_PAGES = 20;

export async function listFilters(google: GoogleServers) {
  const schema = z.object({
    filters: z.array(filterSchema).default([]),
    nextPageToken: z.string().optional(),
  });
  const filters: z.output<typeof filterSchema>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MOST_PAGES; page++) {
    const input = { pageSize: PAGE, pageToken };
    const found = await google.read("gmail", "list_filters", input, schema);
    filters.push(...found.filters);
    pageToken = found.nextPageToken;
    if (!pageToken) break;
  }
  return { filters, ...(pageToken && { hasMore: true }) };
}

export const createFilter = (google: GoogleServers, filter: object) =>
  google.change("gmail", "create_filter", { ...filter }, filterSchema);
