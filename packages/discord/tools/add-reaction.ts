import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planAdding } from "../operations/reactions";
import { channelId, emoji, messageId } from "./inputs";

export const addReactionTool = definePreviewedTool({
  name: "discord_add_reaction",
  description:
    "React to a Discord message with an emoji, as the bot. Without confirm: true, it shows the message.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({ channelId, messageId, emoji }),
  action: ({ channelId, messageId, emoji }) =>
    `react with ${emoji} to message ${messageId} in channel ${channelId}`,
  ...planned(planAdding),
});
