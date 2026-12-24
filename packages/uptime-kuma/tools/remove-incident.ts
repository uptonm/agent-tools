import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planIncidentRemoval } from "../operations/change-incidents";
import { page } from "./inputs";

export const removeIncidentTool = defineKumaChange({
  name: "uptime-kuma_remove_incident",
  description:
    "Take down every incident that a public Uptime Kuma status page shows. Needs confirm: true.",
  effect: "destructive",
  careful: "Others see it",
  input: z.strictObject({ page }),
  action: ({ page }) =>
    `take the incidents off ${page ? `the status page ${page}` : "the status page"}`,
  plan: planIncidentRemoval,
});
