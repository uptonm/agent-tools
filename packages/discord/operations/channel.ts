import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { DiscordContext } from "../connect";

/** By Discord's number: https://docs.discord.com/developers/resources/channel#channel-object-channel-types */
const KINDS: Record<number, string> = {
  0: "text",
  2: "voice",
  4: "category",
  5: "announcement",
  10: "thread",
  11: "thread",
  12: "private thread",
  13: "stage",
  15: "forum",
  16: "media",
};
export const TEXT = 0;
export const CATEGORY = 4;
export const ANNOUNCEMENT = 5;
export const ANNOUNCEMENT_THREAD = 10;
export const PUBLIC_THREAD = 11;
/** Channels that only hold threads: a forum, and the same for pictures. */
const HOLDS_THREADS = [15, 16];

/** Threads are channels too, inside another one. */
export const channelSchema = z.object({
  id: z.string(),
  type: z.number(),
  name: z.string().nullish().default(null),
  topic: z.string().nullish().default(null),
  /** The category of a channel, or the channel of a thread. */
  parent_id: z.string().nullish().default(null),
  /** A direct message has none. */
  guild_id: z.string().optional(),
  thread_metadata: z
    .object({
      archived: z.boolean(),
      locked: z.boolean().default(false),
      archive_timestamp: z.string(),
    })
    .optional(),
  message_count: z.number().optional(),
});
export type Channel = z.output<typeof channelSchema>;

export const kindOf = ({ type }: Channel) => KINDS[type] ?? "other";
export const isThread = ({ type }: Channel) => type >= 10 && type <= 12;
export const holdsThreads = ({ type }: Channel) => HOLDS_THREADS.includes(type);

/** For a person: `#general`, or `the thread "Plans" in #general`. */
export async function describeChannel(
  { client }: DiscordContext,
  channel: Channel,
): Promise<string> {
  if (!isThread(channel)) return `#${channel.name}`;
  const thread = `the thread "${channel.name}"`;
  if (!channel.parent_id) return thread;
  const parent = await client
    .get(`/channels/${pathPart(channel.parent_id)}`, channelSchema)
    .catch((error) => {
      if (error instanceof ToolError && error.code === "not_found") return null;
      throw error;
    });
  return parent ? `${thread} in #${parent.name}` : thread;
}
