import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planRemoving } from "../operations/reactions";
import { channelId, emoji, messageId } from "./inputs";

export const removeReactionTool = definePreviewedTool({
  name: "discord_remove_reaction",
  description:
    "Take back the bot's own reaction to a Discord message. Without confirm: true, it shows the message.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ channelId, messageId, emoji }),
  action: ({ channelId, messageId, emoji }) =>
    `take back the bot's ${emoji} from message ${messageId} in channel ${channelId}`,
  ...planned(planRemoving),
});
