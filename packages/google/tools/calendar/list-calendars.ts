import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import {
  listCalendars,
  MAX_CALENDARS,
} from "../../operations/calendar/calendars";
import { listCalendars as listCalendarsThroughServers } from "../../servers/calendar";
import { untrusted } from "../../untrusted";
import { limit, pageToken } from "../inputs";

export const listCalendarsTool = defineGoogleTool("calendar", {
  name: "google_calendar_list_calendars",
  description:
    "List the Google calendars on the account: my own, shared ones and subscriptions, also those that are hidden in Google Calendar.",
  effect: "read",
  input: z.strictObject({ limit: limit(100, MAX_CALENDARS), pageToken }),
  run: async ({ limit: maxResults, pageToken }, client) =>
    untrusted(
      await listCalendars(client, { maxResults, pageToken, showHidden: true }),
    ),
  throughServers: {
    description:
      "List the Google calendars on the account: my own, shared ones and subscriptions. Leaves out those that are hidden in Google Calendar.",
    run: async ({ limit: pageSize, pageToken }, servers) =>
      untrusted(
        await listCalendarsThroughServers(servers, { pageSize, pageToken }),
      ),
  },
});
