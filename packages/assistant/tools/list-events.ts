import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listEvents } from "../operations/events";

export const listEventsTool = defineAssistantTool({
  name: "assistant_list_events",
  description:
    "List the kinds of events in Home Assistant, and how many listeners each one has.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => listEvents(client),
});
