import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { getDraft } from "../../operations/gmail/drafts";
import { MESSAGE_FORMATS } from "../../operations/gmail/read-messages";
import { getDraft as getDraftThroughServers } from "../../operations/gmail/through-servers";
import { untrusted } from "../../untrusted";
import { text } from "../inputs";

export const getDraftTool = defineGoogleTool("gmail", {
  name: "google_gmail_get_draft",
  description:
    "Read one Gmail draft. Text parts come decoded, in `text`. A reply can quote other people.",
  effect: "read",
  input: z.strictObject({
    id: text().describe("The draft's ID, which is not its message's ID."),
    format: z
      .enum(MESSAGE_FORMATS)
      .default("full")
      .describe(
        "metadata leaves out the body. raw is the original, in base64.",
      ),
  }),
  run: async ({ id, format }, client) =>
    untrusted(await getDraft(client, id, format)),
  throughServers: {
    description:
      "Read one Gmail draft, with its text. A reply can quote other people.",
    run: async ({ id, format }, servers) =>
      untrusted(await getDraftThroughServers(servers, id, format)),
  },
});
