import { readFields, type ToolContext } from "@agent-tools/internal";
import { createDiscordClient, type DiscordClient } from "./client";

export const fields = {
  botToken: {
    label: "bot token",
    kind: "secret",
    required: true,
    help: "At discord.com/developers/applications: your app, Bot, Reset Token.",
  },
  guildId: {
    label: "server ID",
    kind: "setting",
    required: true,
    help: "Right-click your server in Discord, then Copy Server ID. Needs Developer Mode.",
  },
} as const;

export interface DiscordContext {
  readonly client: DiscordClient;
  readonly guildId: string;
}

export async function connect(context: ToolContext): Promise<DiscordContext> {
  const { botToken, guildId } = await readFields("discord", fields, context);
  return { client: createDiscordClient(botToken), guildId };
}
