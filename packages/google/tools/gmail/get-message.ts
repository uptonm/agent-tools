import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import {
  getMessage,
  MESSAGE_FORMATS,
} from "../../operations/gmail/read-messages";
import { getMessage as getMessageThroughServers } from "../../operations/gmail/through-servers";
import { untrusted } from "../../untrusted";
import { text } from "../inputs";

export const getMessageTool = defineGoogleTool("gmail", {
  name: "google_gmail_get_message",
  description:
    "Read one Gmail message. Text parts come decoded, in `text`. Attachments are listed but not included.",
  effect: "read",
  input: z.strictObject({
    id: text().describe("The message's ID."),
    format: z
      .enum(MESSAGE_FORMATS)
      .default("full")
      .describe(
        "metadata leaves out the body. raw is the original, in base64.",
      ),
  }),
  run: async ({ id, format }, client) =>
    untrusted(await getMessage(client, id, format)),
  throughServers: {
    description:
      "Read one Gmail message, with its text. Attachments are listed but not included. raw only works for a message without attachments.",
    run: async ({ id, format }, servers) =>
      untrusted(await getMessageThroughServers(servers, id, format)),
  },
});
