import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordClient } from "../client";

const TEXT_CHANNEL = 0;

const channelsSchema = z.array(
  z.object({
    id: z.string(),
    type: z.number(),
    name: z.string(),
    topic: z.string().nullish().default(null),
  }),
);

export async function listChannels(client: DiscordClient, guildId: string) {
  const path = `/guilds/${pathPart(guildId)}/channels`;
  const channels = await client.get(path, channelsSchema);
  return {
    channels: channels
      .filter(({ type }) => type === TEXT_CHANNEL)
      .map(({ id, name, topic }) => ({ id, name, topic })),
  };
}
