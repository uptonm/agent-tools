import type { Plan } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";
import { describeChannel } from "./channel";
import { checkChannel } from "./check-channel";
import { describeMessage, getOwnMessage, messagePath } from "./message";

export async function planDeletion(
  context: DiscordContext,
  { channelId, messageId }: { channelId: string; messageId: string },
): Promise<Plan> {
  const channel = await checkChannel(context, channelId);
  const message = await getOwnMessage(context, channelId, messageId);
  const place = await describeChannel(context, channel);
  return {
    description: `Would delete this from ${place}, for good:\n${describeMessage(message)}`,
    async apply() {
      await context.client.change(
        messagePath(channelId, messageId),
        { method: "DELETE", needs: "View Channels" },
        z.unknown(),
      );
      return { deleted: message.id };
    },
  };
}
