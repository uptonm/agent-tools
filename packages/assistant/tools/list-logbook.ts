import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listLogbook } from "../operations/past";
import { entityId, since } from "./inputs";

export const listLogbookTool = defineAssistantTool({
  name: "assistant_list_logbook",
  description:
    "List what happened in Home Assistant, in words: what changed, and what caused it.",
  effect: "read",
  input: z.strictObject({
    since,
    entity: entityId.optional().describe("Only this entity."),
  }),
  run: (input, client) => listLogbook(client, input.since, input.entity),
});
