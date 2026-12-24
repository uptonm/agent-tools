import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { turnOn } from "../operations/control";
import { exactRef } from "./inputs";

export const runScriptTool = defineAssistantTool({
  name: "assistant_run_script",
  description:
    "Run a Home Assistant script. It can do anything it was made to, unlocking a door included. Needs confirm: true.",
  effect: "destructive",
  careful: "Can open a lock",
  input: z.strictObject({ script: exactRef("script") }),
  action: ({ script }) => `run the script "${script}"`,
  run: ({ script }, client) => turnOn(client, "script", script),
});
