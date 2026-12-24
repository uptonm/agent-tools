import { type Line, lines } from "../../lines";
import {
  createEvent,
  notificationLevel,
  readCalendar,
} from "../../servers/calendar";
import type { GoogleServers } from "../../servers/client";
import { mailText } from "./describe-event";
import { readTimes, timesFor, timesText } from "./event-times";

export interface NewEvent {
  readonly calendarId: string;
  readonly title: string;
  readonly start: string;
  readonly end: string;
  readonly description?: string | undefined;
  readonly location?: string | undefined;
  readonly repeat?: string | undefined;
  readonly guests?: readonly string[];
  readonly notify?: boolean;
  readonly meet?: boolean;
}

/** The time zone of the owner's main calendar. Every time in an approval is in it. */
export const ownTimeZone = async (google: GoogleServers): Promise<string> =>
  (await readCalendar(google, "primary")).timeZone;

/** What an event would be, for a preview. Its description and title are the caller's own inputs. */
export async function describeNewEvent(
  google: GoogleServers,
  { guests = [], notify = true, ...event }: NewEvent,
): Promise<string> {
  const [timeZone, calendar] = await Promise.all([
    ownTimeZone(google),
    readCalendar(google, event.calendarId),
  ]);
  const times = readTimes(event.start, event.end, timeZone);
  const all: Line[] = [
    ["Event", event.title],
    ["When", timesText(times, timeZone)],
    ["Repeats", event.repeat],
    ["Where", event.location],
    [
      "Calendar",
      `${calendar.summary ?? event.calendarId}${calendar.isOwn ? "" : ", which is somebody else's"}`,
    ],
    ["Guests", guests],
    ["Mail", mailText(guests, notify)],
    ["Google Meet", event.meet ? "a new link" : undefined],
  ];
  return lines(all);
}

export async function addEvent(
  google: GoogleServers,
  { guests = [], notify = true, meet = false, ...event }: NewEvent,
) {
  const timeZone = await ownTimeZone(google);
  const times = readTimes(event.start, event.end, timeZone);
  return createEvent(google, event.calendarId, {
    summary: event.title,
    description: event.description,
    location: event.location,
    ...timesFor(times, timeZone),
    recurrenceData: event.repeat && [event.repeat],
    ...(guests.length > 0 && {
      attendees: guests.map((email) => ({ email })),
      notificationLevel: notificationLevel(notify),
    }),
    ...(meet && { addGoogleMeetUrl: true }),
  });
}
