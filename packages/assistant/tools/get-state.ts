import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { getState } from "../operations/states";
import { entityId } from "./inputs";

export const getStateTool = defineAssistantTool({
  name: "assistant_get_state",
  description: "Get one Home Assistant entity's state and attributes.",
  effect: "read",
  input: z.strictObject({
    entity: entityId.describe("The entity id, such as light.kitchen."),
  }),
  run: ({ entity }, client) => getState(client, entity),
});
