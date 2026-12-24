import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { getMessages } from "../operations/get-messages";
import { channelId } from "./inputs";

export const getMessagesTool = defineDiscordTool({
  name: "discord_get_messages",
  description: "Read a Discord text channel's latest messages, newest first.",
  effect: "read",
  input: z.strictObject({
    channelId,
    limit: z
      .int()
      .min(1)
      .max(100)
      .default(25)
      .describe("How many to return at most."),
  }),
  run: (input, { client }) => getMessages(client, input.channelId, input.limit),
});
