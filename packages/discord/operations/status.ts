import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";

/** Either one lets the bot read messages. Discord sets the second for a bot in few servers. */
const MESSAGE_CONTENT = (1 << 18) | (1 << 19);

const appSchema = z.object({ name: z.string(), flags: z.number().default(0) });

/** Whether the token works, whether the bot is in the server, and whether it can read there. */
export async function checkStatus({ client, guildId }: DiscordContext) {
  const [app, server] = await Promise.all([
    client.get("/applications/@me", appSchema),
    client.get(`/guilds/${pathPart(guildId)}`, z.object({ name: z.string() })),
  ]);
  const canRead = (app.flags & MESSAGE_CONTENT) !== 0;
  return {
    bot: app.name,
    server: server.name,
    warning: canRead
      ? null
      : "messages come back empty until Message Content Intent is on, under Bot in the app's settings",
  };
}
