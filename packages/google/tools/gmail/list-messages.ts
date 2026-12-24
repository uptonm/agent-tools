import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import {
  listMessageSummaries,
  listMessages,
} from "../../operations/gmail/read-messages";
import { findMessages } from "../../operations/gmail/through-servers";
import { untrusted } from "../../untrusted";
import { labelIds, search, toSearch } from "./inputs";

/** Reading each message costs a request, and Gmail limits those per minute. */
const MAX_WITH_DETAILS = 100;

export const listMessagesTool = defineGoogleTool("gmail", {
  name: "google_gmail_list_messages",
  description:
    "Find Gmail messages. Returns IDs, or with details: true also who sent each one, its subject, date and snippet.",
  effect: "read",
  input: z
    .strictObject({
      ...search,
      labelIds,
      details: z
        .boolean()
        .default(false)
        .describe(
          `Add sender, subject, date and snippet. Up to ${MAX_WITH_DETAILS} messages at a time.`,
        ),
    })
    .refine(({ details, limit }) => !details || limit <= MAX_WITH_DETAILS, {
      path: ["limit"],
      message: `Can be ${MAX_WITH_DETAILS} at most with details.`,
    }),
  async run({ details, ...input }, client) {
    const list = details ? listMessageSummaries : listMessages;
    return untrusted(await list(client, toSearch(input)));
  },
  throughServers: {
    description:
      "Find Gmail messages, up to 50 conversations at a time. Returns IDs, or with details: true also who sent each one, its subject, date and snippet.",
    run: async ({ details, ...input }, servers) =>
      untrusted(await findMessages(servers, { ...toSearch(input), details })),
  },
});
