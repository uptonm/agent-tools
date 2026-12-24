import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { setState } from "../operations/states";
import { entityId, json } from "./inputs";

export const setStateTool = defineAssistantTool({
  name: "assistant_set_state",
  description:
    "Overwrite what Home Assistant believes an entity's state is. It doesn't command the device, and lasts until the next update. Automations that watch the entity react to it, and those can do anything. To control a device, use assistant_call_service. Needs confirm: true.",
  effect: "destructive",
  careful: "Can set off automations",
  input: z.strictObject({
    entity: entityId.describe("The entity id, such as sensor.virtual."),
    state: z.string().min(1).describe("The new state."),
    attributes: json
      .optional()
      .describe("The new attributes, as a JSON object. They replace the old."),
  }),
  action: ({ entity, state }) =>
    `overwrite the state of ${entity} with "${state}"`,
  run: ({ entity, ...change }, client) => setState(client, entity, change),
});
