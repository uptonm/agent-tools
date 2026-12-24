import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";
import { checkChannel } from "./check-channel";
import { getBotId, messageRow, messageSchema } from "./message";

interface Asked {
  channelId: string;
  limit: number;
  before?: string | undefined;
}

export async function getMessages(
  context: DiscordContext,
  { channelId, limit, before }: Asked,
) {
  await checkChannel(context, channelId);
  const query = new URLSearchParams({
    limit: String(limit),
    ...(before && { before }),
  });
  const [messages, botId] = await Promise.all([
    context.client.get(
      `/channels/${pathPart(channelId)}/messages?${query}`,
      z.array(messageSchema),
    ),
    getBotId(context),
  ]);
  return { messages: messages.map((each) => messageRow(each, botId)) };
}
