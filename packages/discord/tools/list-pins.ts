import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { listPins } from "../operations/pins";
import { beforeTime, channelId, limit } from "./inputs";

export const listPinsTool = defineDiscordTool({
  name: "discord_list_pins",
  description:
    "Read the pinned messages of a Discord channel or thread, the latest pin first.",
  effect: "read",
  input: z.strictObject({
    channelId,
    limit: limit(50, 25),
    before: beforeTime.describe("Only pins older than this pinnedAt."),
  }),
  run: (input, context) => listPins(context, input),
});
