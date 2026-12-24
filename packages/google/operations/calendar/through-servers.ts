import { ToolError } from "@agent-tools/internal";
import { concurrently } from "../../concurrently";
import {
  type CalendarEvent,
  listCalendars,
  listEvents,
  MAX_EVENTS,
  readCalendar,
} from "../../servers/calendar";
import type { GoogleServers } from "../../servers/client";
import type { AgendaSource } from "./agenda";
import { summarize } from "./events";
import { checkLength } from "./free-busy";
import { clockAt, daysAfter, momentOf, startOfDay } from "./time";

/** What the earlier Calendar tools do once they go through Google's servers. */

const MAX_CALENDARS = 250;
/** How far a list looks ahead when nobody says. Google would only look a week ahead. */
const DAYS_AHEAD = 365;

/** The time zone of the account's main calendar. */
export const mainTimeZone = async (google: GoogleServers) =>
  (await readCalendar(google, "primary")).timeZone;

/** One page of events between two moments. */
export async function findEvents(
  google: GoogleServers,
  calendarId: string,
  search: {
    from?: string | undefined;
    to?: string | undefined;
    q?: string | undefined;
    maxResults: number;
    pageToken?: string | undefined;
  },
  timeZone: string,
) {
  const from = search.from ?? new Date().toISOString();
  const to = search.to ?? daysAfter(new Date(from), DAYS_AHEAD);
  const page = await listEvents(google, calendarId, {
    startTime: clockAt(Date.parse(from), timeZone),
    endTime: clockAt(Date.parse(to), timeZone),
    timeZone,
    fullText: search.q,
    pageSize: Math.min(search.maxResults, MAX_EVENTS),
    pageToken: search.pageToken,
  });
  return {
    calendarId,
    calendarSummary: page.summary,
    timeZone: page.timeZone,
    events: page.events.map(summarize),
    nextPageToken: page.nextPageToken,
  };
}

/** Google's servers name the main calendar by its address, so an invitation there isn't told apart from `primary`. */
export const calendarServers = (
  google: GoogleServers,
  timeZone: string,
): AgendaSource => ({
  calendars: async () =>
    (await listCalendars(google, { pageSize: MAX_CALENDARS })).calendars,
  events: (id, range, maxResults) =>
    findEvents(google, id, { ...range, maxResults }, timeZone),
});

/** Kinds of events that don't take up any time. */
const NEVER_BUSY = ["WORKING_LOCATION", "BIRTHDAY"];

const isBusy = ({ availability, status, attendees, ...event }: CalendarEvent) =>
  availability !== "AVAILABILITY_FREE" &&
  status !== "cancelled" &&
  !NEVER_BUSY.includes(String(event.eventType)) &&
  !attendees.some(
    ({ self, responseStatus }) => self && responseStatus === "declined",
  );

interface Span {
  start: number;
  end: number;
}

function spanOf({ start, end }: CalendarEvent, timeZone: string): Span[] {
  const at = (time: CalendarEvent["start"]) => {
    if (time?.dateTime) {
      return momentOf(time.dateTime, time.timeZone ?? timeZone);
    }
    return time?.date ? Date.parse(startOfDay(time.date, timeZone)) : undefined;
  };
  const [from, to] = [at(start), at(end)];
  return from !== undefined && to !== undefined && to > from
    ? [{ start: from, end: to }]
    : [];
}

/** Joins those that touch, and cuts them to the range. */
function join(spans: readonly Span[], range: Span): Span[] {
  const joined: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const start = Math.max(span.start, range.start);
    const end = Math.min(span.end, range.end);
    if (end <= start) continue;
    const last = joined.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else joined.push({ start, end });
  }
  return joined;
}

/** More than anybody has in 90 days. It ends a list that never does. */
const MOST_PAGES = 20;

/** Google's servers don't say when a calendar is busy, but its events do. */
export async function busyTimes(
  google: GoogleServers,
  { from, to }: { from: string; to: string },
  calendarIds: readonly string[],
  timeZone: string,
) {
  checkLength(from, to);
  const range = { start: Date.parse(from), end: Date.parse(to) };

  async function busyOn(calendarId: string) {
    const spans: Span[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MOST_PAGES; page++) {
      const { events, nextPageToken } = await listEvents(google, calendarId, {
        startTime: clockAt(range.start, timeZone),
        endTime: clockAt(range.end, timeZone),
        timeZone,
        pageSize: MAX_EVENTS,
        pageToken,
      });
      spans.push(
        ...events.filter(isBusy).flatMap((event) => spanOf(event, timeZone)),
      );
      pageToken = nextPageToken;
      if (!pageToken) return join(spans, range);
    }
    throw new ToolError("upstream", "Google's list of events doesn't end.");
  }

  const calendars = await concurrently(calendarIds, async (calendarId) => {
    try {
      const busy = (await busyOn(calendarId)).map(({ start, end }) => ({
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
      }));
      return { calendarId, busy, errors: [] };
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      return { calendarId, busy: [], errors: [{ reason: error.message }] };
    }
  });
  return { from, to, calendars };
}
