import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planDeletion } from "../operations/delete-message";
import { channelId, messageId } from "./inputs";

export const deleteMessageTool = definePreviewedTool({
  name: "discord_delete_message",
  description:
    "Delete a Discord message that the bot itself sent. It can't be brought back. Without confirm: true, it shows the message.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ channelId, messageId }),
  action: ({ channelId, messageId }) =>
    `delete message ${messageId} in channel ${channelId}`,
  ...planned(planDeletion),
});
