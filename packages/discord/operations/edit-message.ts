import { type Plan, ToolError } from "@agent-tools/internal";
import type { DiscordContext } from "../connect";
import { describeChannel } from "./channel";
import { checkChannel } from "./check-channel";
import {
  describeMessage,
  getOwnMessage,
  messagePath,
  sentSchema,
} from "./message";
import { mentions } from "./send-message";

export async function planEdit(
  context: DiscordContext,
  input: { channelId: string; messageId: string; text: string },
): Promise<Plan> {
  const { channelId, messageId, text } = input;
  const channel = await checkChannel(context, channelId);
  const message = await getOwnMessage(context, channelId, messageId);
  if (message.content === text) {
    throw new ToolError("invalid_input", "The message already says that.");
  }
  const place = await describeChannel(context, channel);
  return {
    description: `In ${place}.\nNow: ${describeMessage(message)}\nThen: ${text}`,
    apply: () =>
      context.client.change(
        messagePath(channelId, messageId),
        {
          method: "PATCH",
          body: { content: text, allowed_mentions: mentions(false) },
          needs: "Send Messages",
        },
        sentSchema,
      ),
  };
}
