import { z } from "zod";
import type { DiscordContext } from "../connect";
import { checkChannel } from "./check-channel";

const messagesSchema = z.array(
  z.object({
    id: z.string(),
    author: z.object({ username: z.string() }),
    content: z.string(),
    timestamp: z.string(),
  }),
);

export async function getMessages(
  context: DiscordContext,
  channelId: string,
  limit: number,
) {
  await checkChannel(context, channelId);
  const path = `/channels/${channelId}/messages?limit=${limit}`;
  return { messages: await context.client.get(path, messagesSchema) };
}
