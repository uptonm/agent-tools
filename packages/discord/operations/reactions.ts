import { type Plan, pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";
import { describeChannel } from "./channel";
import { checkChannel } from "./check-channel";
import { describeMessage, getMessage, messagePath } from "./message";

interface Reaction {
  channelId: string;
  messageId: string;
  emoji: string;
}

/** `@me` is the bot, so nobody else's reaction can go. */
const planReaction =
  (method: "PUT" | "DELETE") =>
  async (
    context: DiscordContext,
    { channelId, messageId, emoji }: Reaction,
  ): Promise<Plan> => {
    const channel = await checkChannel(context, channelId);
    const message = await getMessage(context, channelId, messageId);
    const place = await describeChannel(context, channel);
    return {
      description: `The message is in ${place}.\n${describeMessage(message)}`,
      async apply() {
        await context.client.change(
          `${messagePath(channelId, messageId)}/reactions/${pathPart(emoji)}/@me`,
          { method, needs: "Add Reactions" },
          z.unknown(),
        );
        return { messageId: message.id, emoji, isThere: method === "PUT" };
      },
    };
  };

export const planAdding = planReaction("PUT");
export const planRemoving = planReaction("DELETE");
