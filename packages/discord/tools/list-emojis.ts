import { z } from "zod";
import { defineDiscordTool } from "../discord-tool";
import { listEmojis } from "../operations/emojis";

export const listEmojisTool = defineDiscordTool({
  name: "discord_list_emojis",
  description:
    "List the connected Discord server's own emoji, as a reaction takes them and as a message does.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, context) => listEmojis(context),
});
