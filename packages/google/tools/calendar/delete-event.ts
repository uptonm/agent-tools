import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts } from "../../lines";
import {
  eventLines,
  guestsOf,
  mailText,
} from "../../operations/calendar/describe-event";
import { ownTimeZone } from "../../operations/calendar/new-event";
import {
  deleteEvent,
  notificationLevel,
  readEvent,
} from "../../servers/calendar";
import { eventId, notify, onCalendar } from "./write-inputs";

export const deleteEventTool = defineServerTool("calendarEvents", {
  name: "google_calendar_delete_event",
  description:
    "Delete a Google Calendar event, and call it off for its guests. With the ID of a whole series, all of it goes. Needs confirm: true.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({ eventId, calendarId: onCalendar, notify }),
  action: ({ eventId }) => `delete event ${eventId}`,
  async preview({ eventId, calendarId, notify }, google) {
    const [event, timeZone] = await Promise.all([
      readEvent(google, calendarId, eventId),
      ownTimeZone(google),
    ]);
    return parts(
      "This event is deleted:",
      lines([
        ...eventLines(event, timeZone),
        ["Mail", mailText(guestsOf(event), notify)],
      ]),
    );
  },
  async run({ eventId, calendarId, notify }, google) {
    const level = notificationLevel(notify);
    await deleteEvent(google, calendarId, eventId, level);
    return { deleted: true, id: eventId };
  },
});
