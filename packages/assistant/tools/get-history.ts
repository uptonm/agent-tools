import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { getHistory } from "../operations/past";
import { entityId, since } from "./inputs";

export const getHistoryTool = defineAssistantTool({
  name: "assistant_get_history",
  description:
    "Get how one Home Assistant entity's state changed, oldest first.",
  effect: "read",
  input: z.strictObject({
    entity: entityId.describe("The entity id, such as sensor.outside."),
    since,
  }),
  run: (input, client) => getHistory(client, input.entity, input.since),
});
