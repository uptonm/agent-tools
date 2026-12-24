import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planEdit } from "../operations/edit-message";
import { channelId, messageId, text } from "./inputs";

export const editMessageTool = definePreviewedTool({
  name: "discord_edit_message",
  description:
    "Replace the text of a Discord message that the bot itself sent. Files that came with it stay. Without confirm: true, it shows the text now and after.",
  effect: "destructive",
  careful: "Others see it",
  input: z.strictObject({
    channelId,
    messageId,
    text: text.describe("The whole new text."),
  }),
  privateInputs: ["text"],
  action: ({ channelId, messageId }) =>
    `replace the text of message ${messageId} in channel ${channelId}`,
  ...planned(planEdit),
});
