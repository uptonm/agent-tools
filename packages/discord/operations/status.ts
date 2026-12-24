import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";

const named = z.object({ name: z.string() });

/** Whether the token works, and whether the bot is in the server. */
export async function checkStatus({ client, guildId }: DiscordContext) {
  const [bot, server] = await Promise.all([
    client.get("/users/@me", z.object({ username: z.string() })),
    client.get(`/guilds/${pathPart(guildId)}`, named),
  ]);
  return { bot: bot.username, server: server.name };
}
