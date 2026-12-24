import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { listEvents, MAX_EVENTS } from "../../operations/calendar/events";
import { resolveRange } from "../../operations/calendar/time-range";
import { untrusted } from "../../untrusted";
import { limit, pageToken, text } from "../inputs";
import { calendarId, moment } from "./inputs";

export const listEventsTool = defineGoogleTool("calendar", {
  name: "google_calendar_list_events",
  description:
    "List the events on one Google calendar by start time, with each repeat of an event on its own. For everything at once, use google_calendar_get_agenda.",
  effect: "read",
  input: z.strictObject({
    calendarId: calendarId.default("primary"),
    from: moment()
      .optional()
      .describe("Events that end after this. A date starts at midnight."),
    to: moment()
      .optional()
      .describe("Events that start before this. A date includes that day."),
    q: text().optional().describe("Text to look for in the events."),
    limit: limit(25, MAX_EVENTS),
    pageToken,
  }),
  async run({ calendarId, from, to, limit: maxResults, ...query }, client) {
    const range = await resolveRange(
      client,
      { from, to },
      { includesLastDay: true },
    );
    const search = { ...query, ...range, maxResults };
    return untrusted(await listEvents(client, calendarId, search));
  },
});
