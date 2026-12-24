import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planResume } from "../operations/change-monitors";
import { monitor } from "./inputs";

export const resumeMonitorTool = defineKumaChange({
  name: "uptime-kuma_resume_monitor",
  description: "Check a paused Uptime Kuma monitor again. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ monitor }),
  action: ({ monitor }) => `check ${monitor} again`,
  plan: planResume,
});
