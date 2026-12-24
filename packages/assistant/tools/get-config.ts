import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { getConfig } from "../operations/config";

export const getConfigTool = defineAssistantTool({
  name: "assistant_get_config",
  description:
    "Get Home Assistant's config: version, components, unit system and location.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => getConfig(client),
});
