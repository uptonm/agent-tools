import { readFields, type ToolContext } from "@agent-tools/internal";
import { createDiscordClient, type DiscordClient } from "./client";

/** The server's Discord app, and its bot. */
export const appFields = {
  clientId: {
    label: "client ID",
    kind: "setting",
    required: true,
    help: "A number, under OAuth2.",
  },
  clientSecret: {
    label: "client secret",
    kind: "secret",
    required: true,
    help: "On the same page.",
  },
  botToken: {
    label: "bot token",
    kind: "secret",
    required: true,
    help: "Under Bot.",
  },
} as const;

/** The server that the user added the bot to. The Connect button finds it. */
const connectionFields = {
  guildId: {
    label: "server",
    kind: "setting",
    required: true,
    help: "Press Connect.",
  },
} as const;

export interface DiscordContext {
  readonly client: DiscordClient;
  readonly guildId: string;
}

export async function connect(context: ToolContext): Promise<DiscordContext> {
  const { botToken, guildId } = await readFields(
    "discord",
    { botToken: appFields.botToken, ...connectionFields },
    context,
  );
  return { client: createDiscordClient(botToken), guildId };
}
