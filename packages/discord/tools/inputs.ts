import { z } from "zod";

/** Discord's ids are numbers too long for JavaScript, so they stay text. */
export const discordId = () =>
  z
    .string()
    .trim()
    .regex(/^\d{17,20}$/, "Must be an ID of 17 to 20 digits.");

export const channelId = discordId().describe(
  "The channel's ID, from discord_list_channels.",
);
