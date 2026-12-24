import { z } from "zod";
import type { GoogleClient } from "../../client";

const calendarSchema = z.object({
  id: z.string(),
  summary: z.string().optional(),
  /** The user's own name for a shared calendar. */
  summaryOverride: z.string().optional(),
  description: z.string().optional(),
  timeZone: z.string().optional(),
  accessRole: z.string().optional(),
  primary: z.boolean().default(false),
  deleted: z.boolean().default(false),
  /** The user took it off the list in Google Calendar. */
  hidden: z.boolean().default(false),
});

const pageSchema = z.object({
  items: z.array(calendarSchema).default([]),
  nextPageToken: z.string().optional(),
});

/** The most calendars Google lists on one page. */
export const MAX_CALENDARS = 250;

export async function listCalendars(
  client: GoogleClient,
  query: { maxResults: number; pageToken?: string; showHidden?: boolean },
) {
  const { items, nextPageToken } = await client.json(
    { path: ["users", "me", "calendarList"], query },
    pageSchema,
  );
  const calendars = items
    .filter(({ deleted }) => !deleted)
    .map(({ summaryOverride, summary, deleted: _, ...calendar }) => ({
      ...calendar,
      summary: summaryOverride ?? summary,
    }));
  return { calendars, nextPageToken };
}

/** The account's main calendar. Its ID is the account's address. */
export function getPrimaryCalendar(client: GoogleClient) {
  const path = ["users", "me", "calendarList", "primary"];
  return client.json({ path }, calendarSchema);
}

/** A date in the inputs means a day there. */
export const mainTimeZone = async (client: GoogleClient) =>
  (await getPrimaryCalendar(client)).timeZone;
