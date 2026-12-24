import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { sendMessage } from "../operations/send-message";
import { channelId } from "./inputs";

export const sendMessageTool = defineDiscordTool({
  name: "discord_send_message",
  description:
    "Send a text message to a Discord channel. @everyone, @here and role mentions show as text but notify nobody, unless allowMassMentions is true. Needs confirm: true.",
  effect: "write",
  alwaysAsks: true,
  input: z.strictObject({
    channelId,
    text: z.string().trim().min(1).max(2000).describe("The message."),
    allowMassMentions: z
      .boolean()
      .default(false)
      .describe("Let @everyone, @here and role mentions notify people."),
  }),
  privateInputs: ["text"],
  action: ({ channelId, allowMassMentions }) =>
    allowMassMentions
      ? `send a message that can notify everyone to channel ${channelId}`
      : `send a message to channel ${channelId}`,
  run: (message, context) => sendMessage(context, message),
});
