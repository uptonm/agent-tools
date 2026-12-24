import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { getFreeBusy } from "../../operations/calendar/free-busy";
import { resolveRange } from "../../operations/calendar/time-range";
import { calendarIds, moment } from "./inputs";

export const getFreeBusyTool = defineGoogleTool("calendar", {
  name: "google_calendar_get_free_busy",
  description:
    "When Google calendars are busy, over up to 90 days. A calendar that can't be read has errors instead of times.",
  effect: "read",
  input: z.strictObject({
    from: moment().describe("Start. A date means midnight as it begins."),
    to: moment().describe("End. A date means midnight as it begins."),
    calendarIds: calendarIds.describe(
      "Calendar IDs, separated by commas. primary by default.",
    ),
  }),
  async run({ calendarIds = ["primary"], ...input }, client) {
    const range = await resolveRange(client, input, { includesLastDay: false });
    return getFreeBusy(client, range, calendarIds);
  },
});
