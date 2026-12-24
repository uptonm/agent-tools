import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { mainTimeZone } from "../../operations/calendar/calendars";
import { getFreeBusy } from "../../operations/calendar/free-busy";
import {
  busyTimes,
  mainTimeZone as mainTimeZoneThroughServers,
} from "../../operations/calendar/through-servers";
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
    const range = await resolveRange(() => mainTimeZone(client), input, {
      includesLastDay: false,
    });
    return getFreeBusy(client, range, calendarIds);
  },
  throughServers: {
    async run({ calendarIds = ["primary"], ...input }, servers) {
      const timeZone = await mainTimeZoneThroughServers(servers);
      const range = await resolveRange(async () => timeZone, input, {
        includesLastDay: false,
      });
      return busyTimes(servers, range, calendarIds, timeZone);
    },
  },
});
