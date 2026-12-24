import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { listTargets } from "../operations/notifications";

export const listNotificationTargetsTool = defineAssistantTool({
  name: "assistant_list_notification_targets",
  description:
    "List the phones, speakers and services that Home Assistant can send a notification to.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => listTargets(client),
});
