import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { relabel } from "../../operations/gmail/change-messages";
import { findIds, selectionFrom } from "../../operations/gmail/select-messages";
import { list } from "../inputs";
import { ids, q } from "./inputs";
import { MAX_RELABELLED } from "./limits";

export const modifyMessagesTool = defineGoogleTool("gmail", {
  name: "google_gmail_modify_messages",
  description:
    "Archive, mark as read or relabel every Gmail message that a search or a list of IDs picks. Check with google_gmail_count_messages first. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: true,
  input: z
    .strictObject({
      q,
      ids,
      archive: z.boolean().default(false).describe("Take out of the inbox."),
      markRead: z.boolean().default(false).describe("Mark as read."),
      add: list().optional().describe("Label IDs to add, separated by commas."),
      remove: list()
        .optional()
        .describe("Label IDs to remove, separated by commas."),
    })
    .refine(
      ({ archive, markRead, add, remove }) =>
        archive || markRead || add || remove,
      "Nothing to change. Send archive, markRead, add or remove.",
    ),
  action: ({ q, ids }) =>
    q ? `change every message matching ${q}` : `change ${ids?.length} messages`,
  async run({ q, ids = [], archive, markRead, add = [], remove = [] }, client) {
    const selection = selectionFrom(q, ids);
    const found = await findIds(client, selection, MAX_RELABELLED);
    if (found.hasMore && found.ids.length < MAX_RELABELLED) {
      throw new ToolError(
        "upstream",
        "Gmail didn't list every message that matches, so nothing was changed. Try again, or narrow the search.",
      );
    }
    if (found.hasMore) {
      throw new ToolError(
        "invalid_input",
        `More than ${MAX_RELABELLED} messages match, so nothing was changed. Narrow the search, for example with older_than:1y.`,
      );
    }
    const removeLabelIds = new Set(remove);
    if (archive) removeLabelIds.add("INBOX");
    if (markRead) removeLabelIds.add("UNREAD");
    const change = { addLabelIds: add, removeLabelIds: [...removeLabelIds] };
    await relabel(client, found.ids, change);
    return { changed: found.ids.length, ...change };
  },
});
