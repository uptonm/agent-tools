import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listHelpers } from "../operations/helpers";

export const listHelpersTool = defineAssistantTool({
  name: "assistant_list_helpers",
  description:
    "List Home Assistant's helpers with their values and what each one takes: switches, numbers, choices, texts and times that automations go by.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => listHelpers(client),
});
