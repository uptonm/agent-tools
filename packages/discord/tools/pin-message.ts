import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planPinning } from "../operations/pins";
import { channelId, messageId } from "./inputs";

export const pinMessageTool = definePreviewedTool({
  name: "discord_pin_message",
  description:
    "Pin a message in its Discord channel or thread, which everyone there sees. Without confirm: true, it shows the message.",
  effect: "destructive",
  careful: "Others see it",
  input: z.strictObject({ channelId, messageId }),
  action: ({ channelId, messageId }) =>
    `pin message ${messageId} in channel ${channelId}`,
  ...planned(planPinning),
});
