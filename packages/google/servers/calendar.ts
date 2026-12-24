import { z } from "zod";
import type { GoogleServers } from "./client";

/** All-day events have a `date`, and the rest a `dateTime`. */
const timeSchema = z.looseObject({
  date: z.string().optional(),
  dateTime: z.string().optional(),
  timeZone: z.string().optional(),
});

const personSchema = z.looseObject({
  email: z.string().optional(),
  displayName: z.string().optional(),
  self: z.boolean().default(false),
  resource: z.boolean().default(false),
  responseStatus: z.string().optional(),
});

const eventSchema = z.looseObject({
  id: z.string(),
  status: z.string().optional(),
  summary: z.string().optional(),
  description: z.string().optional(),
  location: z.string().optional(),
  organizer: personSchema.optional(),
  attendees: z.array(personSchema).default([]),
  start: timeSchema.optional(),
  end: timeSchema.optional(),
  recurringEventId: z.string().optional(),
  recurrence: z.array(z.string()).default([]),
  originalStartTime: timeSchema.optional(),
  availability: z.string().optional(),
  htmlLink: z.string().optional(),
});
export type CalendarEvent = z.output<typeof eventSchema>;

/** Google's servers take the main calendar's name only by leaving it out. */
const idOf = (calendarId: string) =>
  calendarId === "primary" ? undefined : calendarId;

const calendarsSchema = z.object({
  calendars: z
    .array(
      z.object({
        id: z.string(),
        summary: z.string().optional(),
        description: z.string().optional(),
        timeZone: z.string().optional(),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
});

export const listCalendars = (
  google: GoogleServers,
  page: { pageSize: number; pageToken?: string | undefined },
) => google.read("calendar", "list_calendars", page, calendarsSchema);

const eventsSchema = z.object({
  events: z.array(eventSchema).default([]),
  summary: z.string().optional(),
  timeZone: z.string().default("UTC"),
  accessRole: z.string().optional(),
  nextPageToken: z.string().optional(),
});

/** Google leaves some of these out unless it's asked for them. */
const ALL_KINDS = [
  "DEFAULT",
  "OUT_OF_OFFICE",
  "FOCUS_TIME",
  "WORKING_LOCATION",
  "BIRTHDAY",
  "FROM_GMAIL",
];

/** The most events Google's servers list on one page. */
export const MAX_EVENTS = 250;

/** Times are those on a clock in `timeZone`, without an offset. */
export const listEvents = (
  google: GoogleServers,
  calendarId: string,
  search: {
    startTime: string;
    endTime: string;
    timeZone: string;
    fullText?: string | undefined;
    pageSize: number;
    pageToken?: string | undefined;
  },
) =>
  google.read(
    "calendar",
    "list_events",
    {
      calendarId: idOf(calendarId),
      ...search,
      orderBy: "startTime",
      eventType: ALL_KINDS,
    },
    eventsSchema,
  );

/** What Google says about a calendar next to its events: its time zone, and what the owner may do with it. */
export async function readCalendar(google: GoogleServers, calendarId: string) {
  const { summary, timeZone, accessRole } = await google.read(
    "calendar",
    "list_events",
    { calendarId: idOf(calendarId), pageSize: 1 },
    eventsSchema,
  );
  return { summary, timeZone, isOwn: accessRole === "owner" };
}

export const readEvent = (
  google: GoogleServers,
  calendarId: string,
  eventId: string,
): Promise<CalendarEvent> =>
  google.read(
    "calendar",
    "get_event",
    { calendarId: idOf(calendarId), eventId },
    eventSchema,
  );

/** Who gets mail about a change. Without it, Google still tells the guests that have no Google Calendar, or theirs would be wrong. */
export const notificationLevel = (notify: boolean) =>
  notify ? "ALL" : "EXTERNAL_ONLY";

/** Where to find an event. */
const place = ({ id, htmlLink }: CalendarEvent) => ({ id, url: htmlLink });

export const createEvent = async (
  google: GoogleServers,
  calendarId: string,
  event: object,
) =>
  place(
    await google.change(
      "calendar",
      "create_event",
      { calendarId: idOf(calendarId), ...event },
      eventSchema,
    ),
  );

export const updateEvent = async (
  google: GoogleServers,
  calendarId: string,
  eventId: string,
  change: object,
) =>
  place(
    await google.change(
      "calendar",
      "update_event",
      { calendarId: idOf(calendarId), eventId, ...change },
      eventSchema,
    ),
  );

export const deleteEvent = (
  google: GoogleServers,
  calendarId: string,
  eventId: string,
  level: string,
) =>
  google.change(
    "calendar",
    "delete_event",
    { calendarId: idOf(calendarId), eventId, notificationLevel: level },
    z.unknown(),
  );

export const respondToEvent = async (
  google: GoogleServers,
  calendarId: string,
  eventId: string,
  answer: { responseStatus: string; responseComment?: string | undefined },
) =>
  place(
    await google.change(
      "calendar",
      "respond_to_event",
      { calendarId: idOf(calendarId), eventId, ...answer },
      eventSchema,
    ),
  );
