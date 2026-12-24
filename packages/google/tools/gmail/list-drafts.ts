import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { listDraftSummaries, listDrafts } from "../../operations/gmail/drafts";
import { findDrafts } from "../../operations/gmail/through-servers";
import { untrusted } from "../../untrusted";
import { details, fewWithDetails, search, toSearch } from "./inputs";

export const listDraftsTool = defineGoogleTool("gmail", {
  name: "google_gmail_list_drafts",
  description:
    "Find Gmail drafts. Returns IDs, or with details: true also who each one is for, its subject, date and snippet.",
  effect: "read",
  input: z
    .strictObject({
      ...search,
      details: details("recipient, subject, date and snippet"),
    })
    .refine(...fewWithDetails),
  async run({ details, ...input }, client) {
    const list = details ? listDraftSummaries : listDrafts;
    return untrusted(await list(client, toSearch(input)));
  },
  throughServers: {
    description:
      "Find Gmail drafts, up to 50 at a time. Returns IDs, or with details: true also who each one is for, its subject, date and snippet.",
    run: async ({ details, ...input }, servers) =>
      untrusted(await findDrafts(servers, { ...toSearch(input), details })),
  },
});
