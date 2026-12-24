import { ToolError } from "@agent-tools/internal";
import { concurrently } from "../../concurrently";
import type { GoogleServers } from "../../servers/client";
import {
  addressIn,
  listDrafts,
  MAX_THREADS,
  type Mail,
  type MailFormat,
  moveMail,
  ownAddresses,
  readDraft,
  readMail,
  readThread,
  relabelMail,
  searchThreads,
} from "../../servers/mail";
import { listLabels } from "../../servers/mail-settings";
import type { LabelChange } from "./change-messages";
import type { MessageFormat, Search } from "./read-messages";
import type { Selection } from "./select-messages";

/**
 * What the earlier Gmail tools do once they go through Google's servers. Those
 * find conversations and not messages, and change one message at a time.
 */

/** Relabelling is one call each, and this many still fit in one of ours. */
export const MOST_RELABELLED = 100;
/** Counting looks through this many conversations. */
const MOST_COUNTED = 500;
const SAMPLE = 10;

/** Gmail's own labels, as its search calls them. */
const SEARCHES: Record<string, string> = {
  INBOX: "in:inbox",
  UNREAD: "is:unread",
  STARRED: "is:starred",
  IMPORTANT: "is:important",
  SENT: "in:sent",
  DRAFT: "in:drafts",
  SPAM: "in:spam",
  TRASH: "in:trash",
  CATEGORY_PERSONAL: "category:primary",
  CATEGORY_SOCIAL: "category:social",
  CATEGORY_PROMOTIONS: "category:promotions",
  CATEGORY_UPDATES: "category:updates",
  CATEGORY_FORUMS: "category:forums",
};

/** Google's servers only take a label's name, inside of a search. */
async function searchForLabels(google: GoogleServers, ids: readonly string[]) {
  const isOwn = (id: string) => SEARCHES[id] === undefined;
  const labels = ids.some(isOwn) ? await listLabels(google) : [];
  return ids.map((id) => {
    const known = SEARCHES[id];
    if (known) return known;
    const name = labels.find((label) => label.id === id)?.name;
    if (!name) throw new ToolError("not_found", `No label has the ID ${id}.`);
    // Gmail's search writes what's between words, and between nested labels, as dashes.
    return `label:${name.toLowerCase().replaceAll(/[\s/&]+/g, "-")}`;
  });
}

async function queryFor(
  google: GoogleServers,
  { q, labelIds = [], includeSpamTrash }: Omit<Search, "maxResults">,
): Promise<string | undefined> {
  const words = [
    q && (labelIds.length > 0 || includeSpamTrash) ? `(${q})` : q,
    ...(await searchForLabels(google, labelIds)),
    includeSpamTrash && "in:anywhere",
  ];
  return words.filter(Boolean).join(" ") || undefined;
}

const search = async (
  google: GoogleServers,
  { maxResults, pageToken, ...rest }: Search,
  view: NonNullable<Parameters<typeof searchThreads>[1]["view"]>,
) =>
  searchThreads(google, {
    query: await queryFor(google, rest),
    pageSize: Math.min(maxResults, MAX_THREADS),
    pageToken,
    includeTrash: rest.includeSpamTrash,
    view,
  });

/** What a list shows of a message. The names are those that Gmail's API led to. */
const summaryOf = (mail: Mail) => ({
  id: mail.id,
  threadId: mail.threadId,
  from: mail.sender,
  to: mail.toRecipients.join(", "),
  subject: mail.subject,
  date: mail.date,
  snippet: mail.snippet,
  labelIds: mail.labelIds,
});

export async function findMessages(
  google: GoogleServers,
  { details, ...wanted }: Search & { details: boolean },
) {
  const { threads, nextPageToken, omittedContent } = await search(
    google,
    wanted,
    // With less, Google leaves out the messages.
    details ? "THREAD_VIEW_MINIMAL" : "THREAD_VIEW_METADATA_ONLY",
  );
  return {
    messages: threads.flatMap(({ id: threadId, messages }) =>
      messages.map((mail) =>
        details ? { ...summaryOf(mail), threadId } : { id: mail.id, threadId },
      ),
    ),
    nextPageToken,
    note: "Google finds conversations. These are up to 5 messages of each one, so some may not match themselves.",
    omitted: omittedContent,
  };
}

export async function findThreads(google: GoogleServers, wanted: Search) {
  const { threads, nextPageToken, omittedContent } = await search(
    google,
    wanted,
    "THREAD_VIEW_MINIMAL",
  );
  return {
    threads: threads.map(({ id, messageCount, messages }) => ({
      id,
      messageCount,
      snippet: messages.at(-1)?.snippet,
    })),
    nextPageToken,
    omitted: omittedContent,
  };
}

export async function findDrafts(
  google: GoogleServers,
  { details, ...wanted }: Search & { details: boolean },
) {
  const { drafts, nextPageToken, omittedContent } = await listDrafts(google, {
    query: await queryFor(google, wanted),
    pageSize: Math.min(wanted.maxResults, MAX_THREADS),
    pageToken: wanted.pageToken,
  });
  return {
    drafts: drafts.map(({ id, messageId, ...mail }) => ({
      id,
      message: details
        ? { ...summaryOf({ ...mail, id }), id: messageId }
        : { id: messageId, threadId: mail.threadId },
    })),
    nextPageToken,
    omitted: omittedContent,
  };
}

const FORMATS: Record<MessageFormat, MailFormat> = {
  full: "PLAIN_TEXT",
  metadata: "MINIMAL",
  minimal: "METADATA_ONLY",
  raw: "RAW",
};

/** One message with its text, and with its attachments only by name. */
const contentOf = (mail: Mail) => ({
  ...summaryOf(mail),
  cc: mail.ccRecipients.join(", ") || undefined,
  bcc: mail.bccRecipients.join(", ") || undefined,
  text: mail.plaintextBody,
  raw: mail.raw,
  attachments: mail.attachments,
  url: mail.viewUrl,
});

export const getMessage = async (
  google: GoogleServers,
  id: string,
  format: MessageFormat,
) => contentOf(await readMail(google, id, FORMATS[format]));

export async function getThread(
  google: GoogleServers,
  id: string,
  format: Exclude<MessageFormat, "raw">,
) {
  const thread = await readThread(google, id, FORMATS[format]);
  return { id: thread.id, messages: thread.messages.map(contentOf) };
}

export async function getDraft(
  google: GoogleServers,
  id: string,
  format: MessageFormat,
) {
  const draft = await readDraft(google, id, FORMATS[format]);
  const { id: _, ...message } = contentOf(draft);
  return { id: draft.id, message: { id: draft.messageId, ...message } };
}

/** How many conversations a search finds, and the first few. */
export async function countThreads(
  google: GoogleServers,
  selection: Selection,
) {
  if ("ids" in selection) {
    const { ids } = selection;
    const sample = ids.slice(0, SAMPLE).map((id) => ({ id }));
    return { matched: ids.length, hasMore: false, sample };
  }
  const wanted = { ...selection, maxResults: MAX_THREADS };
  const sample = await findMessages(google, {
    ...wanted,
    maxResults: SAMPLE,
    details: true,
  });
  let count = 0;
  let pageToken: string | undefined;
  do {
    const page = await search(
      google,
      { ...wanted, pageToken },
      "THREAD_VIEW_IDS_ONLY",
    );
    count += page.threads.length;
    pageToken =
      page.nextPageToken === pageToken ? undefined : page.nextPageToken;
  } while (pageToken && count < MOST_COUNTED);
  return {
    matchedConversations: count,
    hasMore: pageToken !== undefined,
    sample: sample.messages
      .slice(0, SAMPLE)
      .map((mail) => ({ ...mail, snippet: undefined })),
    note: "Google counts conversations, and not the messages in them.",
    omitted: sample.omitted,
  };
}

const onlyIds = (selection: Selection, most: number): string[] => {
  if (!("ids" in selection)) {
    throw new ToolError(
      "invalid_input",
      "Google only changes messages by ID. Find them with google_gmail_list_messages first, then send ids.",
    );
  }
  if (selection.ids.length <= most) return selection.ids;
  throw new ToolError(
    "invalid_input",
    most === 1
      ? "Google only does this with one message at a time, so nothing was changed. Send one ID."
      : `Send ${most} IDs at most, because Google changes one message at a time. Nothing was changed.`,
  );
};

/** Changes one after the other, and says which didn't work. The first one stops everything, because then nothing has happened yet. */
async function changeEach(
  ids: readonly string[],
  change: (id: string) => Promise<unknown>,
) {
  const [first, ...rest] = ids;
  const failed: { id: string; error: string }[] = [];
  if (first !== undefined) await change(first);
  await concurrently(rest, async (id) => {
    try {
      await change(id);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      failed.push({ id, error: error.message });
    }
  });
  return { affected: ids.length - failed.length, failed };
}

export async function relabelEach(
  google: GoogleServers,
  selection: Selection,
  change: LabelChange,
) {
  const { affected, failed } = await changeEach(
    onlyIds(selection, MOST_RELABELLED),
    (id) => relabelMail(google, id, change),
  );
  return { changed: affected, ...change, ...(failed.length > 0 && { failed }) };
}

/** Google may want to ask the owner about each message in Trash, so there's one for each call. */
export async function trashOne(google: GoogleServers, selection: Selection) {
  const [id] = onlyIds(selection, 1);
  if (id) await moveMail(google, id, "trash");
  return { trashed: id ? 1 : 0, failed: [], hasMore: false };
}

export async function untrashEach(google: GoogleServers, selection: Selection) {
  const { affected, failed } = await changeEach(
    onlyIds(selection, MOST_RELABELLED),
    (id) => moveMail(google, id, "untrash"),
  );
  return { restored: affected, failed, hasMore: false };
}

/** Google's servers don't say whose mail it is, but sent mail does. */
export async function ownAddress(google: GoogleServers) {
  const [address] = await ownAddresses(google);
  if (address) return { emailAddress: addressIn(address) };
  throw new ToolError(
    "not_found",
    "Google only shows the address on mail that was sent, and there is none yet.",
  );
}
