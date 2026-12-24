import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { moveAll } from "../../operations/gmail/change-messages";
import { findIds, selectionFrom } from "../../operations/gmail/select-messages";
import {
  MOST_RELABELLED,
  untrashEach,
} from "../../operations/gmail/through-servers";
import { ids, q } from "./inputs";
import { MAX_MOVED } from "./limits";

export const untrashMessagesTool = defineGoogleTool("gmail", {
  name: "google_gmail_untrash_messages",
  description: `Take Gmail messages out of Trash. They don't return to the inbox: add the INBOX label for that. A search only looks in Trash. Up to ${MAX_MOVED} at a time: when hasMore is true, wait a minute and repeat. Needs confirm: true.`,
  effect: "destructive",
  careful: "Many mails at once",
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
  throughServers: {
    description: `Take up to ${MOST_RELABELLED} Gmail messages out of Trash by their IDs. They don't return to the inbox: add the INBOX label for that. Find them with google_gmail_list_messages and q: in:trash, because q doesn't work here. Needs confirm: true.`,
    run: ({ q, ids = [] }, servers) =>
      untrashEach(servers, selectionFrom(q, ids)),
  },
});
