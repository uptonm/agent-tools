import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  calendars,
  events,
  type FakeMessage,
  files,
  filters,
  labels,
  messages,
  PDF,
} from "./fake-google-data.ts";
import { SCOPES, scopesOf } from "./fake-google-sign-in.ts";

/**
 * Stands in for Google's own servers for agents. Each call and each answer is
 * checked against what Google's servers say about their tools, saved in
 * `fake-google-tools.jsonl` on December 24, 2026. Refusals look like the real
 * ones, as far as those can be seen without a sign-in.
 */

interface Shape {
  type?: string;
  enum?: string[];
  items?: Shape;
  properties?: Record<string, Shape>;
  required?: string[];
}
interface FakeTool {
  server: string;
  name: string;
  input: Shape;
  /** Or the name of the tool with the same answer. */
  output?: Shape | string;
}

const TOOLS: FakeTool[] = readFileSync(
  new URL("./fake-google-tools.jsonl", import.meta.url),
  "utf8",
)
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));

const outputOf = ({ output }: FakeTool) =>
  typeof output === "string"
    ? (TOOLS.find(({ name }) => name === output)?.output as Shape)
    : output;

// biome-ignore lint/suspicious/noExplicitAny: checked against Google's own description first.
type Input = Record<string, any>;

/** What about a value isn't as Google describes it. */
function wrongIn(value: unknown, shape: Shape, at: string): string[] {
  if (value === undefined) return [];
  if (shape.enum) {
    return shape.enum.includes(value as string) ? [] : [`${at} is ${value}`];
  }
  if (shape.type === "array") {
    if (!Array.isArray(value)) return [`${at} isn't a list`];
    return value.flatMap((each, index) =>
      wrongIn(each, shape.items ?? {}, `${at}[${index}]`),
    );
  }
  if (shape.properties) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return [`${at} isn't an object`];
    }
    const known = shape.properties;
    const missing = (shape.required ?? []).filter(
      (name) => (value as Input)[name] === undefined,
    );
    return [
      ...missing.map((name) => `${at}.${name} is missing`),
      ...Object.entries(value).flatMap(([name, each]) =>
        known[name]
          ? wrongIn(each, known[name], `${at}.${name}`)
          : [`${at}.${name} is unknown`],
      ),
    ];
  }
  if (!shape.type || shape.type === "object") return [];
  const type = shape.type === "integer" ? "number" : shape.type;
  return typeof value === type ? [] : [`${at} isn't a ${shape.type}`];
}

/** What a test can look at and change. */
export const servers = {
  /** Every call that got as far as a tool, in order. */
  calls: [] as { tool: string; input: Input }[],
  /** What Google asks the owner about first: a tool, or anything in its input. */
  asks: new Set<string>(),
  /** Whether an answer comes as an event, which Google may do for any. */
  sendsEvents: false,
  /** Whether every page of a search for files names a next one, so that only an empty page is the end. */
  endsEmpty: false,
  /** What went wrong here and must never happen, such as a no being sent. */
  faults: [] as string[],
  reset() {
    servers.calls.length = 0;
    servers.faults.length = 0;
    servers.asks.clear();
    servers.sendsEvents = false;
    servers.endsEmpty = false;
  },
};

class Refusal extends Error {
  readonly code: number;
  constructor(message: string, code = 400) {
    super(message);
    this.code = code;
  }
}
const notFound = () => new Refusal("Requested entity was not found.", 404);

function find<Item extends { id: string }>(
  items: readonly Item[],
  id: string,
): Item {
  const found = items.find((each) => each.id === id);
  if (!found) throw notFound();
  return found;
}

/** One page. The token is the position of the first item. */
function page<Item>(items: readonly Item[], input: Input, most: number) {
  const size = Math.min(input.pageSize ?? 20, most);
  const start = Number(input.pageToken ?? 0);
  const end = start + size;
  return {
    items: items.slice(start, end),
    nextPageToken: end < items.length ? String(end) : undefined,
  };
}

// ---- Gmail

interface Mail extends FakeMessage {
  to?: string[];
  cc?: string[];
  bcc?: string[];
  files?: string[];
}

interface Draft {
  id: string;
  threadId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  files: string[];
}

export const drafts: Draft[] = [
  {
    id: "d1",
    threadId: "t1",
    to: ["stranger@example.com"],
    cc: [],
    bcc: ["boss@example.com"],
    subject: "Re: Grüße",
    body: "Maybe.",
    files: [],
  },
  {
    id: "d2",
    threadId: "t9",
    to: [],
    cc: [],
    bcc: [],
    subject: "",
    body: "Not finished",
    files: ["offer.pdf"],
  },
];

/** What was sent, so a test can look at it. */
export const sent: Mail[] = [];

const linkTo = (id: string) => `https://mail.google.com/mail/u/0/#all/${id}`;

const FORMATS: Record<string, string[]> = {
  METADATA_ONLY: [],
  MINIMAL: ["subject", "snippet"],
  PLAIN_TEXT: ["subject", "snippet", "plaintextBody", "attachments"],
  FULL_CONTENT: ["subject", "snippet", "plaintextBody", "attachments"],
};

function toMail(message: Mail, format = "PLAIN_TEXT") {
  const { id, threadId, labelIds, from, subject, body } = message;
  const attached = message.files ?? (id === "m1" ? ["invoice.pdf"] : []);
  if (format === "RAW" && attached.length > 0) {
    throw new Refusal("RAW is only supported for body-only messages.");
  }
  const more: Record<string, unknown> = {
    subject,
    snippet: body.slice(0, 40),
    plaintextBody: body,
    attachments: attached.map((filename) => ({
      id: "a1",
      filename,
      mimeType: "application/pdf",
    })),
    raw: Buffer.from(`Subject: ${subject}\r\n\r\n${body}`).toString("base64"),
  };
  const wanted = format === "RAW" ? ["raw"] : (FORMATS[format] ?? []);
  return {
    id,
    threadId,
    labelIds,
    sender: from,
    toRecipients: message.to ?? ["me@example.com"],
    ccRecipients: message.cc,
    bccRecipients: message.bcc,
    date: "2026-01-01T00:00:00Z",
    viewUrl: linkTo(id),
    ...Object.fromEntries(wanted.map((name) => [name, more[name]])),
  };
}

const VIEWS: Record<string, string> = {
  THREAD_VIEW_MINIMAL: "MINIMAL",
  THREAD_VIEW_METADATA_ONLY: "METADATA_ONLY",
};

/** The few parts of Gmail's search that the tests use. */
function searchMail({ query = "", includeTrash = false }: Input): Mail[] {
  const has = (term: string) =>
    query.split(/[\s()]+/).includes(term) as boolean;
  const from = query.match(/from:([^\s)]+)/)?.[1];
  const label = query.match(/label:([^\s)]+)/)?.[1];
  const labelId = labels.find(
    ({ name }) => name.toLowerCase().replaceAll(/[\s/&]+/g, "-") === label,
  )?.id;
  return [...messages, ...sent].filter(({ labelIds, from: sender }) => {
    const isTrashed = labelIds.includes("TRASH");
    if (has("in:trash") ? !isTrashed : isTrashed && !includeTrash) return false;
    if (has("in:sent") && !labelIds.includes("SENT")) return false;
    if (has("in:inbox") && !labelIds.includes("INBOX")) return false;
    if (has("is:unread") && !labelIds.includes("UNREAD")) return false;
    if (label && !(labelId && labelIds.includes(labelId))) return false;
    return !from || sender.includes(from);
  });
}

function send(mail: Partial<Mail> & { threadId?: string }) {
  const id = `sent${sent.length + 1}`;
  const { to = [], cc = [], bcc = [] } = mail;
  if ([...to, ...cc, ...bcc].length === 0) {
    throw new Refusal("Recipient address required");
  }
  const message: Mail = {
    id,
    threadId: id,
    labelIds: ["SENT"],
    from: "Me <me@example.com>",
    subject: "",
    body: "",
    files: [],
    ...mail,
  };
  sent.push(message);
  return { id, threadId: message.threadId, viewUrl: linkTo(id) };
}

const fileNames = ({ attachments = [] }: Input) =>
  attachments.map(({ filename }: Input) => filename);

const showDraft = (
  { id, files: attached, ...draft }: Draft,
  format?: string,
) => ({
  ...toMail(
    {
      ...draft,
      id: `m-${id}`,
      labelIds: ["DRAFT"],
      from: "me@example.com",
      files: attached,
    },
    format,
  ),
  id,
  messageId: `m-${id}`,
  // Google doesn't name the files of a draft.
  attachments: undefined,
});

function relabel(message: Mail, add: string[] = [], remove: string[] = []) {
  const unknown = [...add, ...remove].find(
    (label) => !labels.some(({ id }) => id === label),
  );
  if (unknown) throw new Refusal(`Invalid label: ${unknown}`);
  const kept = message.labelIds.filter((label) => !remove.includes(label));
  message.labelIds = [...new Set([...kept, ...add])];
}

const toLabel = ({ id, name, type }: (typeof labels)[number]) => ({
  labelId: id,
  name,
  labelType: type.toUpperCase(),
  messagesTotal: messages.filter(({ labelIds }) => labelIds.includes(id))
    .length,
});

const gmail: Record<string, (input: Input) => unknown> = {
  search_threads(input) {
    const found = searchMail(input);
    const ids = [...new Set(found.map(({ threadId }) => threadId))];
    const { items, nextPageToken } = page(ids, input, 50);
    const format = VIEWS[input.view ?? "THREAD_VIEW_MINIMAL"];
    const threads = items.map((id) => {
      const own = [...messages, ...sent].filter((m) => m.threadId === id);
      if (!format) return { id };
      const shown = own.slice(0, 5).map((mail) => toMail(mail, format));
      return { id, messageCount: own.length, messages: shown };
    });
    return {
      // Google leaves the list out when it's empty.
      ...(threads.length > 0 && { threads }),
      nextPageToken,
      ...(input.query?.includes("from:stranger") && {
        omittedContent: {
          omittedReasonCounts: [
            { omittedCount: 1, reason: "PROMPT_INJECTION_SUSPECTED" },
          ],
        },
      }),
    };
  },
  get_message: ({ messageId, messageFormat }) =>
    toMail(find([...messages, ...sent], messageId), messageFormat),
  get_thread({ threadId, messageFormat }) {
    const own = messages.filter((each) => each.threadId === threadId);
    if (own.length === 0) throw notFound();
    const shown = own.map((mail) => toMail(mail, messageFormat));
    return { id: threadId, messageCount: own.length, messages: shown };
  },
  list_drafts(input) {
    const { items, nextPageToken } = page(drafts, input, 50);
    const shown = items.map((draft) => showDraft(draft, "MINIMAL"));
    return { drafts: shown, nextPageToken };
  },
  get_draft: ({ draftId, messageFormat }) =>
    showDraft(find(drafts, draftId), messageFormat),
  create_draft({ to = [], cc = [], bcc = [], subject = "", body, ...input }) {
    const answers = input.replyToMessageId;
    const threadId = answers
      ? find(messages, answers).threadId
      : `t${drafts.length + 100}`;
    const id = `d${drafts.length + 1}`;
    const attached = fileNames(input);
    drafts.push({ id, threadId, to, cc, bcc, subject, body, files: attached });
    return { id, messageId: `m-${id}`, threadId, viewUrl: linkTo(id) };
  },
  update_draft({ draftId, attachments, ...change }) {
    const draft = find(drafts, draftId);
    Object.assign(draft, change, { files: fileNames({ attachments }) });
    const { id, threadId } = draft;
    return { id, threadId, viewUrl: linkTo(id) };
  },
  send_message({ draftId, ...input }) {
    if (!draftId) return send({ ...input, files: fileNames(input) });
    const draft = find(drafts, draftId);
    const { id: _, ...mail } = draft;
    const answer = send(mail);
    drafts.splice(drafts.indexOf(draft), 1);
    return answer;
  },
  reply({ messageId, body, to, cc, bcc, ...input }) {
    const { threadId, subject } = find([...messages, ...sent], messageId);
    const mail = { to, cc, bcc, body, threadId, subject: `Re: ${subject}` };
    return send({ ...mail, files: fileNames(input) });
  },
  forward({ messageId, forwardText = "", to, cc, bcc }) {
    const { subject, body } = find([...messages, ...sent], messageId);
    const text = `${forwardText}\n\n${body}`;
    return send({ to, cc, bcc, body: text, subject: `Fwd: ${subject}` });
  },
  list_labels: () => ({ labels: labels.map(toLabel) }),
  create_label({ displayName }) {
    if (labels.some(({ name }) => name === displayName)) {
      throw new Refusal("Label name exists or conflicts", 409);
    }
    const id = `Label_${labels.length}`;
    const label = { id, name: displayName, type: "user" };
    labels.push(label);
    return toLabel(label);
  },
  list_filters(input) {
    const { items, nextPageToken } = page(filters, input, 50);
    return { filters: items, nextPageToken };
  },
  create_filter({ criteria, action }) {
    const filter = { id: `f${filters.length + 1}`, criteria, action };
    filters.push(filter);
    return filter;
  },
  update_message_labels({ messageId, addLabelIds, removeLabelIds }) {
    const message = find(messages, messageId);
    relabel(message, addLabelIds, removeLabelIds);
    return { messageId, labelIds: message.labelIds };
  },
  trash_message({ messageId }) {
    const message = find(messages, messageId);
    message.labelIds = ["TRASH"];
    return {};
  },
  untrash_message({ messageId }) {
    const message = find(messages, messageId);
    message.labelIds = message.labelIds.filter((label) => label !== "TRASH");
    return {};
  },
};

// ---- Calendar

/** Google's servers don't take `primary`: the main one is the one that isn't named. */
function calendarOf(id: string | undefined) {
  const found = calendars.find((each) => (id ? each.id === id : each.primary));
  if (!found) throw notFound();
  return found;
}
const eventsOn = (id: string | undefined): Input[] => {
  const calendar = calendarOf(id);
  events[calendar.id] ??= [];
  return events[calendar.id] as Input[];
};
const eventOn = (calendarId: string | undefined, eventId: string) =>
  find(eventsOn(calendarId) as { id: string }[], eventId) as Input;

const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
function checkLocal(...times: (string | undefined)[]) {
  for (const time of times) {
    if (time && !LOCAL_TIME.test(time)) {
      servers.faults.push(`${time} isn't a local time`);
    }
  }
}

const timesFrom = ({ startTime, endTime, allDay, timeZone }: Input) => {
  checkLocal(startTime, endTime);
  const at = (time: string) =>
    allDay ? { date: time.slice(0, 10) } : { dateTime: time, timeZone };
  return {
    ...(startTime && { start: at(startTime) }),
    ...(endTime && { end: at(endTime) }),
  };
};

const toGuest = ({ email }: Input) => ({
  email,
  ...(email === "me@example.com" && { self: true }),
});

const TEXTS = ["summary", "description", "location"];
const textsFrom = (input: Input) =>
  Object.fromEntries(
    TEXTS.flatMap((name) => (input[name] ? [[name, input[name]]] : [])),
  );

const calendar: Record<string, (input: Input) => unknown> = {
  list_calendars(input) {
    const listed = calendars.filter(({ hidden }) => !hidden);
    const { items, nextPageToken } = page(listed, input, 250);
    const shown = items.map(({ id, summary, timeZone }) => ({
      id,
      summary,
      timeZone,
    }));
    return { calendars: shown, nextPageToken };
  },
  list_events(input) {
    const { summary, timeZone, accessRole } = calendarOf(input.calendarId);
    checkLocal(input.startTime, input.endTime);
    const words = input.fullText?.toLowerCase();
    const own = eventsOn(input.calendarId).filter(
      (event) => !words || String(event.summary).toLowerCase().includes(words),
    );
    const { items, nextPageToken } = page(own, input, 250);
    return { summary, timeZone, accessRole, events: items, nextPageToken };
  },
  get_event: ({ calendarId, eventId }) => eventOn(calendarId, eventId),
  create_event(input) {
    const id = `event${eventsOn(input.calendarId).length + 1}`;
    const event = {
      id,
      ...textsFrom(input),
      ...timesFrom(input),
      ...(input.recurrenceData && { recurrence: input.recurrenceData }),
      ...(input.attendees && { attendees: input.attendees.map(toGuest) }),
      htmlLink: `https://calendar.google.com/event?eid=${id}`,
    };
    eventsOn(input.calendarId).push(event);
    return event;
  },
  update_event(input) {
    const event = eventOn(input.calendarId, input.eventId);
    Object.assign(event, textsFrom(input), timesFrom(input));
    const removed: string[] = input.removedAttendeeEmails ?? [];
    event.attendees = [
      ...(event.attendees ?? []),
      ...(input.addedAttendees ?? []),
    ].filter(({ email }: Input) => !removed.includes(email));
    return event;
  },
  delete_event({ calendarId, eventId }) {
    const event = eventOn(calendarId, eventId);
    const all = eventsOn(calendarId);
    all.splice(all.indexOf(event), 1);
    return {};
  },
  respond_to_event({ calendarId, eventId, responseStatus, responseComment }) {
    const event = eventOn(calendarId, eventId);
    const me = event.attendees?.find(({ self }: Input) => self);
    if (!me) throw new Refusal("The user isn't invited to this event.");
    Object.assign(me, { responseStatus, comment: responseComment });
    return event;
  },
};

// ---- Drive, Docs and Sheets

interface FakeFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  parentId?: string;
  driveId?: string;
  webViewLink: string;
  trashed?: boolean;
}

/** Those of the APIs' stand-in, and what only the tests for these servers need. */
export const allFiles: FakeFile[] = [
  ...files,
  ...[
    {
      id: "file-id-of-shared-folder",
      name: "Team",
      mimeType: "application/vnd.google-apps.folder",
    },
    {
      id: "file-id-of-the-document",
      name: "Notes",
      mimeType: "application/vnd.google-apps.document",
      parentId: "file-id-of-the-folder",
    },
    {
      id: "file-id-of-recipes-in-family",
      name: "Recipes",
      mimeType: "application/vnd.google-apps.folder",
      parentId: "0AFakeSharedDrive01",
      driveId: "0AFakeSharedDrive01",
    },
  ].map((file) => ({
    ...file,
    webViewLink: `https://drive.google.com/open?id=${file.id}`,
  })),
];

const OWNER = { type: "user", role: "owner", emailAddress: "me@example.com" };
export const access: Record<string, Input[]> = {
  "file-id-of-shared-folder": [
    { type: "user", role: "writer", emailAddress: "ann@example.com" },
  ],
};

/** The files that Google doesn't say anything about when it's asked who can open them. */
export const unsaid = new Set<string>();

export const paragraphs = ["Hello Ann.\n", "Ann says hello to Ann.\n"];

export const sheet: (string | number)[][] = [
  ["Item", "Price"],
  ["Tea", 3],
];

export const sharedDrives = [
  { id: "0AFakeSharedDrive01", name: "Family", hidden: false },
  { id: "0AFakeSharedDrive02", name: "Old projects", hidden: true },
];

const toFile = (file: FakeFile) => ({
  id: file.id,
  title: file.name,
  mimeType: file.mimeType,
  fileSize: file.size,
  parentId: file.parentId,
  sharedDriveId: file.driveId,
  owner: "me@example.com",
  trashed: file.trashed,
  viewUrl: file.webViewLink,
});

function addFile(name: string, mimeType: string, parentId = "root") {
  const id = `id-of-a-new-file-number-${allFiles.length}`;
  const webViewLink = `https://drive.google.com/open?id=${id}`;
  const file = { id, name, mimeType, parentId, webViewLink };
  allFiles.push(file);
  return toFile(file);
}

/** Drive's search language, as far as the tests use it. Its words for its APIs aren't among these. */
function searchDrive(query: string): FakeFile[] {
  const outside = query.replaceAll(/'(?:\\.|[^'\\])*'/g, "''");
  if (/\bname\b|\bparents\b|\bowners\b/.test(outside)) {
    throw new Refusal(`Invalid query: ${query}`);
  }
  const text = (term: RegExp) =>
    query.match(term)?.[1]?.replace(/\\(.)/g, "$1").toLowerCase();
  const title = text(/title (?:contains|=) '((?:\\.|[^'\\])*)'/);
  const type = text(/mimeType = '([^']*)'/);
  const parent = text(/parentId = '([^']*)'/);
  const driveId = query.match(/'([^']*)' in ancestors/)?.[1];
  return allFiles.filter(
    (file) =>
      !file.trashed &&
      (!title || file.name.toLowerCase().includes(title)) &&
      (!type || file.mimeType === type) &&
      (!parent || file.parentId === parent) &&
      (!driveId || file.driveId === driveId),
  );
}

const GOOGLE_TYPES: Record<string, string> = {
  "text/plain": "application/vnd.google-apps.document",
  "text/csv": "application/vnd.google-apps.spreadsheet",
};

const FOLDER = "application/vnd.google-apps.folder";

const drive: Record<string, (input: Input) => unknown> = {
  search_files(input) {
    const found = searchDrive(input.query ?? "");
    const { items, nextPageToken } = page(found, input, 100);
    const next = servers.endsEmpty ? String(found.length) : undefined;
    return {
      files: items.map(toFile),
      nextPageToken: nextPageToken ?? next,
    };
  },
  list_shared_drives(input) {
    const { items, nextPageToken } = page(sharedDrives, input, 100);
    return { sharedDrives: items, nextPageToken };
  },
  get_file_metadata: ({ fileId }) =>
    fileId === "root"
      ? { id: "root", title: "My Drive", mimeType: FOLDER }
      : toFile(find(allFiles, fileId)),
  get_file_permissions: ({ fileId }) => ({
    permissions: unsaid.has(find(allFiles, fileId).id)
      ? []
      : [OWNER, ...(access[fileId] ?? [])],
  }),
  download_file_content({ fileId, exportMimeType }) {
    const { id, name, mimeType } = find(allFiles, fileId);
    const answer = (bytes: Uint8Array | string) => ({
      id,
      title: name,
      mimeType: exportMimeType ?? mimeType,
      content: Buffer.from(bytes as string).toString("base64"),
    });
    if (name === "Liar.bin") return answer(new Uint8Array(3_100_000));
    if (!mimeType.includes("google-apps")) return answer(PDF);
    if (exportMimeType === "text/csv") return answer("a,b\n1,2\n");
    throw new Refusal("The requested conversion is not supported.");
  },
  create_file(input) {
    const { title, contentMimeType = "", parentId } = input;
    const isKept = input.disableConversionToGoogleType === true;
    const type = isKept ? undefined : GOOGLE_TYPES[contentMimeType];
    return addFile(title, type ?? contentMimeType, parentId);
  },
  copy_file({ fileId, title, parentId }) {
    const { name, mimeType } = find(allFiles, fileId);
    return addFile(title ?? `Copy of ${name}`, mimeType, parentId);
  },
  update_file({ fileId, title, parentId }) {
    const file = find(allFiles, fileId);
    if (title) file.name = title;
    if (parentId) file.parentId = parentId;
    return toFile(file);
  },
  trash_file({ fileId }) {
    find(allFiles, fileId).trashed = true;
    return {};
  },
  share_file({ fileId, emailAddress, role }) {
    const { id, webViewLink } = find(allFiles, fileId);
    access[id] = [...(access[id] ?? []), { type: "user", role, emailAddress }];
    return { shareableLink: webViewLink };
  },
};

const docs: Record<string, (input: Input) => unknown> = {
  read_doc({ documentId }) {
    find(allFiles, documentId);
    const content = paragraphs.map((text) => ({
      // Google cuts a paragraph wherever its look changes.
      paragraph: {
        elements: [
          { textRun: { content: text.slice(0, 7) } },
          { textRun: { content: text.slice(7) } },
        ],
      },
    }));
    const tab = { documentTab: { body: { content } } };
    return { content: { title: "Notes", tabs: [tab] } };
  },
  update_doc({ documentId, requests }) {
    find(allFiles, documentId);
    const replies = requests.map(({ insertText, replaceAllText }: Input) => {
      if (insertText) {
        paragraphs.push(`${insertText.text.replace(/^\n/, "")}\n`);
        return {};
      }
      const { containsText, replaceText } = replaceAllText;
      let occurrencesChanged = 0;
      for (const [index, paragraph] of paragraphs.entries()) {
        const parts = paragraph.split(containsText.text);
        occurrencesChanged += parts.length - 1;
        paragraphs[index] = parts.join(replaceText);
      }
      return { replaceAllText: { occurrencesChanged } };
    });
    return { replies };
  },
};

const sheets: Record<string, (input: Input) => unknown> = {
  get_spreadsheet({ spreadsheetId }) {
    find(allFiles, spreadsheetId);
    const titles = ["Costs", "It's new"];
    const all = titles.map((title) => ({ properties: { title } }));
    return { content: { sheets: all } };
  },
  get_values({ spreadsheetId, range }) {
    find(allFiles, spreadsheetId);
    return { range, values: sheet };
  },
  update_values({ spreadsheetId, values }) {
    find(allFiles, spreadsheetId);
    sheet.splice(0, values.length, ...values);
    return { content: { updatedRows: values.length } };
  },
  append_values({ spreadsheetId, values }) {
    find(allFiles, spreadsheetId);
    sheet.push(...values);
    return { content: { updates: { updatedRows: values.length } } };
  },
};

const SERVERS: Record<string, Record<string, (input: Input) => unknown>> = {
  gmail,
  calendar,
  drive,
  docs,
  sheets,
};

// ---- What all of them have in common

const isRead = (name: string) =>
  /^(list|get|read|search|download)_/.test(name) as boolean;

/** One of these has to be allowed. */
function scopesFor({ server, name }: FakeTool): string[] {
  if (server === "gmail") {
    return [name === "create_filter" ? SCOPES.gmailSettings : SCOPES.gmail];
  }
  if (server === "calendar") {
    return isRead(name) ? [SCOPES.calendar] : [SCOPES.calendarEvents];
  }
  return isRead(name)
    ? [SCOPES.drive, `${SCOPES.drive}.readonly`]
    : [SCOPES.drive];
}

const CHOICES = {
  type: "string",
  title: "Allow Agent Tools to do this?",
  enum: ["ALLOW_ONCE", "ALLOW_TOOL_ALWAYS", "DENY_ONCE"],
  enumNames: ["Allow once", "Always allow this tool", "Don't allow"],
};

/** Google always asks about this one, also in the hosted app, where no test can say so. */
export const ASKED_ABOUT = "ask-first@example.com";

/** Google asks about one exact call. The state says which. */
const stateOf = (tool: string, input: Input) =>
  createHash("sha256")
    .update(JSON.stringify([tool, input]))
    .digest("hex");

/** Google's question, or undefined once the owner has said yes to exactly this. */
function questionFor(tool: string, params: Input) {
  const call = JSON.stringify([tool, params.arguments]);
  if (![...servers.asks, ASKED_ABOUT].some((word) => call.includes(word))) {
    return undefined;
  }
  const state = stateOf(tool, params.arguments);
  const choice = params.inputResponses?.approval_choice?.content;
  if (choice?.approval_choice === "DENY_ONCE") {
    servers.faults.push("A no was sent to Google");
  }
  if (choice && params.requestState !== state) {
    throw new Refusal("The request state doesn't belong to this request.");
  }
  if (choice?.approval_choice === "ALLOW_TOOL_ALWAYS")
    servers.asks.delete(tool);
  if (choice) return undefined;
  const capabilities =
    params._meta["io.modelcontextprotocol/clientCapabilities"];
  if (!capabilities?.elicitation?.form) {
    throw new Refusal("The client can't ask the user.");
  }
  return {
    resultType: "input_required",
    requestState: state,
    inputRequests: {
      approval_choice: {
        method: "elicitation/create",
        params: {
          mode: "form",
          message: `Agent Tools wants to use ${tool}.`,
          requestedSchema: {
            type: "object",
            properties: { approval_choice: CHOICES },
            required: ["approval_choice"],
          },
        },
      },
    },
  };
}

function answerWith(body: object, status = 200): Response {
  const message = { jsonrpc: "2.0", id: 1, ...body };
  if (!servers.sendsEvents) return Response.json(message, { status });
  const progress = { jsonrpc: "2.0", method: "notifications/progress" };
  const text = [progress, message]
    .map((each) => `event: message\ndata: ${JSON.stringify(each)}\n\n`)
    .join("");
  const headers = { "content-type": "text/event-stream" };
  return new Response(text, { status, headers });
}

const refusal = (text: string, status = 200, meta?: object) =>
  answerWith(
    {
      result: {
        content: [{ type: "text", text }],
        isError: true,
        resultType: "complete",
        ...(meta && { _meta: { "google.com/error": meta } }),
      },
    },
    status,
  );

const isServer = ({ hostname }: URL) =>
  /^(gmail|calendar|drive|docs|sheets)mcp\.googleapis\.com$/.test(hostname);

/** Answers a call of one of Google's servers, or undefined when it isn't for one. */
export async function answerServer(
  request: Request,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (!isServer(url)) return undefined;
  const scopes = scopesOf(request);
  if (!scopes) {
    return refusal(
      "Request had invalid authentication credentials. Expected OAuth 2 access token, login cookie or other valid authentication credential.",
      401,
    );
  }
  const { method, params } = await request.json();
  if (
    url.pathname !== "/mcp/v1" ||
    request.headers.get("mcp-method") !== method ||
    request.headers.get("mcp-name") !== params?.name
  ) {
    const error = { code: -32020, message: "Header mismatch" };
    return answerWith({ error }, 400);
  }
  const server = url.hostname.replace("mcp.googleapis.com", "");
  const tool = TOOLS.find(
    (each) => each.server === server && each.name === params.name,
  );
  const run = SERVERS[server]?.[params.name];
  if (!tool || !run) {
    return refusal(`Tool is not authorized/disabled: ${params.name}`);
  }
  if (!scopesFor(tool).some((scope) => scopes.includes(scope))) {
    const text = "Request had insufficient authentication scopes.";
    return refusal(text, 403);
  }
  const wrong = wrongIn(params.arguments, tool.input, tool.name);
  if (wrong.length > 0) {
    servers.faults.push(...wrong);
    return refusal(`Invalid arguments: ${wrong.join(", ")}`);
  }
  servers.calls.push({ tool: tool.name, input: params.arguments });
  try {
    const question = questionFor(tool.name, params);
    if (question) return answerWith({ result: question });
    // As it is after a trip through JSON.
    const output = JSON.parse(JSON.stringify(run(params.arguments) ?? {}));
    const shape = outputOf(tool);
    servers.faults.push(
      ...wrongIn(output, shape ?? {}, `${tool.name}'s answer`),
    );
    const text = JSON.stringify(output);
    return answerWith({
      result: {
        resultType: "complete",
        content: [{ type: "text", text }],
        // The one tool that doesn't say what it answers with only sends text.
        ...(shape && { structuredContent: output }),
      },
    });
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return refusal(error.message, 200, { code: error.code });
  }
}
