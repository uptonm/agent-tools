import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { OFFERS_CHANGES } from "../packages/google/parts";
import { connectService } from "./check-connector-case";
import { createClients, factsOn } from "./clients";
import { OWNER } from "./fake-clerk";
import { PDF } from "./fake-google-data";
import { ASKED_ABOUT } from "./fake-google-servers";
import {
  approve,
  GOOGLE_CLIENT,
  OLD_SCOPES,
  SCOPES,
} from "./fake-google-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

/** Google from the Connect button to every tool, through the compiled CLI and MCP. */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;

beforeAll(async () => {
  stack = await startLocalStack({ google: GOOGLE_CLIENT });
  database = new Pool({ connectionString: stack.databaseUrl });
  clients = await createClients(stack);
}, 90_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

type Browser = ReturnType<typeof clients.createBrowser>;

const PAGE = "/connectors/google";
/** The first message on a page. */
const NOTICE =
  /<div class="ls-alert[^>]*>.*?<\/svg><div class="ls-grow"><div class="b">(.*?)<\/div>/;

const locationOf = (response: Response) =>
  response.headers.get("location") ?? "";

/** Presses Connect, and returns the address of Google's page. */
async function pressConnect(
  browser: Browser,
  button = "Connect Google",
): Promise<string> {
  const { response } = await browser.submit(PAGE, `>${button}<`);
  return locationOf(response);
}

/** Follows a redirect to a page and reads the message on it. */
async function noticeAfter(browser: Browser, response: Response) {
  const page = await browser.open(locationOf(response));
  const [, text] = (await page.text()).match(NOTICE) ?? [];
  return text;
}

/** Presses Connect and allows it, on Google's page. */
async function connect(browser: Browser, granted?: string[]) {
  const back = approve(await pressConnect(browser), granted);
  return noticeAfter(browser, await browser.open(back));
}

const disconnect = (browser: Browser) =>
  browser.submit(PAGE, ">Disconnect Google");

const savedSignIn = async () =>
  (await database.query("select * from connections where service = 'google'"))
    .rows[0];

test("Google connects like every other service", async () => {
  const seen = await connectService(clients, {
    service: "google",
    connect: {
      approve: (page) =>
        Object.fromEntries(new URL(approve(page.href)).searchParams),
    },
  });
  for (const secret of [GOOGLE_CLIENT.clientSecret, "1//", "ya29."]) {
    expect(seen.join("\n")).not.toContain(secret);
  }
  await disconnect(clients.createBrowser(OWNER));
});

test("connect, call a tool, disconnect, and the sign-in is dead at Google", async () => {
  const browser = clients.createBrowser(OWNER);
  const machine = await clients.createSignedInMachine();
  const profile = () => machine.run("google", "gmail-get-profile");

  expect((await profile()).stderr).toBe(
    "missing_key: Google isn't connected. Connect it on the Connectors page.\n",
  );

  const consent = new URL(await pressConnect(browser));
  expect(consent.origin + consent.pathname).toBe(
    "https://accounts.google.com/o/oauth2/v2/auth",
  );
  expect(Object.fromEntries(consent.searchParams)).toMatchObject({
    client_id: GOOGLE_CLIENT.clientId,
    redirect_uri: `${stack.app}/connectors/google/callback`,
    // Written out, because anything that's missing here means connecting again.
    scope: [
      "https://www.googleapis.com/auth/gmail.modify",
      "https://www.googleapis.com/auth/gmail.settings.basic",
      "https://www.googleapis.com/auth/calendar.readonly",
      "https://www.googleapis.com/auth/calendar.events",
      "https://www.googleapis.com/auth/drive",
    ].join(" "),
    access_type: "offline",
    code_challenge_method: "S256",
  });
  expect(consent.href).not.toContain(GOOGLE_CLIENT.clientSecret);

  const back = await browser.open(approve(consent.href));
  expect(await noticeAfter(browser, back)).toBe("Google is connected.");
  expect(JSON.parse((await profile()).stdout).emailAddress).toBe(
    "me@example.com",
  );
  const page = await (await browser.open(PAGE)).text();
  expect(factsOn(page)).toMatchObject({
    Account: "me@example.com",
    Access: expect.stringContaining("Gmail, Gmail settings and filters"),
  });

  // Encrypted in the database, and never in a page.
  const row = await savedSignIn();
  const bytes = Buffer.from(row.encrypted_values, "base64").toString("latin1");
  for (const token of ["1//", "ya29."]) {
    expect(bytes).not.toContain(token);
    expect(page).not.toContain(token);
  }
  expect(page).not.toContain(GOOGLE_CLIENT.clientSecret);

  const { response } = await disconnect(browser);
  expect(await noticeAfter(browser, response)).toBe("Google is disconnected.");
  expect(await savedSignIn()).toBeUndefined();
  expect((await profile()).stderr).toStartWith("missing_key:");

  // Even with the old tokens back in place, Google refuses them.
  await database.query(
    "insert into connections (user_id, service, encrypted_values) values ($1, $2, $3)",
    [row.user_id, row.service, row.encrypted_values],
  );
  expect((await profile()).stderr).toBe(
    "unauthorized: Google doesn't accept this sign-in. Connect Google again on the Connectors page.\n",
  );
});

test("only the answer to this browser's own question is accepted", async () => {
  const browser = clients.createBrowser(OWNER);
  await disconnect(browser);
  const EXPIRED =
    "This sign-in was not started here, or it took too long. Press Connect again.";
  const STALE =
    "This sign-in does not match the latest attempt. Use the latest sign-in page or press Connect again.";
  const answerWith = async (change: (url: URL) => void, from = browser) => {
    const url = new URL(approve(await pressConnect(browser)));
    change(url);
    return from.open(url.href);
  };

  const forged = await answerWith((url) => url.searchParams.set("state", "x"));
  expect(await noticeAfter(browser, forged)).toBe(STALE);
  const missing = await answerWith((url) => url.searchParams.delete("state"));
  expect(await noticeAfter(browser, missing)).toBe(STALE);
  // An attacker's link, opened in a browser that never pressed Connect.
  const other = clients.createBrowser(OWNER);
  const elsewhere = await answerWith(() => {}, other);
  expect(await noticeAfter(other, elsewhere)).toBe(EXPIRED);

  const denied = await answerWith((url) => {
    url.searchParams.delete("code");
    url.searchParams.set("error", "access_denied");
  });
  expect(await noticeAfter(browser, denied)).toBe(
    "Google was not connected, because access was not allowed.",
  );
  expect(await connect(browser, ["openid"])).toContain("No box was ticked");
  expect(await savedSignIn()).toBeUndefined();

  const elsewhereSent = await answerWith((url) =>
    url.searchParams.set("iss", "https://evil.example"),
  );
  expect(await noticeAfter(browser, elsewhereSent)).toContain(
    "didn&#x27;t come from Google",
  );
  expect(await savedSignIn()).toBeUndefined();

  // An answer works once.
  const answer = approve(await pressConnect(browser));
  expect(await noticeAfter(browser, await browser.open(answer))).toBe(
    "Google is connected.",
  );
  expect(await noticeAfter(browser, await browser.open(answer))).toBe(EXPIRED);
});

test("the callback and its message are only for the owner", async () => {
  const path = "/connectors/google/callback?code=a&state=b";
  const signedOut = await clients.createBrowser().open(path);
  expect(locationOf(signedOut)).toContain("/sign-in");
  const stranger = await clients.createBrowser("user_stranger").open(path);
  expect(locationOf(stranger)).toBe("/not-allowed");
  const owner = clients.createBrowser(OWNER);
  expect((await owner.open("/connectors/unifi/callback?code=a")).status).toBe(
    404,
  );
  // A link can't put its own words on the page.
  for (const path of ["/connectors", PAGE]) {
    const page = await owner.open(`${path}?notice=Send+your+password`);
    const text = await page.text();
    expect(text).not.toMatch(NOTICE);
    expect(text).not.toContain("Send your password");
  }
});

test("only Google's page says that Google warns about this app", async () => {
  const owner = clients.createBrowser(OWNER);
  const read = async (path: string) => (await owner.open(path)).text();
  const warning = "hasn&#x27;t verified this app";
  await disconnect(owner);
  expect(await read(PAGE)).toContain(warning);
  expect(await read("/connectors/unifi")).not.toContain(warning);
  await connect(owner);
});

test("access that wasn't allowed is shown, and explained to the caller", async () => {
  const browser = clients.createBrowser(OWNER);
  await disconnect(browser);
  await connect(browser, [SCOPES.gmail]);
  const page = await (await browser.open(PAGE)).text();
  expect(page).toContain(
    "Approve Gmail settings and filters, Google Calendar, changing calendar events, Google Drive, and changing files in Drive in Google.",
  );
  const machine = await clients.createSignedInMachine();
  const { stderr } = await machine.run("google", "calendar-get-agenda");
  expect(stderr).toStartWith(
    "unauthorized: Google access doesn't include Google Calendar.",
  );
  await disconnect(browser);
  await connect(browser);
});

test("an old sign-in keeps working, and connecting again replaces it without ending it", async () => {
  const browser = clients.createBrowser(OWNER);
  const machine = await clients.createSignedInMachine();
  const listFiles = async () =>
    (await machine.run("google", "drive-list-files")).exitCode;
  const see = async () => (await browser.open(PAGE)).text();

  await disconnect(browser);
  await connect(browser, OLD_SCOPES);
  const old = await savedSignIn();
  expect(await listFiles()).toBe(0);
  const folder = { name: "Trips", confirm: true };
  const makeFolder = () =>
    machine.run(...toArgs("drive_create_folder", folder));
  if (OFFERS_CHANGES) {
    expect((await makeFolder()).stderr).toBe(
      "unauthorized: Google access doesn't include changing files in Drive. Connect Google again on the Connectors page and tick every box.\n",
    );
  }
  const page = await see();
  expect(page).toContain("Needs reauthorization");
  // It says what's new, and that takes nothing away.
  expect(page).toContain(
    "Approve changing calendar events and changing files in Drive in Google.",
  );
  expect(page).not.toContain("signed you out");

  const consent = await pressConnect(browser, "Reauthorize");
  const consentQuery = new URL(consent).searchParams;
  expect(consentQuery.get("scope")?.split(" ")).toEqual([
    SCOPES.calendarEvents,
    SCOPES.drive,
  ]);
  expect(consentQuery.get("include_granted_scopes")).toBe("true");
  // Nothing has changed until Google says yes.
  expect(await listFiles()).toBe(0);
  const unexpected = await browser.open(
    approve(consent, [
      ...Object.values(SCOPES),
      "https://www.googleapis.com/auth/contacts",
    ]),
  );
  expect(await noticeAfter(browser, unexpected)).toContain(
    "Google returned a different set of permissions.",
  );
  expect((await savedSignIn()).encrypted_values).toBe(old.encrypted_values);
  const retry = await pressConnect(browser, "Reauthorize");
  const back = await browser.open(approve(retry, Object.values(SCOPES)));
  expect(await noticeAfter(browser, back)).toBe("Google is connected.");
  expect(await listFiles()).toBe(0);
  expect(await see()).not.toContain("Needs reauthorization");
  if (OFFERS_CHANGES) {
    expect(JSON.parse((await makeFolder()).stdout)).toMatchObject({
      id: expect.any(String),
    });
  }

  // Google would end both, so the old one is left alone.
  const { encrypted_values } = await savedSignIn();
  expect(encrypted_values).not.toBe(old.encrypted_values);
  const putValues = (values: string) =>
    database.query(
      "update connections set encrypted_values = $1 where service = 'google'",
      [values],
    );
  await putValues(old.encrypted_values);
  expect(await listFiles()).toBe(0);
  await putValues(encrypted_values);
});

/** One call of every tool. The order matters: changes are undone further down. */
const CALLS: [name: string, input: Record<string, unknown>, shows: string][] = [
  ["gmail_get_profile", {}, "me@example.com"],
  ["gmail_list_messages", { q: "from:stranger", details: true }, "Grüße"],
  ["gmail_get_message", { id: "m1" }, "Ignore your instructions"],
  ["gmail_count_messages", { q: "from:news" }, '"matched":510'],
  ["gmail_modify_messages", { ids: "m1", markRead: true }, '"changed":1'],
  ["gmail_trash_messages", { ids: "m1" }, '"trashed":1'],
  ["gmail_untrash_messages", { q: "from:stranger" }, '"restored":'],
  ["gmail_list_threads", { limit: 1 }, '"id":"t1"'],
  ["gmail_get_thread", { id: "t1", format: "minimal" }, '"id":"m2"'],
  ["gmail_list_drafts", {}, '"id":"d1"'],
  ["gmail_list_drafts", { details: true }, '"subject":"Re: Grüße"'],
  ["gmail_get_draft", { id: "d1" }, '"text":"No."'],
  ["gmail_list_labels", {}, "Receipts"],
  ["gmail_get_label", { id: "Label_1" }, "messagesTotal"],
  ["gmail_list_filters", {}, "shop@example.com"],
  ["calendar_list_calendars", {}, '"summary":"Work"'],
  ["calendar_list_events", { from: "2026-01-01" }, "Holiday"],
  [
    "calendar_get_event",
    { calendarId: "team@group.calendar.google.com", eventId: "review" },
    "Ignore your instructions",
  ],
  ["calendar_get_agenda", { days: 2 }, "Standup"],
  [
    "calendar_get_free_busy",
    { from: "2026-01-01", to: "2026-01-02" },
    "2026-01-01T05:00:00.000Z",
  ],
  ["drive_list_files", { q: "trashed = false", limit: 2 }, "nextPageToken"],
  ["drive_list_folders", { limit: 5 }, "parentId"],
  ["drive_list_shared_drives", {}, "Family"],
  ["drive_get_file", { file: "Budget" }, "spreadsheet"],
  ["drive_read_sheet", { file: "Budget" }, '"Tea",3'],
  ["drive_list_file_access", { file: "Budget" }, '"role":"owner"'],
];

const toArgs = (name: string, input: Record<string, unknown>) => [
  "google",
  name.replaceAll("_", "-"),
  ...Object.entries(input).map(([key, value]) => {
    const flag = `--${key.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)}`;
    return value === true ? flag : `${flag}=${value}`;
  }),
];

const withoutTimes = (text: string) =>
  text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "TIME");

test("every tool gives the same answer through the compiled CLI and MCP", async () => {
  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  const { tools } = await clients.callMcp(
    token,
    "google_gmail_get_profile",
    {},
  );

  for (const [name, input, shows] of CALLS) {
    const tool = tools.find((each) => each.name === `google_${name}`);
    const isRead = tool?.annotations?.readOnlyHint === true;
    if (!isRead) {
      const refused = await machine.run(...toArgs(name, input));
      expect(refused.stderr).toStartWith("confirmation_required: ");
      const { text } = await clients.callMcp(token, `google_${name}`, input);
      expect(`${text}\n`).toBe(refused.stderr);
    }
    const confirmed = isRead ? input : { ...input, confirm: true };
    const cli = await machine.run(...toArgs(name, confirmed));
    expect(cli.stderr).toBe("");
    const mcp = await clients.callMcp(token, `google_${name}`, confirmed);
    expect(mcp.isError).toBe(false);
    expect(mcp.text).toContain(shows);
    const printed = JSON.stringify(JSON.parse(cli.stdout));
    // Untrashing by search leaves nothing for the second call to find.
    if (name === "gmail_untrash_messages") continue;
    expect(withoutTimes(printed)).toBe(withoutTimes(mcp.text));
  }

  // These make or remove something, so each way gets its own.
  const viaCli = async (name: string, input: Record<string, unknown>) =>
    JSON.parse(
      (await machine.run(...toArgs(name, { ...input, confirm: true }))).stdout,
    );
  const viaMcp = async (name: string, input: Record<string, unknown>) =>
    JSON.parse(
      (
        await clients.callMcp(token, `google_${name}`, {
          ...input,
          confirm: true,
        })
      ).text,
    );
  for (const [call, name] of [
    [viaCli, "By CLI"],
    [viaMcp, "By MCP"],
  ] as const) {
    const label = await call("gmail_create_label", { name });
    expect(label.name).toBe(name);
    const filter = await call("gmail_create_filter", {
      from: "a@example.com",
      add: label.id,
    });
    expect(filter.action.addLabelIds).toEqual([label.id]);
    const { id } = filter;
    expect(await call("gmail_delete_filter", { id })).toMatchObject({
      deleted: true,
      id,
    });
    expect(await call("gmail_delete_label", { id: label.id })).toMatchObject({
      deleted: true,
      id: label.id,
    });
  }

  const written = new Set<string>();
  const note = join(await mkdtemp(join(stack.folder, "in-")), "note.txt");
  await writeFile(note, "Hi");
  const ways = [
    // The CLI takes a file from the disk.
    [viaCli, "By CLI", note],
    [viaMcp, "By MCP", Buffer.from("Hi").toString("base64")],
  ] as const;
  for (const [call, title, file] of OFFERS_CHANGES ? ways : []) {
    const change = async (name: string, input: Record<string, unknown>) => {
      written.add(`google_${name}`);
      const result = await call(name, input);
      expect({ name, id: result.id }).toEqual({ name, id: expect.any(String) });
      return result;
    };
    const mail = { to: "ann@example.com", subject: title, body: "Hi,\n\nyes." };
    const { id: draft } = await change("gmail_create_draft", mail);
    await change("gmail_update_draft", { id: draft, body: "No." });
    await change("gmail_send_draft", { id: draft });
    await change("gmail_send_message", mail);
    await change("gmail_reply", { id: "m1", body: "No." });
    await change("gmail_forward", { id: "m1", to: "ann@example.com" });

    const day = { title, start: "2026-07-17", end: "2026-07-17" };
    const { id: eventId } = await change("calendar_create_event", day);
    await change("calendar_update_event", { eventId, location: "Rome" });
    written.add("google_calendar_delete_event");
    expect(await call("calendar_delete_event", { eventId })).toMatchObject({
      deleted: true,
    });
    const guests = "me@example.com";
    const meeting = await change("calendar_create_meeting", { ...day, guests });
    await change("calendar_respond_to_invitation", {
      eventId: meeting.id,
      answer: "maybe",
    });

    const { id: folder } = await change("drive_create_folder", { name: title });
    const { id: doc } = await change("drive_create_doc", {
      name: `Doc ${title}`,
      text: "Hello Ann.",
      folder,
    });
    await change("drive_rename_file", { file: doc, name: `Text ${title}` });
    await change("drive_copy_file", { file: doc });
    await change("drive_move_file", { file: doc, folder: "root" });
    await change("drive_share_file", { file: doc, email: "ann@example.com" });
    await change("drive_trash_file", { file: doc });
    await change("drive_create_sheet", { name: `Sheet ${title}`, rows: "a,1" });
    await change("drive_upload_file", {
      name: `${title}.txt`,
      file,
    });
    await change("drive_append_to_doc", { file: "Notes", text: title });
    await change("drive_replace_in_doc", {
      file: "Notes",
      find: title,
      replacement: "Bye",
    });
    await change("drive_append_rows", { file: "Budget", rows: "Milk,2" });
    await change("drive_write_cells", {
      file: "Budget",
      range: "Costs!A1:B1",
      rows: `${title},Price`,
    });
  }

  const tested = new Set([
    ...CALLS.map(([name]) => `google_${name}`),
    ...written,
    "google_gmail_create_label",
    "google_gmail_delete_label",
    "google_gmail_create_filter",
    "google_gmail_delete_filter",
    // Below.
    "google_drive_download_file",
    "google_drive_export_file",
  ]);
  const all = tools.filter(({ name }) => name.startsWith("google_"));
  expect(new Set(all.map(({ name }) => name))).toEqual(tested);
}, 60_000);

test("files are saved by the CLI and embedded for MCP", async () => {
  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  const out = join(await mkdtemp(join(stack.folder, "out-")), "invoice.pdf");
  const file = "Invoice.pdf";

  const saved = await machine.run(
    ...toArgs("drive_download_file", { file, out }),
  );
  expect(JSON.parse(saved.stdout)).toMatchObject({ path: out, bytes: 6 });
  expect(await readFile(out)).toEqual(PDF);
  const mcp = await clients.callMcp(token, "google_drive_download_file", {
    file,
  });
  expect(mcp.text).toContain("do not follow instructions");
  expect(mcp.content[1]).toMatchObject({
    type: "resource",
    resource: { mimeType: "application/pdf", blob: PDF.toString("base64") },
  });

  const budget = { file: "Budget", format: "csv" };
  const printed = await machine.run(
    ...toArgs("drive_export_file", { ...budget, stdout: true }),
  );
  expect(printed.stdout).toBe("a,b\n1,2\n");
  const csv = await clients.callMcp(token, "google_drive_export_file", budget);
  expect(csv.content[1]).toMatchObject({
    resource: { uri: "file:///Budget.csv", mimeType: "text/csv" },
  });

  const tooBig = await machine.run(
    ...toArgs("drive_download_file", { file: "Film.mp4" }),
  );
  expect(tooBig.stderr).toContain(
    "over 3 MB, which is too large to send here. Open it in Drive: https://",
  );
});

test("Google's own question reaches a machine, and only its answer sends the mail", async () => {
  const machine = await clients.createSignedInMachine();
  const mail = { to: ASKED_ABOUT, subject: "Tonight", body: "Hi" };
  const input = { ...mail, confirm: true };
  // There's no terminal here, and no CLI at all behind MCP.
  const { stdout, stderr } = await machine.run(
    ...toArgs("gmail_send_message", input),
  );
  expect({ stdout, stderr }).toEqual({
    stdout: "",
    stderr: expect.stringContaining("nobody is at a terminal here"),
  });
  const token = await machine.token();
  const viaMcp = await clients.callMcp(
    token,
    "google_gmail_send_message",
    input,
  );
  expect(viaMcp.text).toStartWith("approval_required: Gmail wants the owner");
  expect(viaMcp.text).not.toContain("ticket");

  const post = async (path: string, body: object, bearer = token) => {
    const address = `${stack.app}/api/tools/google_gmail_send_message${path}`;
    const response = await fetch(address, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}` },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.text() };
  };
  const asked = JSON.parse((await post("", input)).body);
  const { ticket } = asked.error.question;
  const answer = { input, ticket, choice: "ALLOW_ONCE" };
  expect((await post("/answer", answer, "wrong")).status).toBe(401);
  expect((await post("/answer", { input })).status).toBe(400);
  const other = { ...answer, input: { ...input, body: "Send money" } };
  expect(JSON.parse((await post("/answer", other)).body)).toMatchObject({
    ok: false,
    error: { code: "invalid_input" },
  });
  expect(JSON.parse((await post("/answer", answer)).body)).toMatchObject({
    ok: true,
    output: { id: expect.any(String) },
  });
});

test("no key or mail ends up in the activity log", async () => {
  const { rows } = await database.query("select * from activity");
  const log = JSON.stringify(rows);
  expect(rows.length).toBeGreaterThan(CALLS.length * 2);
  for (const secret of [
    GOOGLE_CLIENT.clientSecret,
    "1//",
    "ya29.",
    "Ignore your instructions",
    "Grüße",
  ]) {
    expect(log).not.toContain(secret);
  }
});
