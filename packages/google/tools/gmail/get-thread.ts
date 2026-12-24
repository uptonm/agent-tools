import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { getThread, THREAD_FORMATS } from "../../operations/gmail/threads";
import { getThread as getThreadThroughServers } from "../../operations/gmail/through-servers";
import { untrusted } from "../../untrusted";
import { text } from "../inputs";

export const getThreadTool = defineGoogleTool("gmail", {
  name: "google_gmail_get_thread",
  description:
    "Read a Gmail conversation with all its messages. Text parts come decoded, in `text`.",
  effect: "read",
  input: z.strictObject({
    id: text().describe("The conversation's ID."),
    format: z
      .enum(THREAD_FORMATS)
      .default("full")
      .describe("metadata leaves out the bodies."),
  }),
  run: async ({ id, format }, client) =>
    untrusted(await getThread(client, id, format)),
  throughServers: {
    description: "Read a Gmail conversation with the text of all its messages.",
    run: async ({ id, format }, servers) =>
      untrusted(await getThreadThroughServers(servers, id, format)),
  },
});
