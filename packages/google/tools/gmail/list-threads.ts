import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { listThreads } from "../../operations/gmail/threads";
import { untrusted } from "../../untrusted";
import { labelIds, search, toSearch } from "./inputs";

export const listThreadsTool = defineGoogleTool("gmail", {
  name: "google_gmail_list_threads",
  description: "Find Gmail conversations. Returns IDs and snippets.",
  effect: "read",
  input: z.strictObject({ ...search, labelIds }),
  run: async (input, client) =>
    untrusted(await listThreads(client, toSearch(input))),
});
