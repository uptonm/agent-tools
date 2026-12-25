import { afterEach, expect, spyOn, test } from "bun:test";
import { catalog } from "@agent-tools/catalog";
import { google } from "@agent-tools/google";
import { partsOf, type ToolContext } from "@agent-tools/internal";
import { OFFERS_CHANGES } from "../packages/google/parts";
import { paging } from "./fake-google";
import { files, INJECTION, messages } from "./fake-google-data";
import {
  accessTo,
  approve,
  GOOGLE_CLIENT,
  OLD_SCOPES,
  SCOPES,
} from "./fake-google-sign-in";
import { changesThroughServers, googleTools } from "./google-tools";

const { connection, tools, status } = google;

const contextWith = (accessToken: string): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ accessToken }) },
});
const everything = contextWith(accessTo());

function call(name: string, input: object = {}, context = everything) {
  const tool = tools.find((each) => each.name === `google_${name}`);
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
const labelsOf = (id: string) =>
  messages.find((message) => message.id === id)?.labelIds;

/** Answers some requests to Google differently. */
function intercept(
  answer: (request: Request) => Response | undefined,
): string[] {
  const seen: string[] = [];
  const fake = globalThis.fetch;
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (input: string | URL | Request, init?: RequestInit) => {
        const request = new Request(input, init);
        seen.push(`${request.method} ${new URL(request.url).pathname}`);
        return answer(request) ?? fake(input, init);
      },
      { preconnect: fake.preconnect },
    ),
  );
  restore = () => fetchSpy.mockRestore();
  return seen;
}
let restore = () => {};
afterEach(() => {
  restore();
  restore = () => {};
  Object.assign(paging, {
    emptyPages: 0,
    repeatsToken: false,
    mostFiles: 1000,
  });
});

const refusal = (status: number, reason: string) =>
  Response.json(
    { error: { code: status, message: reason, errors: [{ reason }] } },
    { status },
  );

test("each tool says what it does to the world", () => {
  const namesWith = (effect: string) =>
    googleTools.filter((tool) => tool.effect === effect).map((t) => t.name);
  expect(googleTools).toHaveLength(55);
  expect(namesWith("write")).toEqual([
    "google_gmail_create_label",
    "google_gmail_create_draft",
    "google_gmail_send_message",
    "google_gmail_reply",
    "google_gmail_forward",
    "google_calendar_create_event",
    "google_calendar_create_meeting",
    "google_drive_upload_file",
    "google_drive_create_folder",
    "google_drive_create_doc",
    "google_drive_create_sheet",
    "google_drive_copy_file",
    "google_drive_append_to_doc",
    "google_drive_append_rows",
  ]);
  expect(namesWith("destructive")).toEqual([
    "google_gmail_modify_messages",
    "google_gmail_trash_messages",
    "google_gmail_untrash_messages",
    "google_gmail_delete_label",
    "google_gmail_create_filter",
    "google_gmail_delete_filter",
    "google_gmail_update_draft",
    "google_gmail_send_draft",
    "google_calendar_update_event",
    "google_calendar_delete_event",
    "google_calendar_respond_to_invitation",
    "google_drive_rename_file",
    "google_drive_move_file",
    "google_drive_trash_file",
    "google_drive_share_file",
    "google_drive_replace_in_doc",
    "google_drive_write_cells",
  ]);
});

test("the tools that change something through Google's servers wait for the switch", async () => {
  const changing = tools.filter(({ effect }) => effect !== "read");
  const earlier = [
    "google_gmail_modify_messages",
    "google_gmail_trash_messages",
    "google_gmail_untrash_messages",
    "google_gmail_create_label",
    "google_gmail_delete_label",
    "google_gmail_create_filter",
    "google_gmail_delete_filter",
  ];
  const later = OFFERS_CHANGES
    ? changesThroughServers.map(({ name }) => name)
    : [];
  expect(changing.map(({ name }) => name).sort()).toEqual(
    [...earlier, ...later].sort(),
  );
  // What looks is all there, whichever way it goes.
  expect(tools.length - changing.length).toBe(24);
  // Every list of tools comes from here: the site's, MCP's, the CLI's and the levels'.
  expect(catalog.filter(({ name }) => name.startsWith("google_"))).toEqual([
    ...tools,
  ]);
  expect(partsOf(google).flatMap((part) => part.tools)).toEqual([...tools]);
  // Nothing sends an agent to a tool that isn't there.
  const offered = new Set(tools.map(({ name }) => name));
  const named = tools.flatMap(
    ({ description }) => description.match(/google_\w+/g) ?? [],
  );
  expect(named.filter((name) => !offered.has(name))).toEqual([]);

  const guide = await Bun.file("docs/setup.md").text();
  const [, section = ""] = guide.split("\n## Google\n");
  const [ours = ""] = section.split("\n## ");
  expect(ours.includes("come later")).toBe(!OFFERS_CHANGES);
});

test("mail comes decoded", async () => {
  const { content } = await call("gmail_get_message", { id: "m1" });
  const [body, attachment] = content.payload.parts;
  expect(body.body).toMatchObject({ text: `${INJECTION} Schöne Grüße` });
  expect(body.body.data).toBeUndefined();
  expect(attachment.body).toEqual({ size: 9, attachmentId: "a1" });

  const thread = await call("gmail_get_thread", { id: "t1" });
  expect(thread.content.messages).toHaveLength(2);
  expect(thread.content.messages[1].payload.parts[0].body.text).toBe("No.");

  const raw = await call("gmail_get_message", { id: "m2", format: "raw" });
  expect(Buffer.from(raw.content.raw, "base64url").toString()).toEndWith("No.");
  const draft = await call("gmail_get_draft", { id: "d1", format: "metadata" });
  expect(draft.content.message.payload.headers).toHaveLength(4);
});

test("text that isn't UTF-8 stays as Gmail sent it", async () => {
  const data = Buffer.from([0xe9, 0x74, 0xe9]).toString("base64url");
  intercept(({ url }) =>
    url.includes("/messages/m1")
      ? Response.json({
          id: "m1",
          payload: { mimeType: "text/plain", body: { size: 3, data } },
        })
      : undefined,
  );
  const { content } = await call("gmail_get_message", { id: "m1" });
  expect(content.payload.body).toEqual({ size: 3, data });
});

test("list_messages searches, pages and adds details", async () => {
  const first = await call("gmail_list_messages", {
    q: "from:news",
    labelIds: "INBOX, UNREAD",
    limit: 2,
  });
  expect(first.content.messages).toEqual([
    { id: "news0", threadId: "news0" },
    { id: "news1", threadId: "news1" },
  ]);
  const second = await call("gmail_list_messages", {
    q: "from:news",
    limit: 2,
    pageToken: first.content.nextPageToken,
    details: true,
  });
  expect(second.content.messages[0]).toMatchObject({
    id: "news2",
    from: "news@example.com",
    subject: "Issue 2",
  });
  expect(
    await errorOf(call("gmail_list_messages", { details: true, limit: 101 })),
  ).toMatchObject({ code: "invalid_input" });
  const none = await call("gmail_list_messages", { q: "from:nobody" });
  expect(none.content.messages).toEqual([]);
});

test("one message that is gone doesn't spoil the list", async () => {
  intercept(({ url }) =>
    url.includes("/messages/news1?") ? refusal(404, "notFound") : undefined,
  );
  const { content } = await call("gmail_list_messages", {
    q: "from:news",
    limit: 3,
    details: true,
  });
  expect(content.messages[1]).toEqual({
    id: "news1",
    threadId: "news1",
    error: "Google: notFound",
  });
  expect(content.messages[2].subject).toBe("Issue 2");
});

test("a bulk change covers every page, and only runs when confirmed", async () => {
  const input = {
    q: "from:news",
    archive: true,
    markRead: true,
    add: "Label_1",
  };
  const refused = await errorOf(call("gmail_modify_messages", input));
  expect(refused.code).toBe("confirmation_required");
  expect(refused.message).toStartWith(
    "Refusing to change every message matching from:news without",
  );
  expect(labelsOf("news509")).toEqual(["INBOX", "UNREAD"]);

  const preview = await call("gmail_count_messages", { q: "from:news" });
  expect(preview.content).toMatchObject({ matched: 510, hasMore: false });
  expect(preview.content.sample).toHaveLength(10);
  expect(preview.content.sample[0]).toEqual({
    id: "news0",
    from: "news@example.com",
    subject: "Issue 0",
  });

  expect(await call("gmail_modify_messages", { ...input, confirm })).toEqual({
    changed: 510,
    addLabelIds: ["Label_1"],
    removeLabelIds: ["INBOX", "UNREAD"],
  });
  expect(labelsOf("news509")).toEqual(["Label_1"]);
});

test("trash and untrash work in batches and say what failed", async () => {
  const q = "from:news";
  const trashed = await call("gmail_trash_messages", { q, confirm });
  expect(trashed).toEqual({ trashed: 200, failed: [], hasMore: true });

  const inTrash = await call("gmail_count_messages", { q, inTrash: true });
  expect(inTrash.content.matched).toBe(200);

  const some = { ids: "news0,nope,news0", confirm };
  expect(await call("gmail_untrash_messages", some)).toEqual({
    restored: 1,
    failed: [{ id: "nope", error: "Google: Requested entity was not found." }],
    hasMore: false,
  });
  expect(labelsOf("news0")).not.toContain("TRASH");
  const rest = await call("gmail_untrash_messages", { q, confirm });
  expect(rest).toMatchObject({ restored: 199, hasMore: false });
});

test("an empty page with a next page isn't the end of a search", async () => {
  paging.emptyPages = 2;
  const q = "from:news";
  const { content } = await call("gmail_count_messages", { q });
  expect(content).toMatchObject({ matched: 510, hasMore: false });
  expect(content.sample).toHaveLength(10);
  expect(content.sample[0]).toMatchObject({ id: "news0", subject: "Issue 0" });

  const change = { q, add: "Label_1", confirm };
  expect(await call("gmail_modify_messages", change)).toMatchObject({
    changed: 510,
  });
});

test.each([
  ["the same page comes again and again", { repeatsToken: true }, 2],
  ["empty pages never end", { emptyPages: Number.POSITIVE_INFINITY }, 50],
])("a search stops when %s, and says there's more", async (_, how, most) => {
  Object.assign(paging, how);
  // Without an end to it, a search that goes on forever would stop every test.
  const seen: string[] = intercept(() =>
    seen.length > 500 ? refusal(400, "tooMany") : undefined,
  );
  const countLists = () =>
    seen.splice(0).filter((each) => each.endsWith("/messages")).length;
  const q = "from:nobody";
  const { content } = await call("gmail_count_messages", { q });
  expect(content).toEqual({ matched: 0, hasMore: true, sample: [] });
  // One search for the count, and one for the sample.
  expect(countLists()).toBeLessThanOrEqual(2 * most);

  // Nothing is changed when nobody knows what else matches.
  expect(
    await errorOf(call("gmail_modify_messages", { q, archive: true, confirm })),
  ).toEqual({
    code: "upstream",
    message:
      "Gmail didn't list every message that matches, so nothing was changed. Try again, or narrow the search.",
  });
  expect(countLists()).toBeLessThanOrEqual(most);
  expect(await call("gmail_trash_messages", { q, confirm })).toEqual({
    trashed: 0,
    failed: [],
    hasMore: true,
  });
});

test.each([
  ["gmail_modify_messages", { q: "a", ids: "b", archive: true }],
  ["gmail_modify_messages", { archive: true }],
  ["gmail_modify_messages", { q: "a" }],
  ["gmail_trash_messages", {}],
  ["gmail_create_filter", { from: "a@example.com" }],
  ["gmail_create_filter", { archive: true }],
  ["gmail_delete_label", { id: ".." }],
])("%s refuses %p", async (name, input) => {
  const { code } = await errorOf(call(name, { ...input, confirm }));
  expect(code).toBe("invalid_input");
});

test("labels and filters can be made, listed and deleted", async () => {
  const label = await call("gmail_create_label", { name: "Trips", confirm });
  expect(label).toMatchObject({ name: "Trips", type: "user" });
  expect(
    await errorOf(call("gmail_create_label", { name: "Trips", confirm })),
  ).toEqual({
    code: "invalid_input",
    message: "Google: Label name exists or conflicts",
  });
  expect(await call("gmail_get_label", { id: label.id })).toMatchObject({
    messagesTotal: 0,
  });
  const filter = await call("gmail_create_filter", {
    from: "air@example.com",
    hasAttachment: true,
    add: label.id,
    archive: true,
    confirm,
  });
  expect(filter).toMatchObject({
    criteria: { from: "air@example.com", hasAttachment: true },
    action: { addLabelIds: [label.id], removeLabelIds: ["INBOX"] },
  });
  await call("gmail_delete_filter", { id: filter.id, confirm });
  const { filters } = await call("gmail_list_filters");
  expect(filters.map(({ id }: { id: string }) => id)).toEqual(["f1"]);
  await call("gmail_delete_label", { id: label.id, confirm });
  expect((await errorOf(call("gmail_get_label", { id: label.id }))).code).toBe(
    "not_found",
  );
});

test("the agenda merges calendars, once each, with all-day events first", async () => {
  const { content } = await call("calendar_get_agenda");
  expect(
    content.events
      .map(({ id }: { id: string }) => id)
      .filter(
        // Close to midnight in UTC, a timed event is on the next day.
        (id: string) => id !== "holiday",
      ),
  ).toEqual(["review", "standup_1"]);
  expect(content.events[0]).toMatchObject({
    id: "holiday",
    allDay: true,
    end: content.events[0].start,
  });
  const names = content.events.map(
    (event: { calendarSummary: string }) => event.calendarSummary,
  );
  expect(names).toEqual(["me@example.com", "Work", "me@example.com"]);
  expect(content.truncated).toBe(false);

  const short = await call("calendar_get_agenda", {
    calendarIds: "primary",
    limit: 1,
  });
  expect(short.content.events).toHaveLength(1);
  expect(short.content.truncated).toBe(true);
});

test("dates mean days in the calendar's own time zone", async () => {
  // The fake puts the bounds it got in the title.
  const boundsOf = async (from: string, to: string) =>
    (await call("calendar_list_events", { from, to, q: "x" })).content
      .calendarSummary;
  // New York is 5 hours behind UTC in winter, and 4 in summer.
  expect(await boundsOf("2026-01-10", "2026-07-10")).toBe(
    "2026-01-10T05:00:00.000Z to 2026-07-11T04:00:00.000Z",
  );
  // The clocks change at 2:00 on March 8, after that day has started.
  expect(await boundsOf("2026-03-08", "2026-03-08")).toBe(
    "2026-03-08T05:00:00.000Z to 2026-03-09T04:00:00.000Z",
  );
  expect(await boundsOf("2026-01-10T09:00:00+01:00", "2026-01-11")).toStartWith(
    "2026-01-10T09:00:00+01:00 to",
  );
  const { code } = await errorOf(boundsOf("2026-01-10T09:00:00", "2026-01-11"));
  expect(code).toBe("invalid_input");
});

test.each([
  // The clocks go from 0:00 to 1:00, so the day starts at 1:00.
  ["America/Santiago", "2026-09-06", "2026-09-06T04:00Z", "2026-09-07T03:00Z"],
  ["America/Havana", "2026-03-08", "2026-03-08T05:00Z", "2026-03-09T04:00Z"],
  // From 0:00 back to 23:00, so the day before is the long one.
  ["America/Santiago", "2026-04-04", "2026-04-04T03:00Z", "2026-04-05T04:00Z"],
  // From 1:00 back to 0:00, so midnight comes twice. The first one counts.
  ["America/Havana", "2026-11-01", "2026-11-01T04:00Z", "2026-11-02T05:00Z"],
  ["America/New_York", "2026-03-08", "2026-03-08T05:00Z", "2026-03-09T04:00Z"],
  ["America/New_York", "2026-11-01", "2026-11-01T04:00Z", "2026-11-02T05:00Z"],
])(
  "in %s, %s is that whole day and no more",
  async (timeZone, day, from, to) => {
    intercept(({ url }) =>
      url.endsWith("/calendarList/primary")
        ? Response.json({ id: "me@example.com", summary: "Me", timeZone })
        : undefined,
    );
    const range = { from: day, to: day, q: "x" };
    const { content } = await call("calendar_list_events", range);
    const bounds = [from, to].map((time) => new Date(time).toISOString());
    expect(content.calendarSummary).toBe(bounds.join(" to "));
  },
);

test("free_busy keeps what it can read, and limits the range", async () => {
  const ask = (to: string, calendarIds?: string) =>
    call("calendar_get_free_busy", { from: "2026-01-01", to, calendarIds });
  const { from, to, calendars } = await ask("2026-01-02", "primary,nobody");
  expect([from, to]).toEqual([
    "2026-01-01T05:00:00.000Z",
    "2026-01-02T05:00:00.000Z",
  ]);
  expect(calendars).toMatchObject([
    { calendarId: "primary", errors: [] },
    { calendarId: "nobody", busy: [], errors: [{ reason: "notFound" }] },
  ]);
  // Exactly 90 days, across a change of the clocks.
  expect((await ask("2026-04-01")).calendars).toHaveLength(1);
  expect((await errorOf(ask("2026-04-03"))).code).toBe("invalid_input");
  expect((await errorOf(ask("2026-01-01"))).code).toBe("invalid_input");
});

test("Drive files are found by ID or exact name only", async () => {
  const get = (file: string) => call("drive_get_file", { file });
  expect((await get("invoice.PDF")).content.id).toBe("file-id-of-the-invoice");
  expect((await get("file-id-of-the-budget")).content.name).toBe("Budget");
  expect((await get("Old invoice's.pdf")).content.id).toBe(
    "file-id-of-old-invoice",
  );
  const { code, message } = await errorOf(get("invoice"));
  expect(code).toBe("not_found");
  expect(message).toContain("file-id-of-the-invoice, file-id-of-old-invoice");
  // Names are content, and errors are logged.
  expect(message).not.toContain("Invoice.pdf");
  expect((await errorOf(get("a-name-that-looks-like-an-id"))).code).toBe(
    "not_found",
  );
});

test("a Drive file isn't picked by its name while there may be another one", async () => {
  // Google may send fewer files than it's asked for, and still have more.
  paging.mostFiles = 1;
  const count = files.length;
  const add = (id: string, name: string) =>
    files.push({ id, name, mimeType: "text/plain", webViewLink: "" });
  const get = () => call("drive_get_file", { file: "Budget" });

  add("id-of-a-budget-from-1999", "Budget 1999");
  expect((await get()).content.id).toBe("file-id-of-the-budget");

  add("id-of-the-second-budget", "Budget");
  expect(await errorOf(get())).toEqual({
    code: "ambiguous",
    message:
      "Several files have that name. Pass an ID. These come close: file-id-of-the-budget, id-of-the-second-budget.",
  });

  files.length = count;
  for (let year = 1; year <= 5; year++) add(`id-${year}`, `Budget ${year}`);
  const tooMany = {
    code: "ambiguous",
    message:
      "Too many files have a name like that, so there may be another one. Pass an ID. These come close: file-id-of-the-budget.",
  };
  expect(await errorOf(get())).toEqual(tooMany);
  const csv = { file: "Budget", format: "csv" };
  expect(await errorOf(call("drive_export_file", csv))).toEqual(tooMany);
  files.length = count;
});

test("Drive files are downloaded and exported, up to the limit", async () => {
  const { file, content } = await call("drive_download_file", {
    file: "Invoice.pdf",
  });
  expect(content).toMatchObject({ name: "Invoice.pdf", size: 6 });
  expect(file).toEqual({
    name: "Invoice.pdf",
    mimeType: "application/pdf",
    base64: "JVBERgD/",
  });
  const csv = await call("drive_export_file", {
    file: "Budget",
    format: "csv",
  });
  expect(csv.file).toMatchObject({ name: "Budget.csv", mimeType: "text/csv" });

  const big = await errorOf(call("drive_download_file", { file: "Film.mp4" }));
  expect(big).toEqual({
    code: "invalid_input",
    message:
      "The file is over 3 MB, which is too large to send here. Open it in Drive: https://drive.google.com/open?id=file-id-of-the-big-film",
  });
  // Drive said 1 byte, so only the download itself can tell.
  const liar = await errorOf(call("drive_download_file", { file: "Liar.bin" }));
  expect(liar.message).toStartWith("The file is over 3 MB");

  const messageOf = async (name: string, input: object) =>
    (await errorOf(call(name, input))).message;
  expect(await messageOf("drive_download_file", { file: "Budget" })).toContain(
    "Export it instead",
  );
  expect(await messageOf("drive_download_file", { file: "Papers" })).toContain(
    "folder",
  );
  expect(
    await messageOf("drive_export_file", {
      file: "Invoice.pdf",
      format: "csv",
    }),
  ).toContain("Download it instead");
  expect(
    await messageOf("drive_export_file", { file: "Budget", format: "pdf" }),
  ).toContain("up to 10 MB");
  expect(
    await messageOf("drive_export_file", { file: "Budget", format: "docx" }),
  ).toBe("Google: The requested conversion is not supported.");
});

test("an answer that is too large is refused, not cut off", async () => {
  intercept(({ url }) =>
    url.includes("/threads/t1")
      ? Response.json({ id: "t1", snippet: "x".repeat(3_000_000) })
      : undefined,
  );
  const { code, message } = await errorOf(
    call("gmail_get_thread", { id: "t1" }),
  );
  expect(code).toBe("invalid_input");
  expect(message).toContain("over 3 MB");
});

test("access the user didn't allow is explained, and the rest works", async () => {
  const some = contextWith(accessTo([SCOPES.gmail, SCOPES.calendar]));
  expect(await errorOf(call("drive_list_files", {}, some))).toEqual({
    code: "unauthorized",
    message:
      "Google access doesn't include Google Drive. Connect Google again on the Connectors page and tick every box.",
  });
  const filter = { from: "a", archive: true, confirm };
  expect(
    (await errorOf(call("gmail_create_filter", filter, some))).message,
  ).toContain("Gmail settings and filters");
  // Listing filters only needs Gmail itself.
  expect((await call("gmail_list_filters", {}, some)).filters).toHaveLength(1);

  expect(await status(some)).toEqual({
    account: "me@example.com",
    access: "Gmail, Google Calendar",
    notGranted:
      "Not allowed: Gmail settings and filters, changing calendar events, Google Drive, changing files in Drive",
    timeZone: "America/New_York",
    storage: null,
  });
  expect(await status(everything)).toMatchObject({
    notGranted: null,
    storage: "1.5 GB used of 16.1 GB",
  });
});

test("a sign-in from before the longer list does all that it did, and says what's new", async () => {
  const before = contextWith(accessTo(OLD_SCOPES));
  for (const [name, input] of [
    ["drive_list_files", {}],
    ["drive_list_folders", {}],
    ["drive_list_shared_drives", {}],
    ["drive_download_file", { file: "Invoice.pdf" }],
    ["drive_export_file", { file: "Budget", format: "csv" }],
    ["calendar_list_calendars", {}],
    ["gmail_list_filters", {}],
  ] as const) {
    expect(await call(name, input, before)).toEqual(await call(name, input));
  }
  expect(await status(before)).toEqual({
    ...(await status(everything)),
    access: "Gmail, Gmail settings and filters, Google Calendar, Google Drive",
    notGranted:
      "Not allowed: changing calendar events, changing files in Drive",
  });
});

test("a sign-in that ended says what to do", async () => {
  const ended = contextWith("ya29.x");
  const refused = {
    code: "unauthorized",
    message:
      "Google doesn't accept this sign-in. Connect Google again on the Connectors page.",
  };
  expect(await errorOf(call("gmail_get_profile", {}, ended))).toEqual(refused);
  expect(await errorOf(status(ended))).toEqual(refused);
});

test("the sign-in checks who answered, and needs a box and a client that Google knows", async () => {
  if (connection?.kind !== "oauth") throw new Error("Google has no OAuth.");
  const client = {
    app: GOOGLE_CLIENT,
    settings: {},
    redirectUri: "https://tools.example.com/connectors/google/callback",
  };
  const verifier = "verifier";
  const challenge = new Bun.CryptoHasher("sha256")
    .update(verifier)
    .digest("base64url");
  const page = await connection.signInPage(client, {
    state: "state",
    challenge,
  });
  const exchange = (granted?: string[], issuer?: string) => {
    const back = new URL(approve(page, granted)).searchParams;
    const code = back.get("code") ?? "";
    return connection.exchange(client, {
      code,
      issuer: issuer ?? back.get("iss") ?? undefined,
      verifier,
    });
  };

  const seen = intercept(() => undefined);
  expect(await errorOf(exchange(undefined, "https://evil.example"))).toEqual({
    code: "unauthorized",
    message: "That code didn't come from Google.",
  });
  expect(seen).toEqual([]);
  expect((await errorOf(exchange(["openid"]))).message).toContain(
    "No box was ticked",
  );

  const { refreshToken = "", expiresIn } = await exchange();
  expect(expiresIn).toBe(3599);
  // Google keeps the refresh token, so it leaves it out.
  const renewed = await connection.refresh(client, refreshToken);
  expect(renewed.refreshToken).toBeUndefined();
  const context = contextWith(renewed.accessToken);
  expect(await status(context)).toMatchObject({ account: "me@example.com" });

  const wrong = { ...GOOGLE_CLIENT, clientSecret: "wrong" };
  const rejected =
    "Google rejected this server's client ID or secret. The owner replaces them where it's deployed.";
  for (const asking of [
    connection.app?.check(wrong),
    connection.refresh({ ...client, app: wrong }, refreshToken),
  ]) {
    expect((await errorOf(Promise.resolve(asking))).message).toBe(rejected);
  }
  await connection.app?.check(GOOGLE_CLIENT);

  // A token that ran out already, next to one that hasn't.
  await connection.revoke(client, { accessToken: "ya29.old", refreshToken });
  expect((await errorOf(status(context))).code).toBe("unauthorized");
  await connection.revoke(client, { accessToken: "ya29.old", refreshToken });
});

test("reads are tried again, and writes only when Google did nothing", async () => {
  let failures = 1;
  let seen = intercept(({ url }) =>
    url.endsWith("/profile") && failures-- > 0
      ? refusal(503, "backendError")
      : undefined,
  );
  await call("gmail_get_profile");
  expect(seen).toHaveLength(2);
  restore();

  const label = { name: "Once", confirm };
  seen = intercept(({ method }) =>
    method === "POST" ? refusal(503, "backendError") : undefined,
  );
  const failed = await errorOf(call("gmail_create_label", label));
  expect(failed.code).toBe("upstream");
  expect(failed.message).toContain("may have been saved");
  expect(seen).toHaveLength(1);
  restore();

  seen = intercept(({ method }) =>
    method === "POST" ? refusal(403, "userRateLimitExceeded") : undefined,
  );
  expect((await errorOf(call("gmail_create_label", label))).code).toBe(
    "rate_limited",
  );
  expect(seen).toHaveLength(3);
});

test("an API that is off in Google Cloud is named", async () => {
  intercept(({ url }) =>
    url.includes("/drive/") ? refusal(403, "accessNotConfigured") : undefined,
  );
  expect((await errorOf(call("drive_list_files"))).message).toBe(
    "The Google Drive API is off in the Google Cloud project. The owner turns it on there.",
  );
});

test("an unexpected answer is an error, without what was in it", async () => {
  intercept(({ url }) =>
    url.endsWith("/profile") ? Response.json({ secret: "private" }) : undefined,
  );
  expect(await errorOf(call("gmail_get_profile"))).toEqual({
    code: "upstream",
    message: "Google sent an unexpected response.",
  });
});
