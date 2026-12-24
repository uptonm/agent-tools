import type { Line } from "../../lines";
import type { CalendarEvent } from "../../servers/calendar";
import { timesOf, timesText } from "./event-times";

/** Everybody on an event but the owner. Rooms count, because they have to be told too. */
export const guestsOf = ({ attendees }: CalendarEvent): string[] =>
  attendees.flatMap(({ self, email, displayName }) =>
    self ? [] : (email ?? displayName ?? []),
  );

/** Whether an event is on its own, one of a series, or all of the series. */
export function seriesText({ recurrence, recurringEventId }: CalendarEvent) {
  if (recurrence.length > 0) return `all of them (${recurrence.join("; ")})`;
  return recurringEventId && "only this one of the series";
}

/** What an event is now, for a preview. `timeZone` is the owner's. */
export const eventLines = (event: CalendarEvent, timeZone: string): Line[] => {
  const times = timesOf(event);
  return [
    ["Event", event.summary ?? "(no title)"],
    ["When", times && timesText(times, timeZone)],
    ["Repeats", seriesText(event)],
    ["Where", event.location],
    ["Guests", guestsOf(event)],
    ["Organizer", event.organizer?.displayName ?? event.organizer?.email],
    ["Link", event.htmlLink],
  ];
};

/** Who gets mail about a change to an event with guests. */
export function mailText(guests: readonly string[], notify: boolean) {
  if (guests.length === 0) return undefined;
  return notify
    ? "Google tells every guest"
    : "Google only tells guests who don't use Google Calendar";
}
