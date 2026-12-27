import { type ConnectorInspection, pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";

/** Either one lets the bot read messages. Discord sets the second for a bot in few servers. */
const MESSAGE_CONTENT = (1 << 18) | (1 << 19);

const appSchema = z.object({
  id: z.string(),
  name: z.string(),
  flags: z.number().default(0),
});

/** Whether the token works, whether the bot is in the server, and whether it can read there. */
export async function checkStatus({ client, guildId }: DiscordContext) {
  return (await readStatus({ client, guildId })).facts;
}

async function readStatus({ client, guildId }: DiscordContext) {
  const [app, server] = await Promise.all([
    client.get("/applications/@me", appSchema),
    client.get(`/guilds/${pathPart(guildId)}`, z.object({ name: z.string() })),
  ]);
  const canRead = (app.flags & MESSAGE_CONTENT) !== 0;
  const facts = {
    bot: app.name,
    server: server.name,
    warning: canRead
      ? null
      : "messages come back empty until Message Content Intent is on, under Bot in the app's settings",
  };
  return { facts, app, canRead };
}

export async function inspectPermissions(
  context: DiscordContext,
): Promise<ConnectorInspection> {
  const { facts, app, canRead } = await readStatus(context);
  return {
    facts,
    grants: [
      {
        label: "Message Content Intent",
        granted: canRead,
        tools: ["discord_get_messages", "discord_list_pins"],
      },
    ],
    approvalPage: `https://discord.com/developers/applications/${pathPart(app.id)}/bot`,
  };
}
