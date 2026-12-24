import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listCalendarEvents } from "../operations/calendars";
import { time } from "./inputs";

const WEEK_MS = 7 * 86_400_000;

export const listCalendarEventsTool = defineAssistantTool({
  name: "assistant_list_calendar_events",
  description:
    "List the events in one of Home Assistant's calendars, for the coming week unless you say otherwise.",
  effect: "read",
  input: z.strictObject({
    calendar: z
      .string()
      .regex(/^calendar\.\w+$/, "Must be an entity id: calendar.<id>.")
      .describe("The calendar's entity id, such as calendar.personal."),
    start: time("future")
      .optional()
      .describe(
        "A date, or from now: 7d, or -1d for yesterday (in the CLI: --start=-1d). Now by default.",
      ),
    end: time("future")
      .optional()
      .describe("A date, or from now: 30d. A week after the start by default."),
  }),
  run: ({ calendar, start = new Date(), end }, client) =>
    listCalendarEvents(client, calendar, {
      start,
      end: end ?? new Date(start.getTime() + WEEK_MS),
    }),
});
