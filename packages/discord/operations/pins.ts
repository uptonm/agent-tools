import { type Plan, pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";
import { describeChannel } from "./channel";
import { checkChannel } from "./check-channel";
import {
  describeMessage,
  getBotId,
  getMessage,
  messageRow,
  messageSchema,
} from "./message";

const pinsSchema = z.object({
  items: z.array(z.object({ pinned_at: z.string(), message: messageSchema })),
  has_more: z.boolean(),
});

const pinsPath = (channelId: string) =>
  `/channels/${pathPart(channelId)}/messages/pins`;

export async function listPins(
  context: DiscordContext,
  {
    channelId,
    limit,
    before,
  }: {
    channelId: string;
    limit: number;
    before?: string | undefined;
  },
) {
  await checkChannel(context, channelId);
  const query = new URLSearchParams({
    limit: String(limit),
    ...(before && { before }),
  });
  const [{ items, has_more }, botId] = await Promise.all([
    context.client.get(`${pinsPath(channelId)}?${query}`, pinsSchema),
    getBotId(context),
  ]);
  return {
    pins: items.map(({ pinned_at, message }) => ({
      pinnedAt: pinned_at,
      ...messageRow(message, botId),
    })),
    hasMore: has_more,
  };
}

interface Pin {
  channelId: string;
  messageId: string;
}

const planPin =
  (shouldBePinned: boolean) =>
  async (
    context: DiscordContext,
    { channelId, messageId }: Pin,
  ): Promise<Plan> => {
    const channel = await checkChannel(context, channelId);
    const message = await getMessage(context, channelId, messageId);
    if (message.pinned === shouldBePinned) {
      throw new ToolError(
        "invalid_input",
        `That message is ${shouldBePinned ? "already" : "not"} pinned.`,
      );
    }
    const place = await describeChannel(context, channel);
    return {
      description: shouldBePinned
        ? `Everyone in ${place} would see this among its pins, and a note that it was pinned:\n${describeMessage(message)}`
        : `Would no longer be among the pins of ${place}. The message stays:\n${describeMessage(message)}`,
      async apply() {
        await context.client.change(
          `${pinsPath(channelId)}/${pathPart(messageId)}`,
          {
            method: shouldBePinned ? "PUT" : "DELETE",
            needs: "Pin Messages",
          },
          z.unknown(),
        );
        return { messageId: message.id, isPinned: shouldBePinned };
      },
    };
  };

export const planPinning = planPin(true);
export const planUnpinning = planPin(false);
