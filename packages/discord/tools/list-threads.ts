import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { listThreads } from "../operations/threads";
import { beforeTime, channelId, limit } from "./inputs";

export const listThreadsTool = defineDiscordTool({
  name: "discord_list_threads",
  description:
    "List the open threads of the connected Discord server or of one channel, or the archived ones of a channel. The other tools take a thread's ID as a channelId.",
  effect: "read",
  input: z.strictObject({
    channelId: channelId
      .optional()
      .describe("Only this channel's, from discord_list_channels."),
    archived: z
      .boolean()
      .default(false)
      .describe("The archived ones instead. Needs a channelId."),
    limit: limit(100, 50),
    before: beforeTime.describe(
      "Only threads archived before this archiveChangedAt. For archived ones.",
    ),
  }),
  run: (input, context) => listThreads(context, input),
});
