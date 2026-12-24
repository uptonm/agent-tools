import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { type Line, lines, parts } from "../../lines";
import {
  eventLines,
  guestsOf,
  mailText,
} from "../../operations/calendar/describe-event";
import {
  readTimes,
  type Times,
  timesFor,
  timesOf,
  timesText,
} from "../../operations/calendar/event-times";
import { ownTimeZone } from "../../operations/calendar/new-event";
import { clockAt, momentOf } from "../../operations/calendar/time";
import {
  type CalendarEvent,
  notificationLevel,
  readEvent,
  updateEvent,
} from "../../servers/calendar";
import {
  description,
  end,
  eventId,
  guests,
  location,
  notify,
  onCalendar,
  start,
  title,
} from "./write-inputs";

/** When the event would be. Undefined when that doesn't change. A new start alone moves it, and it stays as long. */
function newTimes(
  event: CalendarEvent,
  { start, end }: { start?: string | undefined; end?: string | undefined },
  timeZone: string,
): Times | undefined {
  if (!start && !end) return undefined;
  if (start && end) return readTimes(start, end, timeZone);
  const now = timesOf(event);
  if (!now || now.allDay) {
    throw new ToolError("invalid_input", "Send both start and end.");
  }
  const clock = (moment: number) => clockAt(moment, timeZone);
  if (!start) return readTimes(clock(now.start), end ?? "", timeZone);
  const length = now.end - now.start;
  const moved = clock(momentOf(start, timeZone) + length);
  return readTimes(start, moved, timeZone);
}

/** Only who is on it can be taken off, or a typing mistake would go unnoticed. */
function checkRemoved(event: CalendarEvent, removed: readonly string[]) {
  const invited = guestsOf(event).map((guest) => guest.toLowerCase());
  const unknown = removed.filter(
    (guest) => !invited.includes(guest.toLowerCase()),
  );
  if (unknown.length === 0) return;
  throw new ToolError(
    "invalid_input",
    `Not on this event: ${unknown.join(", ")}.`,
  );
}

export const updateEventTool = defineServerTool("calendarEvents", {
  name: "google_calendar_update_event",
  description:
    "Change a Google Calendar event, or its guests. What you leave out stays. With the ID of a whole series, all of it changes. Needs confirm: true.",
  effect: "destructive",
  careful: "Sends to other people",
  input: z
    .strictObject({
      eventId,
      calendarId: onCalendar,
      title: title.optional(),
      start: start.optional(),
      end: end.optional(),
      description: description.optional(),
      location: location.optional(),
      addGuests: guests.optional(),
      removeGuests: guests.optional(),
      notify,
    })
    .refine(
      ({ eventId: _, calendarId: __, notify: ___, ...change }) =>
        Object.values(change).some((value) => value !== undefined),
      "Nothing to change. Send title, start, end, description, location, addGuests or removeGuests.",
    ),
  privateInputs: ["title", "description"],
  action: ({ eventId }) => `change event ${eventId}`,
  async preview({ eventId, calendarId, ...change }, google) {
    const [event, timeZone] = await Promise.all([
      readEvent(google, calendarId, eventId),
      ownTimeZone(google),
    ]);
    const { addGuests = [], removeGuests = [] } = change;
    checkRemoved(event, removeGuests);
    const times = newTimes(event, change, timeZone);
    const everybody = [...guestsOf(event), ...addGuests];
    const changes: Line[] = [
      ["New title", change.title],
      ["New time", times && timesText(times, timeZone)],
      ["New place", change.location],
      ["New description", change.description],
      ["Invites", addGuests],
      ["Takes off", removeGuests],
      ["Mail", mailText(everybody, change.notify)],
    ];
    return parts(
      "The event as it is now:",
      lines(eventLines(event, timeZone)),
      "What changes:",
      lines(changes),
    );
  },
  async run({ eventId, calendarId, ...change }, google) {
    const [event, timeZone] = await Promise.all([
      readEvent(google, calendarId, eventId),
      ownTimeZone(google),
    ]);
    checkRemoved(event, change.removeGuests ?? []);
    const times = newTimes(event, change, timeZone);
    return updateEvent(google, calendarId, eventId, {
      summary: change.title,
      description: change.description,
      location: change.location,
      ...(times && timesFor(times, timeZone)),
      addedAttendees: change.addGuests?.map((email) => ({ email })),
      removedAttendeeEmails: change.removeGuests,
      notificationLevel: notificationLevel(change.notify),
    });
  },
});
