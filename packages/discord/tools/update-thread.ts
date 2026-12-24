import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planThreadUpdate } from "../operations/threads";
import { channelName, threadId } from "./inputs";

export const updateThreadTool = definePreviewedTool({
  name: "discord_update_thread",
  description:
    "Rename a Discord thread, archive or open it, lock or unlock it. Leaves alone what you don't send. Without confirm: true, it shows what would change.",
  effect: "destructive",
  careful: "Others see it",
  input: z
    .strictObject({
      threadId,
      name: channelName.optional().describe("The new name."),
      archived: z
        .boolean()
        .optional()
        .describe("true archives it, false opens it again."),
      locked: z
        .boolean()
        .optional()
        .describe("Whether only moderators can open it once it's archived."),
    })
    .refine(
      ({ name, archived, locked }) =>
        [name, archived, locked].some((value) => value !== undefined),
      "Nothing to change. Send a name, archived or locked.",
    ),
  action: ({ threadId }) => `change thread ${threadId}`,
  ...planned(planThreadUpdate),
});
