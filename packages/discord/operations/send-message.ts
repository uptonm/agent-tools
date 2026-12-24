import { type Plan, pathPart } from "@agent-tools/internal";
import type { DiscordContext } from "../connect";
import { describeChannel, isThread } from "./channel";
import { checkChannel } from "./check-channel";
import { describeMessage, getMessage, sentSchema } from "./message";

/**
 * Without `allowed_mentions`, Discord notifies everyone the text mentions,
 * @everyone and roles included. So it's always sent.
 */
export const mentions = (allowMassMentions: boolean) => ({
  parse: allowMassMentions ? ["users", "roles", "everyone"] : ["users"],
});

interface NewMessage {
  channelId: string;
  text?: string | undefined;
  allowMassMentions: boolean;
  /** The message that this one answers. */
  replyTo?: string;
  file?: { name: string; base64: string };
}

/** Discord takes a file as a form, with everything else as JSON in one field of it. */
function withFile(
  body: object,
  { name, base64 }: { name: string; base64: string },
) {
  const form = new FormData();
  form.set("payload_json", JSON.stringify(body));
  form.set("files[0]", new Blob([Buffer.from(base64, "base64")]), name);
  return form;
}

export async function planMessage(
  context: DiscordContext,
  { channelId, text, allowMassMentions, replyTo, file }: NewMessage,
): Promise<Plan> {
  const channel = await checkChannel(context, channelId);
  const answered = replyTo && (await getMessage(context, channelId, replyTo));
  const place = await describeChannel(context, channel);
  return {
    description: answered
      ? `Goes to ${place}, as an answer to this:\n${describeMessage(answered)}`
      : `Goes to ${place}.`,
    async apply() {
      const body = {
        ...(text && { content: text }),
        allowed_mentions: {
          ...mentions(allowMassMentions),
          // As in Discord itself, where the author of the message gets told.
          ...(replyTo && { replied_user: true }),
        },
        ...(replyTo && { message_reference: { message_id: replyTo } }),
      };
      return context.client.change(
        `/channels/${pathPart(channelId)}/messages`,
        {
          body: file ? withFile(body, file) : body,
          needs: file
            ? "Attach Files"
            : isThread(channel)
              ? "Send Messages in Threads"
              : "Send Messages",
        },
        sentSchema,
      );
    },
  };
}
