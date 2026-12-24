import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listCalendars } from "../operations/calendars";

export const listCalendarsTool = defineAssistantTool({
  name: "assistant_list_calendars",
  description: "List the calendars in Home Assistant.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => listCalendars(client),
});
