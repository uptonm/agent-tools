import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { moveAll } from "../../operations/gmail/change-messages";
import { findIds, selectionFrom } from "../../operations/gmail/select-messages";
import { trashOne } from "../../operations/gmail/through-servers";
import { ids, q } from "./inputs";
import { MAX_MOVED } from "./limits";

export const trashMessagesTool = defineGoogleTool("gmail", {
  name: "google_gmail_trash_messages",
  description: `Move Gmail messages to Trash, where Gmail deletes them after 30 days. Up to ${MAX_MOVED} at a time: when hasMore is true, wait a minute and repeat. Check with google_gmail_count_messages first. Needs confirm: true.`,
  effect: "destructive",
  careful: "Deletes after 30 days",
  input: z.strictObject({ q, ids }),
  action: ({ q, ids }) =>
    q ? `trash every message matching ${q}` : `trash ${ids?.length} messages`,
  async run({ q, ids = [] }, client) {
    const selection = selectionFrom(q, ids);
    const found = await findIds(client, selection, MAX_MOVED);
    const { affected, failed } = await moveAll(client, found.ids, "trash");
    return { trashed: affected, failed, hasMore: found.hasMore };
  },
  throughServers: {
    description:
      "Move one Gmail message to Trash, where Gmail deletes it after 30 days. Takes one ID: q doesn't work here. Needs confirm: true.",
    run: ({ q, ids = [] }, servers) => trashOne(servers, selectionFrom(q, ids)),
  },
});
