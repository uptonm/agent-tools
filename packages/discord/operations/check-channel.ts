import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";

// A direct message has no server.
const channelSchema = z.object({ guild_id: z.string().optional() });

/**
 * Fails unless the channel is in the server that the user connected. The bot
 * is the same for everybody, so it also reaches other people's servers, and
 * its own direct messages. It fails the same way for a channel that doesn't
 * exist, so that nobody can find out which IDs are real.
 */
export async function checkChannel(
  { client, guildId }: DiscordContext,
  channelId: string,
): Promise<void> {
  const channel = await client
    .get(`/channels/${pathPart(channelId)}`, channelSchema)
    .catch((error) => {
      if (error instanceof ToolError && error.code === "not_found") return null;
      throw error;
    });
  if (channel?.guild_id === guildId) return;
  throw new ToolError(
    "not_found",
    "The connected Discord server has no such channel, or the bot can't see it.",
  );
}
