import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import {
  createFilter,
  deleteFilter,
  listFilters,
} from "../../operations/gmail/filters";
import {
  createFilter as createFilterThroughServers,
  listFilters as listFiltersThroughServers,
} from "../../servers/mail-settings";
import { list, text } from "../inputs";

/** The same in Gmail's API and on Google's servers. */
function filterFrom({
  hasAttachment,
  add,
  archive,
  markRead,
  ...criteria
}: {
  from?: string;
  to?: string;
  subject?: string;
  query?: string;
  hasAttachment: boolean;
  add?: string[];
  archive: boolean;
  markRead: boolean;
}) {
  const removed = [archive && "INBOX", markRead && "UNREAD"];
  return {
    criteria: { ...criteria, ...(hasAttachment && { hasAttachment }) },
    action: {
      addLabelIds: add,
      removeLabelIds: removed.filter((label) => label !== false),
    },
  };
}

export const listFiltersTool = defineGoogleTool("gmail", {
  name: "google_gmail_list_filters",
  description: "List the Gmail filters that sort new mail.",
  effect: "read",
  input: z.strictObject({}),
  run: (_, client) => listFilters(client),
  throughServers: { run: (_, servers) => listFiltersThroughServers(servers) },
});

export const createFilterTool = defineGoogleTool("gmailSettings", {
  name: "google_gmail_create_filter",
  description:
    "Create a Gmail filter that labels, archives or marks as read new mail. With add: TRASH it throws that mail away. Mail that is already there stays as it is. Needs confirm: true.",
  effect: "destructive",
  careful: "Can throw mail away",
  input: z
    .strictObject({
      from: text().optional().describe("The sender: an address or a domain."),
      to: text().optional().describe("The recipient."),
      subject: text().optional().describe("Text in the subject."),
      query: text().optional().describe("Any Gmail search."),
      hasAttachment: z
        .boolean()
        .default(false)
        .describe("Only mail with an attachment."),
      add: list().optional().describe("Label IDs to add, separated by commas."),
      archive: z.boolean().default(false).describe("Skip the inbox."),
      markRead: z.boolean().default(false).describe("Mark as read."),
    })
    .refine(
      ({ from, to, subject, query, hasAttachment }) =>
        from || to || subject || query || hasAttachment,
      "Say which mail: send from, to, subject, query or hasAttachment.",
    )
    .refine(
      ({ add, archive, markRead }) => add || archive || markRead,
      "Say what to do with it: send add, archive or markRead.",
    ),
  action: () => "create a filter for new mail",
  run: (input, client) => createFilter(client, filterFrom(input)),
  throughServers: {
    run: (input, servers) =>
      createFilterThroughServers(servers, filterFrom(input)),
  },
});

export const deleteFilterTool = defineGoogleTool("gmailSettings", {
  name: "google_gmail_delete_filter",
  description:
    "Delete a Gmail filter for good. Mail it already sorted stays as it is. Needs confirm: true.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ id: text().describe("The filter's ID.") }),
  action: ({ id }) => `delete filter ${id}`,
  async run({ id }, client) {
    await deleteFilter(client, id);
    return { deleted: true, id };
  },
  throughServers: undefined,
});
