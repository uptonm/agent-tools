import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planChannelUpdate } from "../operations/change-channel";
import { channelId, channelName, topic } from "./inputs";

export const updateChannelTool = definePreviewedTool({
  name: "discord_update_channel",
  description:
    "Change the name or topic of a Discord channel. Leaves alone what you don't send. Without confirm: true, it shows both as they are and as they would be.",
  effect: "destructive",
  careful: "Others see it",
  input: z
    .strictObject({
      channelId: channelId.describe(
        "The channel's ID, from discord_list_channels.",
      ),
      name: channelName.optional().describe("The new name."),
      topic: topic.optional().describe("The new topic. Empty removes it."),
    })
    .refine(
      ({ name, topic }) => name !== undefined || topic !== undefined,
      "Nothing to change. Send a name or a topic.",
    ),
  action: ({ channelId }) => `change channel ${channelId}`,
  ...planned(planChannelUpdate),
});
