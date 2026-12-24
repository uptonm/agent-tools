import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planChannel } from "../operations/change-channel";
import { channelName, topic } from "./inputs";

export const createChannelTool = definePreviewedTool({
  name: "discord_create_channel",
  description:
    "Create a text channel in the connected Discord server. Needs confirm: true.",
  effect: "write",
  careful: "Others see it",
  input: z.strictObject({
    name: channelName.describe(
      "What it's called. Discord makes it lowercase, with dashes for spaces.",
    ),
    topic: topic.optional().describe("What it's for, shown at its top."),
    category: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "The category to put it in: its ID or exact name, from discord_list_channels.",
      ),
  }),
  action: ({ name }) => `create the channel #${name}`,
  ...planned(planChannel),
});
