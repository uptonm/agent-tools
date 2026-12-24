import { expect, test } from "bun:test";
import { catalog as offered } from "@agent-tools/catalog";
import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { json } from "../packages/assistant/tools/inputs";
import { proxied } from "../packages/cloudflare/tools/inputs";
import { list } from "../packages/google/tools/inputs";
import { issueRef, text } from "../packages/linear/tools/inputs";
import { CLOUDFLARE_CASES } from "./cloudflare-cases";
import { CONNECTOR_CASES } from "./connector-cases";
import { GITHUB_CHANGES } from "./github-cases";
import { changesThroughServers } from "./google-tools";
import { HOME_LAB_CASES } from "./home-lab-cases";
import { callsOf } from "./tool-case";

// What the owner is shown has to be what runs, not what the agent typed.

const context = { userId: "user_owner", keys: { read: async () => ({}) } };

/** With every kind of input that a tool changes before it uses it. */
const tool = defineTool({
  name: "linear_replace_note",
  description: "",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    issue: issueRef.optional(),
    body: text().optional(),
    labels: list().optional(),
    data: json.optional(),
    proxied,
    count: z.int().default(3),
  }),
  action: () => "replace a note",
  run: async (values) => values,
});

test.each([
  ["spaces around a text", { body: "  Ship it. \n" }, { body: "Ship it." }],
  ["spaces inside it stay", { body: "a  b" }, { body: "a  b" }],
  ["a reference", { issue: " eng-18 " }, { issue: "ENG-18" }],
  ["a list", { labels: " a ,, b,a" }, { labels: "a,b" }],
  ["JSON", { data: ' { "a" : 1 } ' }, { data: '{"a":1}' }],
  [
    "a key that's there twice",
    { data: '{"entity_id":"light.kitchen","entity_id":"lock.front"}' },
    { data: '{"entity_id":"lock.front"}' },
  ],
  [
    "letters that are written as something else",
    { data: String.raw`{"entity_id":"\u006cock.front"}` },
    { data: '{"entity_id":"lock.front"}' },
  ],
  ["a word for yes or no", { proxied: "off" }, { proxied: "off" }],
  ["nothing at all", {}, {}],
])("%s: what's shown is what runs", async (_, input, cleaned) => {
  const call = { ...input, confirm: true };
  expect(tool.clean(call)).toEqual({ ...cleaned, confirm: true });
  expect(tool.clean(tool.clean(call))).toEqual(tool.clean(call));
  expect(await tool.run(tool.clean(call), context)).toEqual(
    await tool.run(call, context),
  );
});

test("bad input is refused as it is by the tool itself", () => {
  expect(() => tool.clean({ body: " " })).toThrow("Too small");
  expect(() => tool.clean({ boddy: "a" })).toThrow("Unrecognized key");
});

const catalog = [...new Set([...offered, ...changesThroughServers])];

const ID = "0123456789abcdef0123456789abcdef";
const ZONE = { zone: "example.com", record: ID };
/** For the tools whose calls aren't in the lists of cases. */
const MORE_CALLS: Record<string, object> = {
  linear_create_issue: { title: "Ship it", team: "eng", priority: "high" },
  linear_update_issue: { issue: "eng-18", description: "a\n\nb" },
  linear_comment_on_issue: { issue: "eng-18", body: "Ship it." },
  linear_update_project: { project: "Launch", targetDate: "2026-12-31" },
  google_gmail_modify_messages: {
    ids: "m1, m2,",
    add: "INBOX",
    markRead: true,
  },
  google_gmail_trash_messages: { q: "from:news" },
  google_gmail_untrash_messages: { ids: "m1,m1" },
  google_gmail_create_label: { name: "Receipts" },
  google_gmail_delete_label: { id: "Label_1" },
  google_gmail_create_filter: { from: "shop@example.com", add: "a,b" },
  google_gmail_delete_filter: { id: "f1" },
  google_gmail_create_draft: { to: "a@example.com", body: "Hi,\n\nyes." },
  google_gmail_update_draft: { id: "d1", subject: "Lunch" },
  google_gmail_send_draft: { id: "d1" },
  google_gmail_send_message: {
    to: "a@example.com, b@example.com",
    subject: "Lunch",
    body: "At noon?",
  },
  google_gmail_reply: { id: "m1", body: "Yes.", all: true },
  google_gmail_forward: { id: "m1", to: "a@example.com" },
  google_calendar_create_event: {
    title: "Dentist",
    start: "2026-07-17T09:00:00",
    end: "2026-07-17T10:00:00",
  },
  google_calendar_create_meeting: {
    title: "Plan",
    start: "2026-07-17",
    end: "2026-07-18",
    guests: "a@example.com,b@example.com",
  },
  google_calendar_update_event: { eventId: "e1", addGuests: "a@example.com" },
  google_calendar_delete_event: { eventId: "e1", notify: false },
  google_calendar_respond_to_invitation: { eventId: "e1", answer: "maybe" },
  google_drive_upload_file: { name: "a.txt", file: "SGk=" },
  google_drive_create_folder: { name: "Trips" },
  google_drive_create_doc: { name: "Rome", text: "Go.\n\nSoon." },
  google_drive_create_sheet: { name: "Money", rows: "a,1\nb,2" },
  google_drive_rename_file: { file: "Rome", name: "Roma" },
  google_drive_copy_file: { file: "Rome" },
  google_drive_move_file: { file: "Rome", folder: "Trips" },
  google_drive_trash_file: { file: "Rome" },
  google_drive_share_file: { file: "Rome", email: "a@example.com" },
  google_drive_append_to_doc: { file: "Rome", text: "Bye." },
  google_drive_replace_in_doc: { file: "Rome", find: "a", replacement: "b" },
  google_drive_append_rows: { file: "Money", rows: "c,3" },
  google_drive_write_cells: { file: "Money", range: "A1:B1", rows: "a,1" },
  cloudflare_create_dns_record: {
    zone: "example.com",
    type: "A",
    name: "www",
    content: "192.0.2.1",
    proxied: "off",
    ttl: 60,
  },
  cloudflare_update_dns_record: { ...ZONE, proxied: "on", comment: "a" },
  cloudflare_delete_dns_record: ZONE,
  ...callsOf(CLOUDFLARE_CASES),
  ...Object.fromEntries(
    GITHUB_CHANGES.map(([name, input]) => [`github_${name}`, input]),
  ),
};
const CALLS: Record<string, object> = Object.assign(
  {},
  MORE_CALLS,
  ...[...CONNECTOR_CASES, ...HOME_LAB_CASES].map(({ calls }) => calls),
);

/** The same, with spaces around every text. */
const untidy = (input: object) =>
  Object.fromEntries(
    Object.entries(input).map(([name, value]) => [
      name,
      typeof value === "string" ? `  ${value}\n` : value,
    ]),
  );

test("cleaning twice gives the same as once, for every tool that changes something", () => {
  const changing = catalog.filter(({ effect }) => effect !== "read");
  expect(changing.filter(({ name }) => !CALLS[name])).toEqual([]);
  const tried = catalog.filter(({ name }) => CALLS[name]);
  expect(tried.length).toBeGreaterThan(210);
  for (const { name, clean, check, effect } of tried) {
    const input = {
      ...CALLS[name],
      ...(effect !== "read" && { confirm: true }),
    };
    for (const each of [input, untidy(input)]) {
      let cleaned: object;
      try {
        cleaned = clean(each);
      } catch {
        // Some take no spaces, such as an entity ID. They do take the tidy one.
        expect({ name, each }).not.toEqual({ name, each: input });
        continue;
      }
      // Until the owner decides, it's saved as JSON.
      const saved = JSON.parse(JSON.stringify(cleaned));
      expect({ name, saved }).toEqual({ name, saved: cleaned });
      expect({ name, again: clean(saved) }).toEqual({ name, again: saved });
      expect(() => check(saved)).not.toThrow();
      expect(Object.keys(saved)).toEqual(Object.keys(each));
    }
  }
});

test("a file stays as it was sent, and the limits stay the same", () => {
  const notify = catalog.find(({ name }) => name === "sonos_notify");
  const file = Buffer.alloc(3_000_000, "ID3").toString("base64");
  const call = { room: " Kitchen ", file, confirm: true };
  const cleaned = notify?.clean(call);
  expect(cleaned?.room).toBe("Kitchen");
  expect(cleaned?.file === file).toBe(true);
  expect(() => notify?.clean({ ...call, file: `${file}AAAA` })).toThrow(
    "Too big",
  );
});
