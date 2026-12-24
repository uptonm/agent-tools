import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { planNotification } from "../operations/notifications";
import { text } from "./inputs";

export const sendNotificationTool = definePreviewedTool({
  name: "assistant_send_notification",
  description:
    "Send a notification through Home Assistant, such as to a phone. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    target: text().describe(
      "The target's ID or full name, from assistant_list_notification_targets.",
    ),
    message: text().describe("The text."),
    title: text().optional().describe("A title above it."),
  }),
  privateInputs: ["message", "title"],
  action: ({ target }) => `send a notification to "${target}"`,
  ...planned(planNotification),
});
