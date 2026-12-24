import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { listChannels } from "../operations/list-channels";

export const listChannelsTool = defineDiscordTool({
  name: "discord_list_channels",
  description:
    "List the connected Discord server's channels and categories, with their IDs and types. Threads aren't in it: see discord_list_threads.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, context) => listChannels(context),
});
