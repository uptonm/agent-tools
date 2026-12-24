import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planThread } from "../operations/threads";
import { channelId, channelName, messageId, text } from "./inputs";

export const createThreadTool = definePreviewedTool({
  name: "discord_create_thread",
  description:
    "Start a public thread in a Discord channel, alone or from a message, or a post in a forum. Needs confirm: true.",
  effect: "write",
  careful: "Others see it",
  input: z.strictObject({
    channelId: channelId.describe(
      "The channel's ID, from discord_list_channels.",
    ),
    name: channelName.describe("What the thread is called."),
    messageId: messageId
      .optional()
      .describe("Starts it from this message, from discord_get_messages."),
    text: text
      .optional()
      .describe("The first message. Only for a forum, which needs one."),
  }),
  privateInputs: ["text"],
  action: ({ channelId, name }) =>
    `start the thread "${name}" in channel ${channelId}`,
  ...planned(planThread),
});
