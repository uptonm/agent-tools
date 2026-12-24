import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planAlertDeletion } from "../operations/alerts";
import { alertId } from "./inputs";

export const deleteAlertTool = definePreviewedTool({
  name: "beszel_delete_alert",
  description: "Delete a Beszel alert. Needs confirm: true.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({ alert: alertId }),
  action: ({ alert }) => `delete the alert ${alert}`,
  ...planned(planAlertDeletion),
});
