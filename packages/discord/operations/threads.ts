import { type Plan, pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";
import {
  ANNOUNCEMENT,
  ANNOUNCEMENT_THREAD,
  type Channel,
  channelSchema,
  describeChannel,
  holdsThreads,
  isThread,
  kindOf,
  PUBLIC_THREAD,
} from "./channel";
import { checkChannel } from "./check-channel";
import { describeMessage, getMessage, messagePath } from "./message";
import { mentions } from "./send-message";

const threadsSchema = z.object({
  threads: z.array(channelSchema),
  has_more: z.boolean().default(false),
});

const threadRow = (thread: Channel) => ({
  id: thread.id,
  name: thread.name,
  type: kindOf(thread),
  channelId: thread.parent_id,
  isArchived: thread.thread_metadata?.archived ?? false,
  isLocked: thread.thread_metadata?.locked ?? false,
  /** When it was archived or opened last. */
  archiveChangedAt: thread.thread_metadata?.archive_timestamp ?? null,
  messageCount: thread.message_count ?? null,
});

interface Asked {
  channelId?: string | undefined;
  archived: boolean;
  limit: number;
  before?: string | undefined;
}

export async function listThreads(
  context: DiscordContext,
  { channelId, archived, limit, before }: Asked,
) {
  const { client, guildId } = context;
  if (channelId) await checkChannel(context, channelId);
  if (!archived) {
    // Discord sends the open ones of the whole server at once.
    const { threads } = await client.get(
      `/guilds/${pathPart(guildId)}/threads/active`,
      threadsSchema,
    );
    const found = threads.filter(
      ({ parent_id }) => !channelId || parent_id === channelId,
    );
    return {
      threads: found.slice(0, limit).map(threadRow),
      hasMore: found.length > limit,
    };
  }
  if (!channelId) {
    throw new ToolError(
      "invalid_input",
      "Discord lists archived threads for one channel at a time. Send a channelId.",
    );
  }
  const query = new URLSearchParams({
    limit: String(limit),
    ...(before && { before }),
  });
  const { threads, has_more } = await client.get(
    `/channels/${pathPart(channelId)}/threads/archived/public?${query}`,
    threadsSchema,
  );
  return { threads: threads.map(threadRow), hasMore: has_more };
}

interface NewThread {
  channelId: string;
  name: string;
  messageId?: string | undefined;
  text?: string | undefined;
}

export async function planThread(
  context: DiscordContext,
  { channelId, name, messageId, text }: NewThread,
): Promise<Plan> {
  const { client } = context;
  const channel = await checkChannel(context, channelId);
  const place = await describeChannel(context, channel);
  const isForum = holdsThreads(channel);
  if (isThread(channel)) {
    throw new ToolError(
      "invalid_input",
      "A thread can't have its own threads.",
    );
  }
  if (isForum && (messageId || !text)) {
    throw new ToolError(
      "invalid_input",
      `${place} is a forum, where every thread starts with a message of its own. Send a text and no messageId.`,
    );
  }
  if (!isForum && text) {
    throw new ToolError(
      "invalid_input",
      "Only a thread in a forum starts with a text. Make this one without it, then send the text to the thread with discord_send_message.",
    );
  }
  const message =
    messageId && (await getMessage(context, channelId, messageId));
  const create = (path: string, body: object, needs: string) =>
    client.change(path, { body, needs }, channelSchema);
  const request = () => {
    if (messageId) {
      const path = `${messagePath(channelId, messageId)}/threads`;
      return create(path, { name }, "Create Public Threads");
    }
    const path = `/channels/${pathPart(channelId)}/threads`;
    if (isForum) {
      const message = { content: text, allowed_mentions: mentions(false) };
      return create(path, { name, message }, "Send Messages");
    }
    const type =
      channel.type === ANNOUNCEMENT ? ANNOUNCEMENT_THREAD : PUBLIC_THREAD;
    return create(path, { name, type }, "Create Public Threads");
  };
  return {
    description: message
      ? `Would start a thread for everyone in ${place}, from this message:\n${describeMessage(message)}`
      : `Would start a thread for everyone in ${place}.`,
    apply: async () => threadRow(await request()),
  };
}

interface ThreadChanges {
  threadId: string;
  name?: string | undefined;
  archived?: boolean | undefined;
  locked?: boolean | undefined;
}

export async function planThreadUpdate(
  context: DiscordContext,
  { threadId, name, archived, locked }: ThreadChanges,
): Promise<Plan> {
  const thread = await checkChannel(context, threadId);
  if (!isThread(thread)) {
    throw new ToolError(
      "invalid_input",
      `#${thread.name} is a channel, not a thread. Use discord_update_channel for it.`,
    );
  }
  const now = threadRow(thread);
  const changes = [
    ...(name !== undefined && name !== now.name
      ? [`its name from "${now.name}" to "${name}"`]
      : []),
    ...(archived !== undefined && archived !== now.isArchived
      ? [archived ? "it gets archived" : "it opens again"]
      : []),
    ...(locked !== undefined && locked !== now.isLocked
      ? [
          locked
            ? "it gets locked, so only moderators can open it again"
            : "it gets unlocked",
        ]
      : []),
  ];
  if (changes.length === 0) {
    throw new ToolError("invalid_input", "The thread is already like that.");
  }
  const place = await describeChannel(context, thread);
  return {
    description: `Would change ${place}: ${changes.join("; ")}.`,
    async apply() {
      const updated = await context.client.change(
        `/channels/${pathPart(threadId)}`,
        {
          method: "PATCH",
          body: { name, archived, locked },
          needs: "Manage Threads",
        },
        channelSchema,
      );
      return threadRow(updated);
    },
  };
}
