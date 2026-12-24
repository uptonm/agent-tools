import { z } from "zod";
import type { DiscordContext } from "../connect";
import { checkChannel } from "./check-channel";

const sentSchema = z.object({
  id: z.string(),
  content: z.string(),
  timestamp: z.string(),
});

interface Message {
  channelId: string;
  text: string;
  allowMassMentions: boolean;
}

/**
 * Without `allowed_mentions`, Discord notifies everyone the text mentions,
 * @everyone and roles included. So it's always sent.
 */
export async function sendMessage(
  context: DiscordContext,
  { channelId, text, allowMassMentions }: Message,
) {
  await checkChannel(context, channelId);
  const parse = allowMassMentions ? ["users", "roles", "everyone"] : ["users"];
  const body = { content: text, allowed_mentions: { parse } };
  return context.client.post(
    `/channels/${channelId}/messages`,
    body,
    sentSchema,
  );
}
