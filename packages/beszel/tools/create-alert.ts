import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { ALERT_TYPES, planNewAlert } from "../operations/alerts";
import { alertMinutes, alertThreshold, system } from "./inputs";

export const createAlertTool = definePreviewedTool({
  name: "beszel_create_alert",
  description:
    "Add an alert to a machine that Beszel watches. Notifications go where the user set them up in Beszel. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    system,
    type: z
      .enum(ALERT_TYPES)
      .describe(
        "What to watch. Status fires when it's down, and Battery when it falls below the threshold.",
      ),
    threshold: alertThreshold,
    minutes: alertMinutes.default(10),
  }),
  action: ({ type, system }) => `add a ${type} alert to ${system}`,
  ...planned(planNewAlert),
});
