import { z } from "zod";

/** Discord's IDs are numbers too long for JavaScript, so they stay text. */
export const channelId = z
  .string()
  .trim()
  .regex(/^\d{17,20}$/, "Must be an ID of 17 to 20 digits.")
  .describe("The channel's ID, from discord_list_channels.");
