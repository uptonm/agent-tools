import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planMessage } from "../operations/send-message";
import { allowMassMentions, channelId, text } from "./inputs";

export const sendMessageTool = definePreviewedTool({
  name: "discord_send_message",
  description:
    "Send a text message to a Discord channel or thread. @everyone, @here and role mentions show as text but notify nobody, unless allowMassMentions is true. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    channelId,
    text: text.describe("The message."),
    allowMassMentions,
  }),
  privateInputs: ["text"],
  action: ({ channelId, allowMassMentions }) =>
    allowMassMentions
      ? `send a message that can notify everyone to channel ${channelId}`
      : `send a message to channel ${channelId}`,
  ...planned(planMessage),
});
