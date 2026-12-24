import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planResume } from "../operations/change-systems";
import { system } from "./inputs";

export const resumeSystemTool = definePreviewedTool({
  name: "beszel_resume_system",
  description: "Watch a paused machine in Beszel again. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ system }),
  action: ({ system }) => `watch ${system} again`,
  ...planned(planResume),
});
