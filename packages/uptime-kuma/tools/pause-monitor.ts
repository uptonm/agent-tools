import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planPause } from "../operations/change-monitors";
import { monitor } from "./inputs";

export const pauseMonitorTool = defineKumaChange({
  name: "uptime-kuma_pause_monitor",
  description:
    "Stop checking something in Uptime Kuma for now. Nobody hears about it when it goes down. Needs confirm: true.",
  effect: "destructive",
  careful: "Silences warnings",
  input: z.strictObject({ monitor }),
  action: ({ monitor }) => `stop checking ${monitor}`,
  plan: planPause,
});
