import { z } from "zod";
import type { GoogleClient } from "../../client";
import { lastDay } from "./time";

/** All-day events have a `date`, and the rest a `dateTime`. */
const timeSchema = z.looseObject({
  date: z.string().optional(),
  dateTime: z.string().optional(),
  timeZone: z.string().optional(),
});

const eventSchema = z.looseObject({
  id: z.string(),
  status: z.string().optional(),
  summary: z.string().optional(),
  location: z.string().optional(),
  organizer: z
    .looseObject({
      email: z.string().optional(),
      displayName: z.string().optional(),
    })
    .optional(),
  start: timeSchema.optional(),
  end: timeSchema.optional(),
  recurringEventId: z.string().optional(),
  originalStartTime: timeSchema.optional(),
});
type Event = z.output<typeof eventSchema>;

/** One row for an event. An all-day event ends on its last day, not the day after. */
export function summarize(event: Event) {
  const { start, end, originalStartTime, organizer } = event;
  return {
    id: event.id,
    summary: event.summary,
    status: event.status,
    start: start?.dateTime ?? start?.date,
    end: end?.dateTime ?? (end?.date && lastDay(end.date)),
    allDay: start?.date !== undefined,
    timeZone: start?.timeZone,
    location: event.location,
    organizer: organizer?.displayName ?? organizer?.email,
    recurringEventId: event.recurringEventId,
    originalStart: originalStartTime?.dateTime ?? originalStartTime?.date,
  };
}
export type EventSummary = ReturnType<typeof summarize>;

const pageSchema = z.object({
  summary: z.string().optional(),
  timeZone: z.string().optional(),
  items: z.array(eventSchema).default([]),
  nextPageToken: z.string().optional(),
});

/** The most events Google lists on one page. */
export const MAX_EVENTS = 2500;

export async function listEvents(
  client: GoogleClient,
  calendarId: string,
  {
    from,
    to,
    ...query
  }: {
    from?: string;
    to?: string;
    q?: string;
    maxResults: number;
    pageToken?: string;
  },
) {
  const page = await client.json(
    {
      path: ["calendars", calendarId, "events"],
      query: {
        ...query,
        timeMin: from,
        timeMax: to,
        // Lists each repeat of an event, which sorting by start time needs.
        singleEvents: true,
        orderBy: "startTime",
      },
    },
    pageSchema,
  );
  return {
    calendarId,
    calendarSummary: page.summary,
    timeZone: page.timeZone,
    events: page.items.map(summarize),
    nextPageToken: page.nextPageToken,
  };
}

export function getEvent(
  client: GoogleClient,
  calendarId: string,
  eventId: string,
) {
  const path = ["calendars", calendarId, "events", eventId];
  return client.json({ path }, eventSchema);
}
