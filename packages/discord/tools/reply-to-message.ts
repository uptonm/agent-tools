import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planMessage } from "../operations/send-message";
import { allowMassMentions, channelId, messageId, text } from "./inputs";

export const replyToMessageTool = definePreviewedTool({
  name: "discord_reply_to_message",
  description:
    "Answer a message in a Discord channel or thread. Its author is notified. Without confirm: true, it shows the message that it would answer.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    channelId,
    replyTo: messageId,
    text: text.describe("The answer."),
    allowMassMentions,
  }),
  privateInputs: ["text"],
  action: ({ channelId, replyTo, allowMassMentions }) =>
    `answer message ${replyTo} in channel ${channelId}${allowMassMentions ? ", in a way that can notify everyone" : ""}`,
  ...planned(planMessage),
});
