import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { getAgenda } from "../../operations/calendar/agenda";
import { untrusted } from "../../untrusted";
import { limit } from "../inputs";
import { calendarIds } from "./inputs";

export const getAgendaTool = defineGoogleTool("calendar", {
  name: "google_calendar_get_agenda",
  description:
    "What's coming up: the events of the next days across all my Google calendars, in order, with all-day events first each day.",
  effect: "read",
  input: z.strictObject({
    days: z
      .int()
      .min(1)
      .max(14)
      .default(1)
      .describe("How many days, from now."),
    calendarIds: calendarIds.describe(
      "Calendar IDs, separated by commas. All of them by default.",
    ),
    limit: limit(50, 500),
  }),
  run: async (input, client) => untrusted(await getAgenda(client, input)),
});
