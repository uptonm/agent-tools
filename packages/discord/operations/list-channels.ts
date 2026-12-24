import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";
import { CATEGORY, type Channel, channelSchema, kindOf } from "./channel";

export const readChannels = ({
  client,
  guildId,
}: DiscordContext): Promise<Channel[]> =>
  client.get(`/guilds/${pathPart(guildId)}/channels`, z.array(channelSchema));

export async function listChannels(context: DiscordContext) {
  const { client, guildId } = context;
  const [server, channels] = await Promise.all([
    client.get(`/guilds/${pathPart(guildId)}`, z.object({ name: z.string() })),
    readChannels(context),
  ]);
  const nameOf = (id: string | null) =>
    channels.find((each) => each.id === id)?.name ?? null;
  return {
    server: server.name,
    channels: channels
      .filter(({ type }) => type !== CATEGORY)
      .map((channel) => ({
        id: channel.id,
        name: channel.name,
        type: kindOf(channel),
        topic: channel.topic,
        category: nameOf(channel.parent_id),
      })),
    categories: channels
      .filter(({ type }) => type === CATEGORY)
      .map(({ id, name }) => ({ id, name })),
  };
}
