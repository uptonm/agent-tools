import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { getEvent } from "../../operations/calendar/events";
import { readEvent } from "../../servers/calendar";
import { untrusted } from "../../untrusted";
import { text } from "../inputs";
import { calendarId } from "./inputs";

export const getEventTool = defineGoogleTool("calendar", {
  name: "google_calendar_get_event",
  description:
    "Get everything about one Google Calendar event, including its description and guests. An all-day event ends on the day after it.",
  effect: "read",
  input: z.strictObject({
    calendarId,
    eventId: text().describe("The event's ID."),
  }),
  run: async ({ calendarId, eventId }, client) =>
    untrusted(await getEvent(client, calendarId, eventId)),
  throughServers: {
    run: async ({ calendarId, eventId }, servers) =>
      untrusted(await readEvent(servers, calendarId, eventId)),
  },
});
