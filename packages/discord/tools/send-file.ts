import { fileInput, planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../discord-tool";
import { planMessage } from "../operations/send-message";
import { allowMassMentions, channelId, text } from "./inputs";

export const sendFileTool = definePreviewedTool({
  name: "discord_send_file",
  description:
    "Send a file of up to 3 MB to a Discord channel or thread, with or without a text. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    channelId,
    file: fileInput().describe("The file."),
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[^/\\]+$/, "Must be a name, without a folder.")
      .describe(
        "What it's called in Discord, such as report.pdf. The ending decides how Discord shows it.",
      ),
    text: text.optional().describe("A message to go with it."),
    allowMassMentions,
  }),
  privateInputs: ["file", "text"],
  action: ({ channelId, fileName, allowMassMentions }) =>
    `send the file ${fileName} to channel ${channelId}${allowMassMentions ? ", in a way that can notify everyone" : ""}`,
  ...planned(
    (
      context,
      {
        file,
        fileName,
        ...message
      }: {
        file: string;
        fileName: string;
        channelId: string;
        text?: string | undefined;
        allowMassMentions: boolean;
      },
    ) =>
      planMessage(context, {
        ...message,
        file: { name: fileName, base64: file },
      }),
  ),
});
