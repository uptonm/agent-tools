import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { listChannels } from "../operations/list-channels";

export const listChannelsTool = defineDiscordTool({
  name: "discord_list_channels",
  description:
    "List the connected Discord server's text channels, with their IDs.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, { client, guildId }) => listChannels(client, guildId),
});
