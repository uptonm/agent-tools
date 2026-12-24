import { z } from "zod";
import type { DiscordClient } from "../client";

const messagesSchema = z.array(
  z.object({
    id: z.string(),
    author: z.object({ username: z.string() }),
    content: z.string(),
    timestamp: z.string(),
  }),
);

export async function getMessages(
  client: DiscordClient,
  channelId: string,
  limit: number,
) {
  const path = `/channels/${channelId}/messages?limit=${limit}`;
  return { messages: await client.get(path, messagesSchema) };
}
