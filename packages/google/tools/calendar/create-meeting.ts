import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import {
  addEvent,
  describeNewEvent,
} from "../../operations/calendar/new-event";
import {
  description,
  end,
  guests,
  location,
  notify,
  onCalendar,
  repeat,
  start,
  title,
} from "./write-inputs";

export const createMeetingTool = defineServerTool("calendarEvents", {
  name: "google_calendar_create_meeting",
  description:
    "Add a Google Calendar event with guests, and invite them. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    title,
    start,
    end,
    guests,
    description: description.optional(),
    location: location.optional(),
    repeat,
    meet: z.boolean().default(false).describe("Add a Google Meet link."),
    notify,
    calendarId: onCalendar,
  }),
  privateInputs: ["title", "description"],
  action: ({ start, guests }) =>
    `invite ${guests.join(", ")} to an event on ${start.slice(0, 10)}`,
  preview: (event, google) => describeNewEvent(google, event),
  run: (event, google) => addEvent(google, event),
});
