import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planMonitorDeletion } from "../operations/change-monitors";
import { monitor } from "./inputs";

export const deleteMonitorTool = defineKumaChange({
  name: "uptime-kuma_delete_monitor",
  description:
    "Delete an Uptime Kuma monitor, with its history. To keep that, use uptime-kuma_pause_monitor. Needs confirm: true.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ monitor }),
  action: ({ monitor }) => `delete the monitor ${monitor}, with its history`,
  plan: planMonitorDeletion,
});
