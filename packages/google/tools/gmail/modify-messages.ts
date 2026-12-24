import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { relabel } from "../../operations/gmail/change-messages";
import { findIds, selectionFrom } from "../../operations/gmail/select-messages";
import {
  MOST_RELABELLED,
  relabelEach,
} from "../../operations/gmail/through-servers";
import { list } from "../inputs";
import { ids, q } from "./inputs";
import { MAX_RELABELLED } from "./limits";

function changeFrom(input: {
  archive: boolean;
  markRead: boolean;
  add?: string[];
  remove?: string[];
}) {
  const removeLabelIds = new Set(input.remove);
  if (input.archive) removeLabelIds.add("INBOX");
  if (input.markRead) removeLabelIds.add("UNREAD");
  return {
    addLabelIds: input.add ?? [],
    removeLabelIds: [...removeLabelIds],
  };
}

export const modifyMessagesTool = defineGoogleTool("gmail", {
  name: "google_gmail_modify_messages",
  description:
    "Archive, mark as read or relabel every Gmail message that a search or a list of IDs picks. Check with google_gmail_count_messages first. Needs confirm: true.",
  effect: "destructive",
  careful: "Many mails at once",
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
  async run({ q, ids = [], ...input }, client) {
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
    const change = changeFrom(input);
    await relabel(client, found.ids, change);
    return { changed: found.ids.length, ...change };
  },
  throughServers: {
    description: `Archive, mark as read or relabel up to ${MOST_RELABELLED} Gmail messages by their IDs. Find them with google_gmail_list_messages first: q doesn't work here. Needs confirm: true.`,
    run: ({ q, ids = [], ...input }, servers) =>
      relabelEach(servers, selectionFrom(q, ids), changeFrom(input)),
  },
});
