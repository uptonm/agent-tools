import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planAlertChange } from "../operations/alerts";
import { alertId, alertMinutes, alertThreshold } from "./inputs";

export const updateAlertTool = definePreviewedTool({
  name: "beszel_update_alert",
  description:
    "Change the threshold or the minutes of a Beszel alert. Needs confirm: true.",
  effect: "destructive",
  careful: "Can silence a warning",
  input: z
    .strictObject({
      alert: alertId,
      threshold: alertThreshold,
      minutes: alertMinutes.optional(),
    })
    .refine(
      ({ threshold, minutes }) =>
        threshold !== undefined || minutes !== undefined,
      "Nothing to change. Send a threshold or minutes.",
    ),
  action: ({ alert }) => `change the alert ${alert}`,
  ...planned(planAlertChange),
});
