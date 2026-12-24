import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { listDrafts } from "../../operations/gmail/drafts";
import { findDrafts } from "../../operations/gmail/through-servers";
import { search, toSearch } from "./inputs";

export const listDraftsTool = defineGoogleTool("gmail", {
  name: "google_gmail_list_drafts",
  description: "Find Gmail drafts. Returns IDs.",
  effect: "read",
  input: z.strictObject(search),
  run: (input, client) => listDrafts(client, toSearch(input)),
  throughServers: {
    description: "Find Gmail drafts, up to 50 at a time. Returns IDs.",
    run: (input, servers) => findDrafts(servers, toSearch(input)),
  },
});
