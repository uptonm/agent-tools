import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { listThreads } from "../../operations/gmail/threads";
import { findThreads } from "../../operations/gmail/through-servers";
import { untrusted } from "../../untrusted";
import { labelIds, search, toSearch } from "./inputs";

export const listThreadsTool = defineGoogleTool("gmail", {
  name: "google_gmail_list_threads",
  description: "Find Gmail conversations. Returns IDs and snippets.",
  effect: "read",
  input: z.strictObject({ ...search, labelIds }),
  run: async (input, client) =>
    untrusted(await listThreads(client, toSearch(input))),
  throughServers: {
    description:
      "Find Gmail conversations, up to 50 at a time. Returns IDs and snippets.",
    run: async (input, servers) =>
      untrusted(await findThreads(servers, toSearch(input))),
  },
});
