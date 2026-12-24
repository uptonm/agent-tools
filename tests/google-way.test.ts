import { afterAll, afterEach, expect, mock, spyOn, test } from "bun:test";
import { ServiceAsks, type ToolContext } from "@agent-tools/internal";
import { createGoogleServers } from "../packages/google/servers/client";
import { relabelMail } from "../packages/google/servers/mail";
import "./fake-google";
import { calendars, events, INJECTION, messages } from "./fake-google-data";
import { servers } from "./fake-google-servers";
import { accessTo, OLD_SCOPES } from "./fake-google-sign-in";

/**
 * What the earlier tools do once `packages/google/way.ts` says "servers". From
 * February 1, 2027, Google wants agents to go through its own servers. The rest
 * is in google-changes.test.ts, because those tools always go there.
 */

mock.module("../packages/google/way", () => ({ WAY: "servers" }));
const { google } = await import("@agent-tools/google");

const hosts = new Set<string>();
const fake = globalThis.fetch;
const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
  Object.assign(
    (input: string | URL | Request, init?: RequestInit) => {
      hosts.add(new URL(new Request(input, init).url).host);
      return fake(input, init);
    },
    { preconnect: fake.preconnect },
  ),
);

const contextWith = (accessToken: string): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ accessToken }) },
});
const everything = contextWith(accessTo());

function call(name: string, input: object = {}, context = everything) {
  const tool = google.tools.find((each) => each.name === `google_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run(input, context) as Promise<any>;
}

async function errorOf(running: Promise<unknown>) {
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  return { code: error?.code, message: error?.message };
}

const confirm = true;
const lastInput = () => servers.calls.at(-1)?.input;
const primary = calendars.find((each) => each.primary);
const timeZone = primary?.timeZone;

afterEach(() => {
  if (primary && timeZone) primary.timeZone = timeZone;
  const faults = [...servers.faults];
  servers.reset();
  expect(faults).toEqual([]);
});

afterAll(() => {
  fetchSpy.mockRestore();
  // No tool in this file went to one of the APIs.
  expect([...hosts].sort()).toEqual([
    "calendarmcp.googleapis.com",
    "drivemcp.googleapis.com",
    "gmailmcp.googleapis.com",
    // Google's sign-in, which says what an access token may do.
    "oauth2.googleapis.com",
  ]);
});

test("only the two tools that Google's servers can't do are gone", () => {
  const names = google.tools.map(({ name }) => name);
  expect(names).toHaveLength(53);
  expect(new Set(names).size).toBe(53);
  expect(names).not.toContain("google_gmail_delete_label");
  expect(names).not.toContain("google_gmail_delete_filter");
});

test("mail and drafts come with their text, marked as somebody else's", async () => {
  const mail = await call("gmail_get_message", { id: "m1" });
  expect(mail.note).toBeUndefined();
  expect(mail.content).toMatchObject({
    id: "m1",
    threadId: "t1",
    from: "stranger@example.com",
    text: `${INJECTION} Schöne Grüße`,
    attachments: [{ filename: "invoice.pdf" }],
  });
  const thread = await call("gmail_get_thread", { id: "t1" });
  expect(thread.content.messages).toHaveLength(2);
  const { content } = await call("gmail_get_draft", { id: "d1" });
  expect(content).toMatchObject({
    id: "d1",
    message: { text: "Maybe.", bcc: "boss@example.com" },
  });
  expect((await call("gmail_list_drafts")).content.drafts).toHaveLength(2);
  const listed = await call("gmail_list_drafts", { details: true });
  expect(listed.content.drafts[0]).toMatchObject({
    id: "d1",
    message: { id: "m-d1", to: "stranger@example.com", subject: "Re: Grüße" },
  });
  expect((await errorOf(call("gmail_get_message", { id: "x" }))).code).toBe(
    "not_found",
  );
});

test("a search finds conversations, and says so", async () => {
  const search = { q: "from:news", limit: 2 };
  const page = await call("gmail_list_messages", search);
  expect(page.content).toMatchObject({
    messages: [{ id: "news0" }, { id: "news1" }],
    nextPageToken: expect.any(String),
    note: expect.stringContaining("Google finds conversations"),
  });
  const { nextPageToken: pageToken } = page.content;
  const next = await call("gmail_list_threads", { ...search, pageToken });
  expect(next.content.threads).toMatchObject([
    { id: "news2", messageCount: 1 },
    { id: "news3" },
  ]);
  await call("gmail_list_messages", {
    q: "a OR b",
    labelIds: "UNREAD,Label_1",
    includeSpamTrash: true,
  });
  expect(lastInput()).toMatchObject({
    query: "(a OR b) is:unread label:receipts in:anywhere",
    includeTrash: true,
  });
  const count = await call("gmail_count_messages", { q: "from:news" });
  expect(count.content).toMatchObject({
    matchedConversations: 500,
    hasMore: true,
    sample: { length: 10 },
  });
});

const news = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => `news${from + index}`);
const labelsOf = (id: string) =>
  messages.find((message) => message.id === id)?.labelIds;

test("messages are relabelled one by one, by ID, and only when confirmed", async () => {
  const change = { ids: news(3).join(), markRead: true, archive: true };
  expect((await errorOf(call("gmail_modify_messages", change))).code).toBe(
    "confirmation_required",
  );
  expect(labelsOf("news0")).toEqual(["INBOX", "UNREAD"]);
  expect(
    await call("gmail_modify_messages", { ...change, confirm }),
  ).toMatchObject({ changed: 3 });
  expect(news(4).map(labelsOf)).toEqual([[], [], [], ["INBOX", "UNREAD"]]);

  for (const [selection, message] of [
    [{ q: "from:news" }, "only changes messages by ID"],
    [{ ids: news(101).join() }, "Send 100 IDs at most"],
  ] as const) {
    const refused = await errorOf(
      call("gmail_modify_messages", { ...selection, archive: true, confirm }),
    );
    expect(refused.message).toContain(message);
  }
  expect(labelsOf("news5")).toEqual(["INBOX", "UNREAD"]);
});

test("what didn't work is named, and nothing is hidden", async () => {
  const ids = ["news6", "gone", "news7"].join();
  const change = { ids, archive: true, confirm };
  expect(await call("gmail_modify_messages", change)).toMatchObject({
    changed: 2,
    failed: [{ id: "gone", error: expect.stringContaining("not found") }],
  });
  // When the first one fails, the rest isn't tried.
  const first = { ids: "gone,news8", archive: true, confirm };
  expect((await errorOf(call("gmail_modify_messages", first))).code).toBe(
    "not_found",
  );
  expect(labelsOf("news8")).toContain("INBOX");
});

test("Google can only ask before the first message is changed", async () => {
  servers.asks.add("update_message_labels");
  const change = { ids: news(3, 10).join(), archive: true, confirm };
  const asked = await errorOf(call("gmail_modify_messages", change));
  expect(asked.code).toBe("approval_required");
  expect(news(3, 10).map(labelsOf)).toEqual(Array(3).fill(["INBOX", "UNREAD"]));
});

test("a question in the middle ends the call, and says what was changed", async () => {
  servers.asks.add("news31");
  const change = { ids: news(3, 30).join(), archive: true, confirm };
  expect(await call("gmail_modify_messages", change)).toMatchObject({
    changed: 2,
    failed: [
      { id: "news31", error: expect.stringContaining("This one wasn't") },
    ],
  });
  expect(labelsOf("news31")).toContain("INBOX");
  expect(labelsOf("news32")).not.toContain("INBOX");
});

test("a change that failed counts as one, so a question after it goes to nobody", async () => {
  servers.asks.add("news41");
  const google = createGoogleServers(accessTo(), "gmail");
  const archive = { addLabelIds: [], removeLabelIds: ["INBOX"] };
  await expect(relabelMail(google, "gone", archive)).rejects.toMatchObject({
    code: "not_found",
  });
  const late = relabelMail(google, "news41", archive);
  await expect(late).rejects.not.toBeInstanceOf(ServiceAsks);
  await expect(late).rejects.toMatchObject({ code: "not_allowed" });
});

test("one message goes to Trash at a time, and several come back", async () => {
  const two = { ids: "news20,news21", confirm };
  expect((await errorOf(call("gmail_trash_messages", two))).message).toContain(
    "one message at a time",
  );
  expect(labelsOf("news20")).not.toContain("TRASH");
  expect(
    await call("gmail_trash_messages", { ids: "news20", confirm }),
  ).toMatchObject({ trashed: 1 });
  expect(labelsOf("news20")).toContain("TRASH");
  expect(await call("gmail_untrash_messages", two)).toMatchObject({
    restored: 2,
  });
  expect(labelsOf("news20")).not.toContain("TRASH");
});

test("labels and filters are listed and made", async () => {
  const label = await call("gmail_create_label", { name: "Trips", confirm });
  expect(label).toMatchObject({ name: "Trips", id: expect.any(String) });
  expect(await call("gmail_get_label", { id: label.id })).toMatchObject({
    name: "Trips",
  });
  const { filters } = await call("gmail_list_filters");
  await call("gmail_create_filter", {
    from: "air@example.com",
    archive: true,
    confirm,
  });
  expect((await call("gmail_list_filters")).filters).toHaveLength(
    filters.length + 1,
  );
});

test("the own address comes from sent mail", async () => {
  expect((await errorOf(call("gmail_get_profile"))).message).toContain(
    "only shows the address on mail that was sent",
  );
  await call("gmail_send_message", {
    to: "ann@example.com",
    body: "Hi",
    confirm,
  });
  expect(await call("gmail_get_profile")).toMatchObject({
    emailAddress: "me@example.com",
  });
});

test("days in the calendar are the owner's, also when the clocks change", async () => {
  const boundsOf = async (zone: string, from: string, to = from) => {
    if (primary) primary.timeZone = zone;
    await call("calendar_list_events", { from, to, q: "x" });
    const { startTime, endTime, timeZone } = servers.calls.at(-1)?.input ?? {};
    expect(timeZone).toBe(zone);
    return [startTime, endTime];
  };
  expect(
    await boundsOf("America/New_York", "2026-01-10", "2026-07-10"),
  ).toEqual(["2026-01-10T00:00:00", "2026-07-11T00:00:00"]);
  // With a time zone of its own, a time still means the same moment.
  expect(
    await boundsOf(
      "America/New_York",
      "2026-01-10T09:00:00+01:00",
      "2026-01-11",
    ),
  ).toEqual(["2026-01-10T03:00:00", "2026-01-12T00:00:00"]);
  // The clocks go from 0:00 to 1:00, so that day starts at 1:00.
  expect(await boundsOf("America/Santiago", "2026-09-06")).toEqual([
    "2026-09-06T01:00:00",
    "2026-09-07T00:00:00",
  ]);
});

const mine = events["me@example.com"] ?? [];
const at = (id: string, start: string, end: string) => ({
  id,
  start: { dateTime: start, timeZone },
  end: { dateTime: end, timeZone },
});

test("the agenda and the free times come from the events", async () => {
  const agenda = await call("calendar_get_agenda", { days: 2 });
  expect(
    agenda.content.events.map(
      ({ calendarSummary }: { calendarSummary: string }) => calendarSummary,
    ),
  ).toEqual(["me@example.com", "Team", "me@example.com"]);
  const all = await call("calendar_list_calendars");
  expect(all.content.calendars).toHaveLength(2);

  mine.push(
    // Two that overlap are one busy time, and what's free or declined is none.
    at("a", "2026-07-17T09:00:00", "2026-07-17T10:00:00"),
    at("b", "2026-07-17T09:30:00", "2026-07-17T11:00:00"),
    {
      ...at("c", "2026-07-17T13:00:00", "2026-07-17T14:00:00"),
      availability: "AVAILABILITY_FREE",
    },
  );
  const range = { from: "2026-07-17", to: "2026-07-18" };
  const { calendars: found } = await call("calendar_get_free_busy", {
    ...range,
    calendarIds: "primary,nobody",
  });
  expect(found).toMatchObject([
    {
      calendarId: "primary",
      busy: [
        { start: "2026-07-17T13:00:00.000Z", end: "2026-07-17T15:00:00.000Z" },
      ],
      errors: [],
    },
    {
      calendarId: "nobody",
      busy: [],
      errors: [{ reason: expect.stringContaining("not found") }],
    },
  ]);
});

test("Drive's search is put in the words that Google's servers know", async () => {
  await call("drive_list_files", {
    q: "name contains 'name in parents' and 'folder' in parents and sharedWithMe",
    orderBy: "modifiedTime desc",
  });
  expect(lastInput()).toMatchObject({
    query:
      "title contains 'name in parents' and parentId = 'folder' and sharedWithMe = true",
    orderBy: "modifiedTime desc",
  });
  const sorted = await errorOf(call("drive_list_files", { orderBy: "name" }));
  expect(sorted.message).toContain("only sorts by modifiedTime");
});

test("files are found, downloaded and exported up to the limit", async () => {
  const get = (file: string) => call("drive_get_file", { file });
  expect((await get("invoice.PDF")).content.id).toBe("file-id-of-the-invoice");
  expect((await get("file-id-of-the-budget")).content.name).toBe("Budget");
  const several = await errorOf(get("invoice"));
  expect(several.message).toContain("file-id-of-the-invoice");
  expect(several.message).not.toContain("Invoice.pdf");

  const { file } = await call("drive_download_file", { file: "Invoice.pdf" });
  expect(file).toEqual({
    name: "Invoice.pdf",
    mimeType: "application/pdf",
    base64: "JVBERgD/",
  });
  const csv = { file: "Budget", format: "csv" };
  expect((await call("drive_export_file", csv)).file).toMatchObject({
    name: "Budget.csv",
  });
  // The second one says that it's a single byte.
  for (const name of ["Film.mp4", "Liar.bin"]) {
    const { message } = await errorOf(
      call("drive_download_file", { file: name }),
    );
    expect(message).toStartWith("The file is over 3 MB");
  }
  for (const [name, input, message] of [
    ["drive_download_file", { file: "Budget" }, "Export it instead"],
    ["drive_download_file", { file: "Papers" }, "folder"],
    [
      "drive_export_file",
      { file: "Invoice.pdf", format: "csv" },
      "Download it instead",
    ],
  ] as const) {
    expect((await errorOf(call(name, input))).message).toContain(message);
  }
});

test("a sign-in from before still reads everything", async () => {
  const before = contextWith(accessTo(OLD_SCOPES));
  for (const [name, input] of [
    ["gmail_get_message", { id: "m1" }],
    ["gmail_list_filters", {}],
    ["calendar_list_calendars", {}],
    ["drive_list_files", {}],
    ["drive_download_file", { file: "Invoice.pdf" }],
    ["drive_export_file", { file: "Budget", format: "csv" }],
  ] as const) {
    expect(await call(name, input, before)).toEqual(await call(name, input));
  }
});
