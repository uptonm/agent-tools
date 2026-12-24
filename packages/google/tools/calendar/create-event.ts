import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import {
  addEvent,
  describeNewEvent,
} from "../../operations/calendar/new-event";
import {
  description,
  end,
  location,
  onCalendar,
  repeat,
  start,
  title,
} from "./write-inputs";

export const createEventTool = defineServerTool("calendarEvents", {
  name: "google_calendar_create_event",
  description:
    "Add an event without guests to a Google calendar. For one with guests, use google_calendar_create_meeting. Needs confirm: true.",
  effect: "write",
  // Whoever the calendar is shared with sees the event, and Google doesn't tell us if there's anybody.
  careful: "Others may see it",
  input: z.strictObject({
    title,
    start,
    end,
    description: description.optional(),
    location: location.optional(),
    repeat,
    calendarId: onCalendar,
  }),
  privateInputs: ["title", "description"],
  action: ({ start }) => `add an event on ${start.slice(0, 10)}`,
  preview: (event, google) => describeNewEvent(google, event),
  run: (event, google) => addEvent(google, event),
});
