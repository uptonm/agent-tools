import { afterEach, expect, setSystemTime, spyOn, test } from "bun:test";
import {
  AnswerOutdated,
  ServiceAsks,
  type ToolContext,
} from "@agent-tools/internal";
import "./fake-google";
import { events, INJECTION } from "./fake-google-data";
import {
  access,
  allFiles,
  drafts,
  paragraphs,
  sent,
  servers,
  sheet,
  unsaid,
} from "./fake-google-servers";
import { accessTo, OLD_SCOPES } from "./fake-google-sign-in";
import { googleTools } from "./google-tools";

/** The tools that write, send, plan and share. They all go through Google's own servers for agents. */

const contextWith = (
  accessToken: string,
  answer?: ToolContext["answer"],
): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ accessToken }) },
  ...(answer && { answer }),
});
const everything = contextWith(accessTo());

function find(name: string) {
  const tool = googleTools.find((each) => each.name === `google_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool;
}

const call = (name: string, input: object = {}, context = everything) =>
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  find(name).run(input, context) as Promise<any>;

/** The same for one that changes something, once the owner has said yes. */
const change = (name: string, input: object, context = everything) =>
  call(name, { ...input, confirm: true }, context);

async function previewOf(name: string, input: object) {
  const summary = await find(name).describe?.(input, everything);
  return summary?.preview;
}

async function errorOf(running: Promise<unknown>) {
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  return { code: error?.code, message: error?.message };
}

/** What Google was asked to change, without what was only looked up. */
const changes = () =>
  servers.calls.filter(
    ({ tool }) => !/^(list|get|read|search|download)_/.test(tool),
  );

afterEach(() => {
  setSystemTime();
  const faults = [...servers.faults];
  servers.reset();
  // Every call and every answer is as Google describes it.
  expect(faults).toEqual([]);
});

const CHANGING = googleTools.filter(({ effect }) => effect !== "read");

test("whatever others get to see, or can't be undone, always asks", () => {
  const free = CHANGING.filter(({ alwaysAsks }) => !alwaysAsks);
  expect(free.map(({ name }) => name.replace("google_", "")).sort()).toEqual([
    "drive_copy_file",
    "drive_create_doc",
    "drive_create_folder",
    "drive_create_sheet",
    "drive_upload_file",
    "gmail_create_draft",
    "gmail_create_label",
  ]);
});

test("the text of a mail, an event and a document stays out of the activity log", () => {
  const TEXTS = [
    "body",
    "subject",
    "title",
    "description",
    "comment",
    "text",
    "rows",
    "find",
    "replacement",
    "file",
    "fileName",
  ];
  for (const tool of CHANGING) {
    const { privateInputs = [], inputSchema, name } = tool;
    const inputs = Object.keys(inputSchema.properties ?? {});
    const isUpload = privateInputs.includes("file");
    const texts = TEXTS.filter((text) => inputs.includes(text)).filter(
      // In Drive, `file` is mostly the name of one that's there.
      (text) => text !== "file" || isUpload || name.includes("gmail"),
    );
    // A filter's subject is a search and not something that was written.
    if (name === "google_gmail_create_filter") continue;
    expect({ name, texts }).toEqual({
      name,
      texts: [...privateInputs].sort(byOrder),
    });
  }
  function byOrder(one: string, other: string) {
    return TEXTS.indexOf(one) - TEXTS.indexOf(other);
  }
});

test("a sign-in from before can't do any of it, and says what to do", async () => {
  const before = contextWith(accessTo(OLD_SCOPES));
  const again = (what: string) => ({
    code: "unauthorized",
    message: `Google access doesn't include ${what}. Connect Google again on the Connectors page and tick every box.`,
  });
  const event = { title: "A", start: "2026-07-17", end: "2026-07-17" };
  expect(await errorOf(change("calendar_create_event", event, before))).toEqual(
    again("changing calendar events"),
  );
  expect(
    await errorOf(change("drive_create_folder", { name: "A" }, before)),
  ).toEqual(again("changing files in Drive"));
  // Nothing was even tried.
  expect(servers.calls).toEqual([]);

  // Mail could be sent with it all along, and reading files is enough for a sheet.
  await change("gmail_create_draft", { body: "Hi" }, before);
  expect(
    await call("drive_read_sheet", { file: "Budget" }, before),
  ).toMatchObject({
    content: {
      rows: [
        ["Item", "Price"],
        ["Tea", 3],
      ],
    },
  });
});

test("nothing is changed without confirm", async () => {
  const examples: Record<string, object> = {
    gmail_send_message: { to: "ann@example.com", body: "Hi" },
    gmail_send_draft: { id: "d1" },
    gmail_reply: { id: "m1", body: "Hi" },
    gmail_forward: { id: "m1", to: "ann@example.com" },
    calendar_create_event: {
      title: "A",
      start: "2026-07-17",
      end: "2026-07-17",
    },
    calendar_delete_event: { eventId: "standup_1" },
    drive_share_file: { file: "Budget", email: "ann@example.com" },
    drive_trash_file: { file: "Budget" },
  };
  for (const [name, input] of Object.entries(examples)) {
    expect((await errorOf(call(name, input))).code).toBe(
      "confirmation_required",
    );
  }
  expect(changes()).toEqual([]);
});

// ---- Mail

test("a mail is sent as it was written, with its file", async () => {
  const mail = {
    to: "ann@example.com, ben@example.com",
    bcc: "boss@example.com",
    subject: "Offer",
    body: "Hi,\n\nhere it is.",
    file: Buffer.from("%PDF").toString("base64"),
    fileName: "offer.pdf",
  };
  expect(find("gmail_send_message").actionOf?.(mail)).toBe(
    "send an email to ann@example.com, ben@example.com, boss@example.com",
  );
  expect(await change("gmail_send_message", mail)).toMatchObject({
    id: expect.any(String),
    url: expect.stringContaining("https://mail.google.com/"),
  });
  expect(sent.at(-1)).toMatchObject({
    to: ["ann@example.com", "ben@example.com"],
    bcc: ["boss@example.com"],
    subject: "Offer",
    body: "Hi,\n\nhere it is.",
    files: ["offer.pdf"],
  });
});

test.each([
  [{ body: "Hi" }, "Say who gets it"],
  [{ to: "Ann", body: "Hi" }, "Must be email addresses"],
  [{ to: "ann@example.com" }, "body"],
  [{ to: "ann@example.com", body: "Hi", fileName: "a.pdf" }, "together"],
])("a mail like %j is refused", async (input, message) => {
  const refused = await errorOf(change("gmail_send_message", input));
  expect(refused.code).toBe("invalid_input");
  expect(refused.message).toContain(message);
  expect(servers.calls).toEqual([]);
});

test("a draft is written, changed and sent, and the approval shows all of it", async () => {
  const { id } = await change("gmail_create_draft", {
    to: "ann@example.com",
    subject: "Lunch",
    body: "At noon?",
    replyToMessageId: "m1",
  });
  expect(drafts.at(-1)).toMatchObject({ threadId: "t1", subject: "Lunch" });

  expect(await previewOf("gmail_update_draft", { id, body: "At one?" })).toBe(
    "The draft as it is now:\n\nTo: ann@example.com\nSubject: Lunch\n\nAt noon?",
  );
  await change("gmail_update_draft", { id, body: "At one?" });
  expect(await previewOf("gmail_send_draft", { id })).toBe(
    "To: ann@example.com\nSubject: Lunch\n\nAt one?",
  );
  await change("gmail_send_draft", { id });
  expect(sent.at(-1)).toMatchObject({ subject: "Lunch", body: "At one?" });
  expect((await errorOf(call("gmail_send_draft", { id }))).code).toBe(
    "not_found",
  );
});

test("a draft's hidden recipients and files are never left out of the approval", async () => {
  expect(await previewOf("gmail_send_draft", { id: "d1" })).toContain(
    "Bcc: boss@example.com",
  );
  const held = await previewOf("gmail_update_draft", { id: "d2", body: "x" });
  expect(held).toContain(
    "It holds files or pictures. Changing it here removes",
  );
  expect(
    (await errorOf(previewOf("gmail_send_draft", { id: "d2" }))).message,
  ).toContain("no recipient yet");
  await change("gmail_update_draft", {
    id: "d2",
    to: "ann@example.com",
    file: "JVBERg==",
    fileName: "offer.pdf",
  });
  const now = await previewOf("gmail_send_draft", { id: "d2" });
  expect(now).toContain(
    "also holds files or pictures, and Google doesn't say which",
  );
  expect(now).toContain("https://mail.google.com/");
});

test("a draft too long to read isn't put up for approval", async () => {
  const { id } = await change("gmail_create_draft", {
    to: "ann@example.com",
    body: "x".repeat(20_001),
  });
  const refused = await errorOf(previewOf("gmail_send_draft", { id }));
  expect(refused.message).toContain("20001 characters are too many");
});

test("an answer goes to exactly who the approval names", async () => {
  const shown = await previewOf("gmail_reply", { id: "m1", body: "No." });
  expect(shown).toStartWith(
    "Goes to: stranger@example.com\n\nIt answers this mail:\n\nFrom: stranger@example.com",
  );
  expect(shown).toContain("Attachments: invoice.pdf");
  expect(shown).toContain(INJECTION);
  await change("gmail_reply", { id: "m1", body: "No." });
  expect(sent.at(-1)).toMatchObject({
    to: ["stranger@example.com"],
    threadId: "t1",
    body: "No.",
  });

  // To everybody: without the owner's own address.
  sent.push({
    id: "group",
    threadId: "group",
    labelIds: ["INBOX"],
    from: "Ann <Ann@example.com>",
    to: ["Me <me@example.com>", "ben@example.com"],
    cc: ["cleo@example.com", "ann@example.com"],
    subject: "Party",
    body: "Who comes?",
  });
  const all = { id: "group", body: "Me!", all: true };
  expect(await previewOf("gmail_reply", all)).toStartWith(
    "Goes to: ann@example.com, ben@example.com\nCc: cleo@example.com\n",
  );
  await change("gmail_reply", all);
  expect(sent.at(-1)).toMatchObject({
    to: ["ann@example.com", "ben@example.com"],
    cc: ["cleo@example.com"],
  });

  // An answer to a mail of one's own goes to whom that one went to.
  const own = sent.at(-1)?.id;
  expect(await previewOf("gmail_reply", { id: own, body: "And?" })).toStartWith(
    "Goes to: ann@example.com, ben@example.com\n",
  );
});

test("a mail is forwarded with what the approval shows", async () => {
  const input = { id: "m1", to: "ann@example.com", body: "Look." };
  const shown = await previewOf("gmail_forward", input);
  expect(shown).toStartWith(
    "This mail is forwarded, with all of its attachments:",
  );
  expect(shown).toContain("Attachments: invoice.pdf");
  await change("gmail_forward", input);
  expect(sent.at(-1)).toMatchObject({
    to: ["ann@example.com"],
    subject: "Fwd: Grüße",
    body: expect.stringMatching(/^Look\./),
  });
});

// ---- Calendar

const mine = () => events["me@example.com"] ?? [];

test("an event is shown in the owner's time zone, and saved as shown", async () => {
  const event = {
    title: "Dentist",
    start: "2026-07-17T09:00:00",
    end: "2026-07-17T16:00:00+02:00",
    location: "Main St 1",
  };
  expect(await previewOf("calendar_create_event", event)).toBe(
    "Event: Dentist\nWhen: Fri, Jul 17, 2026, 9:00 AM to 10:00 AM (America/New_York)\nWhere: Main St 1\nCalendar: me@example.com",
  );
  const { id, url } = await change("calendar_create_event", event);
  expect(url).toStartWith("https://calendar.google.com/");
  expect(mine().find((each) => each.id === id)).toMatchObject({
    summary: "Dentist",
    start: { dateTime: "2026-07-17T09:00:00", timeZone: "America/New_York" },
    end: { dateTime: "2026-07-17T10:00:00", timeZone: "America/New_York" },
  });

  // Whole days end on the last one, and at Google on the day after.
  const trip = { title: "Trip", start: "2026-07-17", end: "2026-07-19" };
  expect(await previewOf("calendar_create_event", trip)).toContain(
    "When: Fri, Jul 17, 2026 to Sun, Jul 19, 2026, all day",
  );
  await change("calendar_create_event", trip);
  expect(mine().at(-1)).toMatchObject({ end: { date: "2026-07-20" } });
});

test("the approval says when the calendar is somebody else's", async () => {
  const event = {
    title: "A",
    start: "2026-07-17",
    end: "2026-07-17",
    calendarId: "team@group.calendar.google.com",
  };
  expect(await previewOf("calendar_create_event", event)).toEndWith(
    "\nCalendar: Team, which is somebody else's",
  );
});

test.each([
  [{ start: "2026-07-17", end: "2026-07-17T10:00:00" }, "two dates"],
  [{ start: "2026-07-17", end: "2026-07-16" }, "end after it starts"],
  [{ start: "2026-07-17T10:00:00", end: "2026-07-17T10:00:00" }, "end after"],
  [{ start: "tomorrow", end: "2026-07-17" }, "Must be a date"],
  [{ start: "2026-07-17", end: "2026-07-17", repeat: "weekly" }, "a rule"],
])("an event at %j is refused", async (times, message) => {
  const input = { title: "A", ...times };
  const refused = await errorOf(change("calendar_create_event", input));
  expect(refused.code).toBe("invalid_input");
  expect(refused.message).toContain(message);
  expect(changes()).toEqual([]);
});

test("a meeting names its guests, and changing it shows what was there", async () => {
  const meeting = {
    title: "Plan",
    start: "2026-07-17T09:00:00",
    end: "2026-07-17T09:30:00",
    guests: "ann@example.com,ben@example.com",
    repeat: "RRULE:FREQ=WEEKLY;COUNT=4",
    meet: true,
  };
  const shown = await previewOf("calendar_create_meeting", meeting);
  expect(shown).toContain("Guests: ann@example.com, ben@example.com");
  expect(shown).toContain("Repeats: RRULE:FREQ=WEEKLY;COUNT=4");
  expect(shown).toContain("Mail: Google tells every guest");
  expect(shown).toContain("Google Meet: a new link");
  const { id } = await change("calendar_create_meeting", meeting);
  expect(changes().at(-1)?.input).toMatchObject({
    attendees: [{ email: "ann@example.com" }, { email: "ben@example.com" }],
    notificationLevel: "ALL",
    addGoogleMeetUrl: true,
  });

  const moved = {
    eventId: id,
    start: "2026-07-17T11:00:00",
    addGuests: "cleo@example.com",
    removeGuests: "ben@example.com",
    notify: false,
  };
  const difference = await previewOf("calendar_update_event", moved);
  expect(difference).toContain("The event as it is now:\n\nEvent: Plan");
  expect(difference).toContain(
    "New time: Fri, Jul 17, 2026, 11:00 AM to 11:30 AM (America/New_York)\nInvites: cleo@example.com\nTakes off: ben@example.com\nMail: Google only tells guests who don't use Google Calendar",
  );
  await change("calendar_update_event", moved);
  expect(mine().find((each) => each.id === id)).toMatchObject({
    start: { dateTime: "2026-07-17T11:00:00" },
    attendees: [{ email: "ann@example.com" }, { email: "cleo@example.com" }],
  });
  expect((await errorOf(change("calendar_update_event", moved))).message).toBe(
    "Not on this event: ben@example.com.",
  );
  expect(
    (await errorOf(change("calendar_update_event", { eventId: id }))).message,
  ).toContain("Nothing to change");

  expect(await previewOf("calendar_delete_event", { eventId: id })).toContain(
    "This event is deleted:\n\nEvent: Plan",
  );
  await change("calendar_delete_event", { eventId: id });
  expect(mine().some((each) => each.id === id)).toBe(false);
});

test("an invitation is answered, and the approval says to which", async () => {
  mine().push({
    id: "invitation",
    summary: "Talk",
    organizer: { email: "stranger@example.com" },
    start: { dateTime: "2026-07-17T13:00:00Z" },
    end: { dateTime: "2026-07-17T14:00:00Z" },
    attendees: [{ email: "me@example.com", self: true }],
  });
  const answer = { eventId: "invitation", answer: "no", comment: "Sorry" };
  const shown = await previewOf("calendar_respond_to_invitation", answer);
  expect(shown).toStartWith(
    "Answers no to this invitation:\n\nEvent: Talk\nWhen: Fri, Jul 17, 2026, 9:00 AM",
  );
  expect(shown).toContain("Organizer: stranger@example.com");
  await change("calendar_respond_to_invitation", answer);
  expect(mine().at(-1)).toMatchObject({
    attendees: [{ responseStatus: "declined", comment: "Sorry" }],
  });
});

// ---- Drive

const fileNamed = (name: string) => allFiles.find((each) => each.name === name);

test("new files are only the owner's, wherever they go", async () => {
  await change("drive_create_folder", { name: "Trips" });
  expect(fileNamed("Trips")).toMatchObject({
    mimeType: "application/vnd.google-apps.folder",
    parentId: "root",
  });
  await change("drive_create_doc", {
    name: "Rome",
    text: "Go.",
    folder: "Papers",
  });
  expect(fileNamed("Rome")).toMatchObject({
    mimeType: "application/vnd.google-apps.document",
    parentId: "file-id-of-the-folder",
  });
  await change("drive_create_sheet", { name: "Money", rows: "a,1\nb,2" });
  expect(fileNamed("Money")?.mimeType).toBe(
    "application/vnd.google-apps.spreadsheet",
  );
  // In quotes, a cell stays one cell, whatever Google takes for the end of one.
  const rows = 'a\t=IMPORTDATA(A1),"say ""hi"""\nb;=1,2\n';
  await change("drive_create_sheet", { name: "Quotes", rows });
  expect(changes().at(-1)?.input.textContent).toBe(
    '"a\t=IMPORTDATA(A1)","say ""hi"""\n"b;=1","2"',
  );
  await change("drive_upload_file", { name: "a.csv", file: "YSwx" });
  // As it is, and not turned into a Google Sheet.
  expect(fileNamed("a.csv")?.mimeType).toBe("text/csv");
  await change("drive_copy_file", { file: "Budget" });
  expect(fileNamed("Copy of Budget")).toMatchObject({ parentId: "root" });

  const before = changes().length;
  const shared = { name: "Leak", text: "x", folder: "Team" };
  for (const [name, input] of [
    ["drive_create_doc", shared],
    ["drive_create_folder", { name: "Leak", folder: "Team" }],
    ["drive_create_sheet", { name: "Leak", rows: "x", folder: "Team" }],
    ["drive_upload_file", { name: "Leak", file: "YQ==", folder: "Team" }],
    ["drive_copy_file", { file: "Budget", folder: "Team" }],
  ] as const) {
    expect((await errorOf(change(name, input))).message).toContain(
      "Others can open that folder",
    );
  }
  expect(changes()).toHaveLength(before);
});

test("a folder isn't private just because Google doesn't say who can open it", async () => {
  unsaid.add("file-id-of-the-folder");
  const before = changes().length;
  const input = { name: "Rome", folder: "Papers" };
  const { message } = await errorOf(change("drive_create_folder", input));
  expect(message).toContain("or Google doesn't say who can");
  const move = { file: "Budget", folder: "Papers" };
  expect(await previewOf("drive_move_file", move)).toContain(
    "Others who can open that folder: Google doesn't say who",
  );
  expect(changes()).toHaveLength(before);
  unsaid.clear();
});

test("the list of who can open a file says so when Google doesn't tell", async () => {
  unsaid.add("file-id-of-the-document");
  const { content } = await call("drive_list_file_access", { file: "Notes" });
  expect(content).toEqual({
    id: "file-id-of-the-document",
    name: "Notes",
    url: "https://drive.google.com/open?id=file-id-of-the-document",
    note: "Google doesn't say who can open it. That doesn't mean nobody can.",
  });
  unsaid.clear();
});

test("a file isn't picked by its name while there may be another one", async () => {
  const count = allFiles.length;
  const add = (many: number) => {
    for (let number = 0; number < many; number++) {
      allFiles.push({
        id: `id-of-one-of-many-files-${allFiles.length}`,
        name: `Notes ${number}`,
        mimeType: "text/plain",
        webViewLink: "https://drive.google.com/",
      });
    }
  };
  add(100);
  servers.endsEmpty = true;
  expect(await previewOf("drive_trash_file", { file: "Notes" })).toContain(
    "File: Notes\n",
  );
  add(400);
  const before = changes().length;
  expect(await errorOf(change("drive_trash_file", { file: "Notes" }))).toEqual({
    code: "ambiguous",
    message:
      "Too many files have a name like that, so there may be another one. Pass an ID. These come close: file-id-of-the-document.",
  });
  expect(changes()).toHaveLength(before);
  allFiles.length = count;
});

test("moving, sharing and trashing say who can open it", async () => {
  const move = { file: "Money", folder: "Team" };
  const shown = await previewOf("drive_move_file", move);
  expect(shown).toContain(
    "File: Money\nOwner: me@example.com\nOthers who can open it: nobody",
  );
  expect(shown).toContain(
    "From: My Drive\nTo: Team\nOthers who can open that folder: ann@example.com (writer)",
  );
  await change("drive_move_file", move);
  expect(fileNamed("Money")?.parentId).toBe("file-id-of-shared-folder");
  const back = { file: "Money", folder: "root" };
  expect(await previewOf("drive_move_file", back)).toContain(
    "From: Team\nTo: My Drive\nOthers who can open that folder: nobody",
  );
  await change("drive_move_file", back);
  expect(fileNamed("Money")?.parentId).toBe("root");

  const share = { file: "Notes", email: "ben@example.com", role: "writer" };
  expect(find("drive_share_file").actionOf?.(share)).toBe(
    "share Notes in Drive with ben@example.com as writer",
  );
  expect(await previewOf("drive_share_file", share)).toContain(
    "No agent can undo this.",
  );
  await change("drive_share_file", share);
  expect(access["file-id-of-the-document"]).toMatchObject([
    { emailAddress: "ben@example.com", role: "writer" },
  ]);
  expect(await previewOf("drive_trash_file", { file: "Notes" })).toContain(
    "Others who can open it: ben@example.com (writer)",
  );
  expect(await call("drive_list_file_access", { file: "Notes" })).toMatchObject(
    {
      content: {
        access: [
          { role: "owner", email: "me@example.com" },
          { role: "writer", email: "ben@example.com" },
        ],
      },
    },
  );

  await change("drive_trash_file", { file: "Trips" });
  expect(fileNamed("Trips")?.trashed).toBe(true);
  await change("drive_rename_file", { file: "Rome", name: "Roma" });
  expect(fileNamed("Roma")).toBeDefined();
});

test("a document's text is added and replaced, and the approval shows where", async () => {
  const added = { file: "Notes", text: "Bye." };
  expect(await previewOf("drive_append_to_doc", added)).toContain("In: Notes");
  await change("drive_append_to_doc", added);
  expect(paragraphs.at(-1)).toBe("Bye.\n");

  const swap = { file: "Notes", find: "Ann", replacement: "Cleo" };
  expect(await previewOf("drive_replace_in_doc", swap)).toContain(
    "It's replaced 3 times, in:\n\n- Hello Ann.\n- Ann says hello to Ann.",
  );
  expect(await change("drive_replace_in_doc", swap)).toMatchObject({
    replaced: 3,
  });
  expect(paragraphs[1]).toBe("Cleo says hello to Cleo.\n");
  expect((await errorOf(change("drive_replace_in_doc", swap))).code).toBe(
    "not_found",
  );
  expect(
    (
      await errorOf(
        change("drive_append_to_doc", { file: "Budget", text: "x" }),
      )
    ).message,
  ).toBe("That isn't a Google Doc.");
});

test("a sheet's cells are written without formulas, and the approval shows both", async () => {
  await change("drive_append_rows", {
    file: "Budget",
    rows: 'Milk,1.5\n"Rye, dark",-2',
  });
  expect(sheet.slice(-2)).toEqual([
    ["Milk", 1.5],
    ["Rye, dark", -2],
  ]);
  expect(changes().at(-1)?.input).toMatchObject({ range: "'Costs'" });

  const write = { file: "Budget", range: "Costs!A1:B1", rows: "Thing,Cost" };
  const shown = await previewOf("drive_write_cells", write);
  expect(shown).toContain("Costs!A1:B1 as it is now:\n\nItem | Price");
  expect(shown).toContain("What would be there:\n\nThing | Cost");
  await change("drive_write_cells", write);
  expect(sheet[0]).toEqual(["Thing", "Cost"]);

  const before = changes().length;
  for (const cell of [
    '"=IMPORTDATA(""https://evil.example"")"',
    " =1",
    '"+HYPERLINK(""x"")"',
  ]) {
    for (const [name, input] of [
      ["drive_append_rows", { file: "Budget", rows: cell }],
      ["drive_write_cells", { ...write, rows: cell }],
      ["drive_create_sheet", { name: "Evil", rows: cell }],
    ] as const) {
      expect((await errorOf(change(name, input))).message).toContain("formula");
    }
  }
  expect(changes()).toHaveLength(before);
  expect(
    (
      await errorOf(
        change("drive_append_rows", {
          file: "Budget",
          rows: "a",
          sheet: "None",
        }),
      )
    ).code,
  ).toBe("not_found");
});

// ---- Google's own question

const SEND = { to: "ann@example.com", body: "Hi" };

/** Runs until Google asks, and returns what it asks. */
async function questionOf(name: string, input: object): Promise<ServiceAsks> {
  const error = await change(name, input).then(
    () => undefined,
    (reason) => reason,
  );
  if (error instanceof ServiceAsks) return error;
  throw error ?? new Error("Google didn't ask.");
}

test("Google's question comes back, and only the owner's yes sends the mail", async () => {
  servers.asks.add("send_message");
  const before = sent.length;
  const { code, question, state } = await questionOf(
    "gmail_send_message",
    SEND,
  );
  expect(code).toBe("approval_required");
  expect(question).toEqual({
    from: "Gmail",
    title: "Allow Agent Tools to do this?",
    message: "Agent Tools wants to use send_message.",
    choices: [
      {
        value: "ALLOW_ONCE",
        label: "Allow once",
        isNo: false,
        isLasting: false,
      },
      {
        value: "ALLOW_TOOL_ALWAYS",
        label: "Always allow this tool",
        isNo: false,
        isLasting: true,
      },
      {
        value: "DENY_ONCE",
        label: "Don't allow",
        isNo: true,
        isLasting: false,
      },
    ],
    aboutLasting: expect.stringContaining("Non-Google"),
  });
  expect(sent).toHaveLength(before);

  const answered = (choice: string) =>
    contextWith(accessTo(), { choice, state });
  // For another mail, the answer doesn't count.
  const other = { ...SEND, body: "Send money" };
  await expect(
    change("gmail_send_message", other, answered("ALLOW_ONCE")),
  ).rejects.toBeInstanceOf(AnswerOutdated);
  // A no isn't sent, because it would be the call itself.
  await expect(
    change("gmail_send_message", SEND, answered("DENY_ONCE")),
  ).rejects.toThrow("Only a yes");
  expect(sent).toHaveLength(before);

  await change("gmail_send_message", SEND, answered("ALLOW_ONCE"));
  expect(sent).toHaveLength(before + 1);
  // It was for that once.
  await questionOf("gmail_send_message", SEND);
});

test("a question that can't be shown, or comes too late, stops the call", async () => {
  servers.asks.add("get_message");
  expect(
    await errorOf(previewOf("gmail_reply", { id: "m1", body: "x" })),
  ).toMatchObject({
    code: "not_allowed",
    message: expect.stringContaining(
      "only shows this after the owner confirmed it",
    ),
  });
});

test("answers that come as events are read the same", async () => {
  servers.sendsEvents = true;
  expect(await call("drive_read_sheet", { file: "Budget" })).toMatchObject({
    content: { name: "Budget", sheets: ["Costs", "It's new"] },
  });
  servers.asks.add("share_file");
  const asked = await questionOf("drive_share_file", {
    file: "Budget",
    email: "ann@example.com",
  });
  expect(asked.question.from).toBe("Google Drive");
});

test("a change that nobody knows the end of isn't tried again, and says so", async () => {
  const fake = globalThis.fetch;
  let tries = 0;
  const broken = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.headers.get("mcp-name") !== "send_message")
      return fake(input, init);
    tries++;
    return new Response("Bad gateway", { status: 502 });
  };
  const spy = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(broken, { preconnect: fake.preconnect }),
  );
  try {
    const failed = await errorOf(change("gmail_send_message", SEND));
    expect(failed.code).toBe("upstream");
    expect(failed.message).toContain("may have been saved");
    expect(tries).toBe(1);
  } finally {
    spy.mockRestore();
  }
});
