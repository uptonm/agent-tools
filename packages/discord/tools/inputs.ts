import { z } from "zod";

/** Discord's IDs are numbers too long for JavaScript, so they stay text. */
const id = () =>
  z
    .string()
    .trim()
    .regex(/^\d{17,20}$/, "Must be an ID of 17 to 20 digits.");

export const channelId = id().describe(
  "The ID of a channel, from discord_list_channels, or of a thread, from discord_list_threads.",
);

export const messageId = id().describe(
  "The message's ID, from discord_get_messages.",
);

export const threadId = id().describe(
  "The thread's ID, from discord_list_threads.",
);

export const beforeMessage = id()
  .optional()
  .describe("Only messages older than the one with this ID.");

export const text = z.string().trim().min(1).max(2000);

export const allowMassMentions = z
  .boolean()
  .default(false)
  .describe("Let @everyone, @here and role mentions notify people.");

export const channelName = z.string().trim().min(1).max(100);

export const topic = z.string().trim().max(1024);

export const emoji = z
  .string()
  .trim()
  .min(1)
  .max(100)
  // As it looks in a message: <:name:id>, or <a:name:id> when it moves.
  .transform((value) => value.replace(/^<a?:(\w+:\d+)>$/, "$1"))
  .describe(
    "An emoji, such as 👍. For one of the server's own: name:id, as discord_get_messages shows it.",
  );

export const limit = (most: number, byDefault: number) =>
  z
    .int()
    .min(1)
    .max(most)
    .default(byDefault)
    .describe("How many to return at most.");

export const beforeTime = z.iso.datetime({ offset: true }).optional();
