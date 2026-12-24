import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { callService } from "../operations/services";

export const triggerAutomationTool = defineAssistantTool({
  name: "assistant_trigger_automation",
  description:
    "Run a Home Assistant automation now. It can do anything it was made to, unlocking a door included. Needs confirm: true.",
  effect: "destructive",
  careful: "Can open a lock",
  input: z.strictObject({
    entity: z
      .string()
      .regex(/^automation\.\w+$/, "Must be an entity id: automation.<id>.")
      .describe("The automation's entity id, such as automation.morning."),
  }),
  action: ({ entity }) => `trigger ${entity}`,
  run: ({ entity }, client) =>
    callService(client, "automation.trigger", { entity_id: entity }),
});
