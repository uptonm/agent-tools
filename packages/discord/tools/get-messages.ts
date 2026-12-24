import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { getMessages } from "../operations/get-messages";
import { beforeMessage, channelId, limit } from "./inputs";

export const getMessagesTool = defineDiscordTool({
  name: "discord_get_messages",
  description:
    "Read the latest messages of a Discord channel or thread, newest first, with their IDs, files and reactions. isOwn marks what the bot itself sent.",
  effect: "read",
  input: z.strictObject({
    channelId,
    limit: limit(100, 25),
    before: beforeMessage,
  }),
  run: (input, context) => getMessages(context, input),
});
