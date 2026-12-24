import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import {
  addEvent,
  describeNewEvent,
} from "../../operations/calendar/new-event";
import { readCalendar } from "../../servers/calendar";
import type { GoogleServers } from "../../servers/client";
import {
  description,
  end,
  location,
  onCalendar,
  repeat,
  start,
  title,
} from "./write-inputs";

/** On somebody else's calendar, an event is a message to them. This tool doesn't always ask, so it can't do that. */
async function checkIsOwn(google: GoogleServers, calendarId: string) {
  const { isOwn } = await readCalendar(google, calendarId);
  if (isOwn) return;
  throw new ToolError(
    "invalid_input",
    "That calendar isn't the owner's own, and this only adds to those. To tell somebody about an event, use google_calendar_create_meeting.",
  );
}

export const createEventTool = defineServerTool("calendarEvents", {
  name: "google_calendar_create_event",
  description:
    "Add an event without guests to one of my own Google calendars. For one with guests, use google_calendar_create_meeting. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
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
  async preview(event, google) {
    await checkIsOwn(google, event.calendarId);
    return describeNewEvent(google, event);
  },
  async run(event, google) {
    await checkIsOwn(google, event.calendarId);
    return addEvent(google, event);
  },
});
