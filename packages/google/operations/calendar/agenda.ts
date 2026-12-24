import type { GoogleClient } from "../../client";
import { concurrently } from "../../concurrently";
import { listCalendars, MAX_CALENDARS } from "./calendars";
import { type EventSummary, listEvents } from "./events";
import { daysAfter } from "./time";

interface AgendaEvent
  extends Pick<
    EventSummary,
    "id" | "summary" | "start" | "end" | "allDay" | "location"
  > {
  calendarId: string;
  calendarSummary?: string;
}

/** By day where the event is, then all-day events, then the actual moment. */
function compare(a: AgendaEvent, b: AgendaEvent): number {
  const day = ({ start }: AgendaEvent) => start?.slice(0, 10) ?? "9999";
  const moment = ({ start }: AgendaEvent) => Date.parse(start ?? "9999-12-31");
  return (
    day(a).localeCompare(day(b)) ||
    Number(b.allDay) - Number(a.allDay) ||
    moment(a) - moment(b)
  );
}

/** Where an agenda's calendars and events come from. */
export interface AgendaSource {
  calendars(): Promise<{ id: string; summary?: string | undefined }[]>;
  events(
    calendarId: string,
    range: { from: string; to: string },
    limit: number,
  ): Promise<{
    calendarId: string;
    calendarSummary?: string | undefined;
    events: EventSummary[];
    nextPageToken?: string | undefined;
  }>;
}

export const calendarApi = (client: GoogleClient): AgendaSource => ({
  calendars: async () =>
    (await listCalendars(client, { maxResults: MAX_CALENDARS })).calendars,
  events: (id, range, maxResults) =>
    listEvents(client, id, { ...range, maxResults }),
});

/** What is on in the next few days, across calendars, in order. */
export async function getAgenda(
  source: AgendaSource,
  options: { days: number; calendarIds?: string[]; limit: number },
) {
  const { days, calendarIds, limit } = options;
  const calendars: { id: string; summary?: string | undefined }[] = calendarIds
    ? calendarIds.map((id) => ({ id }))
    : await source.calendars();

  const now = new Date();
  const range = { from: now.toISOString(), to: daysAfter(now, days) };
  const pages = await concurrently(calendars, async ({ id, summary }) => {
    const page = await source.events(id, range, limit);
    return { ...page, calendarSummary: summary ?? page.calendarSummary };
  });

  // An invitation is on every calendar it was sent to. The first one is kept.
  const events = new Map<string, AgendaEvent>();
  for (const { calendarId, calendarSummary, events: found } of pages) {
    for (const { id, summary, start, end, allDay, location } of found) {
      if (events.has(id)) continue;
      const event = { id, summary, start, end, allDay, location };
      events.set(id, { calendarId, calendarSummary, ...event });
    }
  }
  const sorted = [...events.values()].sort(compare);
  return {
    ...range,
    days,
    calendars: calendars.map(({ id }) => id),
    events: sorted.slice(0, limit),
    truncated:
      sorted.length > limit || pages.some((page) => page.nextPageToken),
  };
}
