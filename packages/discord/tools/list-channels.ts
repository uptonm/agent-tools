import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { listChannels } from "../operations/list-channels";
import { discordId } from "./inputs";

export const listChannelsTool = defineDiscordTool({
  name: "discord_list_channels",
  description: "List a Discord server's text channels, with their IDs.",
  effect: "read",
  input: z.strictObject({
    guildId: discordId()
      .optional()
      .describe("The server's ID. Defaults to the one on the Connectors page."),
  }),
  run: (input, { client, guildId }) =>
    listChannels(client, input.guildId ?? guildId),
});
