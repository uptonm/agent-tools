import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { moveAll } from "../../operations/gmail/change-messages";
import { findIds, selectionFrom } from "../../operations/gmail/select-messages";
import { ids, q } from "./inputs";
import { MAX_MOVED } from "./limits";

export const untrashMessagesTool = defineGoogleTool("gmail", {
  name: "google_gmail_untrash_messages",
  description: `Take Gmail messages out of Trash. They don't return to the inbox: add the INBOX label for that. A search only looks in Trash. Up to ${MAX_MOVED} at a time: when hasMore is true, wait a minute and repeat. Needs confirm: true.`,
  effect: "destructive",
  alwaysAsks: true,
  input: z.strictObject({ q, ids }),
  action: ({ q, ids }) =>
    q
      ? `restore every trashed message matching ${q}`
      : `restore ${ids?.length} messages`,
  async run({ q, ids = [] }, client) {
    const selection = selectionFrom(q, ids, { inTrash: true });
    const found = await findIds(client, selection, MAX_MOVED);
    const { affected, failed } = await moveAll(client, found.ids, "untrash");
    return { restored: affected, failed, hasMore: found.hasMore };
  },
});
