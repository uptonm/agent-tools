import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GoogleServers } from "./client";

const addresses = z.array(z.string()).default([]);

const mailSchema = z.looseObject({
  id: z.string(),
  threadId: z.string().optional(),
  subject: z.string().default(""),
  sender: z.string().default(""),
  toRecipients: addresses,
  ccRecipients: addresses,
  bccRecipients: addresses,
  date: z.string().optional(),
  snippet: z.string().optional(),
  plaintextBody: z.string().optional(),
  labelIds: z.array(z.string()).default([]),
  attachments: z
    .array(z.looseObject({ filename: z.string().default("(no name)") }))
    .default([]),
  viewUrl: z.string().optional(),
});
export type Mail = z.output<typeof mailSchema>;

const threadSchema = z.looseObject({
  id: z.string(),
  messageCount: z.number().optional(),
  messages: z.array(mailSchema).default([]),
});

/** How much of a mail to get. Attachments are only ever named. */
export type MailFormat =
  "PLAIN_TEXT" | "FULL_CONTENT" | "MINIMAL" | "METADATA_ONLY" | "RAW";

export const readMail = (
  google: GoogleServers,
  messageId: string,
  messageFormat: MailFormat = "PLAIN_TEXT",
): Promise<Mail> =>
  google.read("gmail", "get_message", { messageId, messageFormat }, mailSchema);

export const readThread = (
  google: GoogleServers,
  threadId: string,
  messageFormat: MailFormat = "PLAIN_TEXT",
) =>
  google.read("gmail", "get_thread", { threadId, messageFormat }, threadSchema);

/** A draft's own ID, next to that of the message in it. */
export const readDraft = (
  google: GoogleServers,
  draftId: string,
  messageFormat: MailFormat = "PLAIN_TEXT",
): Promise<Mail> =>
  google.read("gmail", "get_draft", { draftId, messageFormat }, mailSchema);

/**
 * Whether a draft holds more than text. Google's servers don't name a draft's
 * attachments, but they only give the raw form of one without any.
 */
export async function hasAttachments(
  google: GoogleServers,
  draftId: string,
): Promise<boolean> {
  try {
    await readDraft(google, draftId, "RAW");
    return false;
  } catch (error) {
    if (error instanceof ToolError && error.code === "invalid_input") {
      return true;
    }
    throw error;
  }
}

/** The most conversations Google lists on one page. */
export const MAX_THREADS = 50;

const omittedSchema = z
  .object({
    omittedReasonCounts: z
      .array(
        z.object({
          omittedCount: z.number().default(0),
          reason: z.string().default("UNKNOWN"),
        }),
      )
      .default([]),
  })
  .default({ omittedReasonCounts: [] })
  // Such as mail that seems to give orders to agents. It must not look as if it weren't there.
  .transform(({ omittedReasonCounts }) =>
    omittedReasonCounts.length === 0
      ? undefined
      : `Google left out some that match: ${omittedReasonCounts.map(({ omittedCount, reason }) => `${omittedCount} for ${reason}`).join(", ")}. They can be seen in Gmail.`,
  );

const searchSchema = z.object({
  threads: z.array(threadSchema).default([]),
  nextPageToken: z.string().optional(),
  omittedContent: omittedSchema,
});

export const searchThreads = (
  google: GoogleServers,
  search: {
    query?: string | undefined;
    pageSize: number;
    pageToken?: string | undefined;
    includeTrash?: boolean | undefined;
    view?:
      | "THREAD_VIEW_IDS_ONLY"
      | "THREAD_VIEW_METADATA_ONLY"
      | "THREAD_VIEW_MINIMAL";
  },
) => google.read("gmail", "search_threads", search, searchSchema);

/** The addresses that the owner sent mail from lately, the most used first. */
export async function ownAddresses(google: GoogleServers): Promise<string[]> {
  const { threads } = await searchThreads(google, {
    query: "in:sent",
    pageSize: MAX_THREADS,
    view: "THREAD_VIEW_METADATA_ONLY",
  });
  const counts = new Map<string, number>();
  for (const { sender, labelIds } of threads.flatMap(
    ({ messages }) => messages,
  )) {
    if (!labelIds.includes("SENT") || !sender) continue;
    const address = addressIn(sender);
    counts.set(address, (counts.get(address) ?? 0) + 1);
  }
  return [...counts].sort(([, a], [, b]) => b - a).map(([address]) => address);
}

/** `Ann <ann@example.com>` and `ann@example.com` are the same. */
export const addressIn = (text: string) =>
  (text.match(/<([^<>]+)>\s*$/)?.[1] ?? text).trim().toLowerCase();

/** What the owner writes, in the names of Google's tools. */
export interface NewMail {
  readonly to?: readonly string[] | undefined;
  readonly cc?: readonly string[] | undefined;
  readonly bcc?: readonly string[] | undefined;
  readonly subject?: string | undefined;
  readonly body?: string | undefined;
  readonly attachments?: readonly Attachment[] | undefined;
}

export interface Attachment {
  readonly filename: string;
  readonly mimeType: string;
  /** In base64. */
  readonly content: string;
}

const sentSchema = z.object({
  id: z.string(),
  threadId: z.string().optional(),
  viewUrl: z.string().optional(),
});

/** Where to find what a tool made. */
const place = ({ id, threadId, viewUrl }: z.output<typeof sentSchema>) => ({
  id,
  threadId,
  url: viewUrl,
});

export const createDraft = async (
  google: GoogleServers,
  mail: NewMail & { replyToMessageId?: string | undefined },
) =>
  place(await google.change("gmail", "create_draft", { ...mail }, sentSchema));

export const updateDraft = async (
  google: GoogleServers,
  draftId: string,
  mail: NewMail,
) =>
  place(
    await google.change(
      "gmail",
      "update_draft",
      { draftId, ...mail },
      sentSchema,
    ),
  );

/** With a draft's ID, Google takes everything else from the draft. */
export const sendMail = async (
  google: GoogleServers,
  mail: NewMail | { draftId: string },
) =>
  place(await google.change("gmail", "send_message", { ...mail }, sentSchema));

export const replyTo = async (
  google: GoogleServers,
  messageId: string,
  mail: NewMail,
) =>
  place(
    await google.change("gmail", "reply", { messageId, ...mail }, sentSchema),
  );

export const forwardMail = async (
  google: GoogleServers,
  messageId: string,
  { body, ...mail }: NewMail,
) =>
  place(
    await google.change(
      "gmail",
      "forward",
      { messageId, ...mail, forwardText: body },
      sentSchema,
    ),
  );

const draftsSchema = z.object({
  drafts: z.array(mailSchema).default([]),
  nextPageToken: z.string().optional(),
  omittedContent: omittedSchema,
});

export const listDrafts = (
  google: GoogleServers,
  search: { query?: string; pageSize: number; pageToken?: string | undefined },
) => google.read("gmail", "list_drafts", search, draftsSchema);

export const relabelMail = (
  google: GoogleServers,
  messageId: string,
  change: { addLabelIds: string[]; removeLabelIds: string[] },
) =>
  google.change(
    "gmail",
    "update_message_labels",
    { messageId, ...change },
    z.unknown(),
  );

export const moveMail = (
  google: GoogleServers,
  messageId: string,
  action: "trash" | "untrash",
) => google.change("gmail", `${action}_message`, { messageId }, z.unknown());
