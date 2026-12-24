import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";

/** The type of a message that answers another. Others point to one as well, such as "Ada pinned a message". */
const REPLY = 19;

export const messageSchema = z.object({
  id: z.string(),
  type: z.number().default(0),
  author: z.object({ id: z.string(), username: z.string() }),
  content: z.string(),
  timestamp: z.string(),
  edited_timestamp: z.string().nullish().default(null),
  pinned: z.boolean().default(false),
  attachments: z
    .array(z.object({ filename: z.string(), url: z.string() }))
    .default([]),
  reactions: z
    .array(
      z.object({
        count: z.number(),
        me: z.boolean(),
        emoji: z.object({
          id: z.string().nullish(),
          name: z.string().nullish(),
        }),
      }),
    )
    .default([]),
  message_reference: z
    .object({ message_id: z.string().optional() })
    .nullish()
    .default(null),
  /** The thread that was started from it. */
  thread: z.object({ id: z.string() }).nullish().default(null),
});
export type Message = z.output<typeof messageSchema>;

/** As the tools take it: 👍, or `name:id` for one of the server's own. */
const emojiOf = ({ id, name }: Message["reactions"][number]["emoji"]) =>
  id ? `${name}:${id}` : (name ?? "");

export const messageRow = (message: Message, botId: string) => ({
  id: message.id,
  author: message.author,
  isOwn: message.author.id === botId,
  content: message.content,
  timestamp: message.timestamp,
  editedAt: message.edited_timestamp,
  replyTo:
    message.type === REPLY
      ? (message.message_reference?.message_id ?? null)
      : null,
  threadId: message.thread?.id ?? null,
  isPinned: message.pinned,
  files: message.attachments.map(({ filename, url }) => ({
    name: filename,
    url,
  })),
  reactions: message.reactions.map(({ emoji, count, me }) => ({
    emoji: emojiOf(emoji),
    count,
    isOwn: me,
  })),
});

/** What a tool returns after it sent or changed one. */
export const sentSchema = z.object({
  id: z.string(),
  content: z.string(),
  timestamp: z.string(),
});

/** The bot's own user. */
export async function getBotId({ client }: DiscordContext): Promise<string> {
  const { id } = await client.get("/users/@me", z.object({ id: z.string() }));
  return id;
}

export const messagePath = (channelId: string, messageId: string) =>
  `/channels/${pathPart(channelId)}/messages/${pathPart(messageId)}`;

/** Only for a channel that `checkChannel` has let through. */
export const getMessage = (
  { client }: DiscordContext,
  channelId: string,
  messageId: string,
): Promise<Message> =>
  client.get(messagePath(channelId, messageId), messageSchema);

/** The same, and refuses one that the bot didn't send. */
export async function getOwnMessage(
  context: DiscordContext,
  channelId: string,
  messageId: string,
): Promise<Message> {
  const [message, botId] = await Promise.all([
    getMessage(context, channelId, messageId),
    getBotId(context),
  ]);
  if (message.author.id === botId) return message;
  throw new ToolError(
    "invalid_input",
    `${message.author.username} sent that message. The tools only change and delete what the bot itself sent.`,
  );
}

const filesOf = ({ attachments }: Message) =>
  attachments.length === 0
    ? ""
    : `\nWith: ${attachments.map(({ filename }) => filename).join(", ")}`;

/** All of it, for whoever has to decide about it. */
export const describeMessage = (message: Message): string =>
  `From ${message.author.username}, ${message.timestamp.slice(0, 16).replace("T", " ")} UTC: ${message.content || "(no text)"}${filesOf(message)}`;
