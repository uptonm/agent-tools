import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planPause } from "../operations/change-systems";
import { system } from "./inputs";

export const pauseSystemTool = definePreviewedTool({
  name: "beszel_pause_system",
  description:
    "Stop watching a machine in Beszel for now. Its alerts stop too. Needs confirm: true.",
  effect: "destructive",
  careful: "Silences warnings",
  input: z.strictObject({ system }),
  action: ({ system }) => `stop watching ${system}`,
  ...planned(planPause),
});
