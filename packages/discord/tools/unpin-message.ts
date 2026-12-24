import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planUnpinning } from "../operations/pins";
import { channelId, messageId } from "./inputs";

export const unpinMessageTool = definePreviewedTool({
  name: "discord_unpin_message",
  description:
    "Take a message off the pins of its Discord channel or thread. The message stays. Without confirm: true, it shows the message.",
  effect: "destructive",
  careful: "Others see it",
  input: z.strictObject({ channelId, messageId }),
  action: ({ channelId, messageId }) =>
    `unpin message ${messageId} in channel ${channelId}`,
  ...planned(planUnpinning),
});
