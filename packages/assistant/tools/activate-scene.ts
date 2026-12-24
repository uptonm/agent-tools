import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { turnOn } from "../operations/control";
import { exactRef } from "./inputs";

export const activateSceneTool = defineAssistantTool({
  name: "assistant_activate_scene",
  description:
    "Activate a Home Assistant scene. It sets every device in it, locks and covers included. Needs confirm: true.",
  effect: "destructive",
  careful: "Can open a lock",
  input: z.strictObject({ scene: exactRef("scene") }),
  action: ({ scene }) => `activate the scene "${scene}"`,
  run: ({ scene }, client) => turnOn(client, "scene", scene),
});
