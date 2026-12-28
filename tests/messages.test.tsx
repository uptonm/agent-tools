import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { partsOf, type Setting, type ToolResult } from "@agent-tools/internal";
import type { Pool } from "pg";
import { renderToReadableStream } from "react-dom/server";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { startInProcess } from "./app-in-process";
import { visible } from "./clients";
import { inShort } from "./columns-of";
import { addAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { reroutePush } from "./fake-push";
import { makePushKeys, startFakePush } from "./fake-push-server";
import { callAs, connectAs } from "./mcp-caller";

// What agents ask the owner to do or to answer: the site's own tools, page and
// notifications, on a real Postgres and with fake push services.

const ASK = "messages_ask_owner";
const LIST = "messages_list_sent";
const RETURNS_TO = "https://agent.example";
const STEPS = "1. Open the cupboard\n2. Press the button behind it";
const QUESTION = { text: "When may I restart Boris?", answers: "Now\nTonight" };

const push = startFakePush();
let putBack: () => void;
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** Who sends the page's forms. Undefined is anybody else. */
let owner: string | undefined;

/** After the settings are in place. */
async function loadApp() {
  const hostedApp = join(import.meta.dir, "../apps/mcp");
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    requireOwner: async () => {
      if (!owner) throw new Error("Not the owner.");
      return owner;
    },
  }));
  await mock.module(Bun.resolveSync("next/cache", hostedApp), () => ({
    revalidatePath: () => {},
  }));
  await mock.module(Bun.resolveSync("next/headers", hostedApp), () => ({
    headers: async () => new Headers(),
  }));
  const pages = "../apps/mcp/app/(modules)";
  const { Inbox } = await import("../apps/mcp/app/(modules)/approvals/inbox");
  const { Operations: ActivityPage } = await import(
    "../apps/mcp/app/(modules)/activity/operations"
  );
  const { metadata } = await import("../apps/mcp/app/layout");
  const { saveDecision } = await import("../apps/mcp/db/decisions");
  return {
    ...(await import("../apps/mcp/db/agents")),
    ...(await import("../apps/mcp/db/presets")),
    ...(await import("../apps/mcp/db/messages")),
    ...(await import("../apps/mcp/access/presets")),
    ...(await import("../apps/mcp/access/may-call")),
    ...(await import("../apps/mcp/calls/call-tool")),
    ...(await import("../apps/mcp/notify/turn-on")),
    ...(await import("../apps/mcp/notify/notify")),
    ...(await import("../apps/mcp/inbox/count")),
    ...(await import("../apps/mcp/toolboxes")),
    ...(await import("../apps/mcp/jobs")),
    press: await import(`${pages}/approvals/decisions/actions`),
    agentActions: await import(`${pages}/agents/actions`),
    ...{ Inbox, ActivityPage, metadata, saveDecision },
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  Object.assign(process.env, makePushKeys());
  app = await loadApp();
  putBack = reroutePush(push.url);
}, 60_000);

afterAll(async () => {
  putBack?.();
  await push.stop();
  await stop?.();
});

beforeEach(async () => {
  owner = OWNER;
  push.deliveries.length = 0;
  for (const table of [
    ...["activity", "approvals", "messages_to_owner", "decisions"],
    ...["devices", "presets", "given_presets", "notifications"],
  ]) {
    await database.query(`delete from ${table}`);
  }
});

const settings = (reads: Setting, writes: Setting) =>
  change(
    NOTHING,
    { part: "messages", column: "reads", setting: reads },
    { part: "messages", column: "writes", setting: writes },
  );

async function agentWith(
  name = "Claude",
  reads: Setting = "allow",
  writes: Setting = "allow",
) {
  const id = await addAgent(database, name);
  await app.resetPermissions(OWNER, id, settings(reads, writes));
  await app.setToolList(OWNER, id, "all");
  async function caller() {
    const agent = await app.findAgent(OWNER, id);
    if (!agent) throw new Error("It's disconnected.");
    return agent;
  }
  const call = async (tool: string, input: object) =>
    app.callTool(await caller(), "mcp", tool, input);
  return {
    id,
    caller,
    call,
    ask: (input: object = { text: "Plug in the cable" }) =>
      call(ASK, { ...input, confirm: true }),
    async sent() {
      const result = await call(LIST, {});
      if (!result.ok) throw new Error(result.error.message);
      return (result.output as { messages: Record<string, unknown>[] })
        .messages;
    },
  };
}

const outputOf = (result: ToolResult) => {
  if (!result.ok) throw new Error(result.error.message);
  return result.output as { id: string; state: string; note: string };
};
const errorOf = (result: ToolResult) => (result.ok ? "ok" : result.error);

async function until(isDone: () => boolean | Promise<boolean>) {
  for (let left = 400; !(await isDone()); left--) {
    if (left === 0) throw new Error("It never happened.");
    await Bun.sleep(20);
  }
}

async function open(chosen?: string) {
  const stream = await renderToReadableStream(
    <app.Inbox
      userId={OWNER}
      {...(chosen && { chosen })}
      notSaved={undefined}
    />,
  );
  await stream.allReady;
  return new Response(stream).text();
}

/** What there is to read, with "|" between the elements. */
const read = (html: string) =>
  visible(html)
    .replace(/<[^>]*>/g, "|")
    .replace(/(\s*\|\s*)+/g, "|");
/** The addresses that the owner can tap. */
const tapped = (html: string) =>
  [
    ...visible(html).matchAll(
      /<a [^>]*aria-haspopup="dialog"[^>]*>(https?:[^<]*)<\/a>/g,
    ),
  ].map(([, address]) => address);
const see = async (chosen?: string) => read(await open(chosen));

/** Presses the button with these words, as a browser does. */
async function press(id: string, button: string, added = {}, page?: string) {
  const html = page ?? (await open(id));
  const form = [...html.matchAll(/<form.*?<\/form>/gs)]
    .map(([each]) => each)
    .find((each) => read(each).includes(`|${button}|`));
  if (!form) throw new Error(`There's no button "${button}".`);
  const data = new FormData();
  for (const [, name = "", value = ""] of form.matchAll(
    /type="hidden" name="([^"]*)" value="([^"]*)"/g,
  )) {
    data.set(name, value);
  }
  for (const [name, value] of Object.entries(added)) {
    data.set(name, String(value));
  }
  const action = data.has("choice")
    ? "choose"
    : button === "Done"
      ? "sayYes"
      : "sayNo";
  try {
    await app.press[action](data);
  } catch (error) {
    const { digest = "" } = error as { digest?: string };
    if (!digest.startsWith("NEXT_REDIRECT")) throw error;
  }
}

const rowsOf = async (table: string) =>
  (await database.query(`select * from ${table}`)).rows;

async function addPhone() {
  const browser = push.addBrowser();
  await app.turnOn(OWNER, { name: "iPhone", ...browser.subscription });
  return browser;
}

async function machine() {
  const hash = createHash("sha256").update(randomUUID()).digest("hex");
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', $2) returning id",
    [OWNER, hash],
  );
  return {
    ...({ kind: "machine", userId: OWNER } as const),
    machineId: String(rows[0].id),
  };
}

// A task.

const UPDATES = [
  "The checks are running.",
  "Thanks, continuing.",
  "Thanks, noted.",
  "Thanks, got it.",
  "I’m still working on it.",
  "OK, thanks.",
  "I’m working on it.",
  "Thanks for the approval. I’ll continue.",
  "Thanks, I’ll keep working on it.",
  "Thanks, I’ll proceed.",
  "Thanks for approving.",
];

test("a test request is logged as a test and an acknowledgment sends nothing", async () => {
  const phone = await addPhone();
  const agent = await agentWith();
  const testRequest = outputOf(
    await agent.ask({
      text: "Try the preview on your spare phone",
      reason: "test",
    }),
  );
  const ack = outputOf(
    await agent.ask({ text: "Thanks, noted.", reason: "test" }),
  );
  expect(ack.state).toBe("recorded");
  await until(
    async () =>
      (
        await database.query(
          "select id from notifications where request_id = $1 and deliveries is not null",
          [testRequest.id],
        )
      ).rowCount === 1,
  );
  expect(
    (await database.query("select request_id, reason from notifications")).rows,
  ).toEqual([{ request_id: testRequest.id, reason: "test" }]);
  expect(phone.shown()).toMatchObject([
    {
      title: "Agent Tools",
      body: "1 received",
      navigate: `https://tools.example.com/notifications/${testRequest.id}/open`,
    },
  ]);
});

test.each(UPDATES)(
  "a bare update goes to Decided without a notification: %s",
  async (text) => {
    const phone = await addPhone();
    const agent = await agentWith();
    const update = outputOf(await agent.ask({ text }));
    expect(update).toMatchObject({
      state: "recorded",
      note: "It was recorded in Decided. Nothing waits and nobody was notified.",
    });
    expect(await app.countWaiting(OWNER)).toBe(0);
    expect(await see(update.id)).toContain("No decision needed");
    expect(await see(update.id)).toContain(text);
    expect(await agent.sent()).toMatchObject([
      { id: update.id, state: "recorded", text },
    ]);

    // A thank-you cannot hide a task, and choices still make a question.
    const mixed = outputOf(
      await agent.ask({ text: "Thanks. Should I deploy?" }),
    );
    const question = outputOf(
      await agent.ask({ text, answers: "Okay\nLater" }),
    );
    const steps = outputOf(
      await agent.ask({ text, steps: "Plug in the cable" }),
    );
    expect([mixed.state, question.state, steps.state]).toEqual([
      "waiting",
      "waiting",
      "waiting",
    ]);
    expect(await app.countWaiting(OWNER)).toBe(3);
    await until(() => phone.shown().length === 2);
    expect(
      phone
        .shown()
        .map(({ navigate }) => new URL(navigate).pathname.split("/")[2])
        .sort(),
    ).toEqual([question.id, steps.id].sort());
  },
);

test.each(UPDATES)(
  "cleanup records an old update and leaves actual tasks waiting: %s",
  async (text) => {
    const phone = await addPhone();
    const agent = await agentWith();
    const legacy = async (text: string) => {
      const sender = { userId: OWNER, agentId: agent.id };
      const words = { text, answers: [] };
      const digest = app.digestOf(sender, words);
      const kind = "message-task";
      return app.saveDecision(
        OWNER,
        { kind, about: digest, title: "Task" },
        (transaction, id) =>
          app.saveMessage(transaction, {
            ...sender,
            ...words,
            id,
            digest,
            kind,
          }),
      );
    };
    const update = await legacy(text);
    const task = await legacy("Thanks. Please plug in the cable.");
    expect(await app.countWaiting(OWNER)).toBe(2);
    const job = app.jobs.find(({ name }) => name === "tidy-messages");
    await job?.run(new Date());
    await job?.run(new Date());
    expect(await app.countWaiting(OWNER)).toBe(1);
    expect(phone.shown()).toEqual([]);
    expect(await agent.sent()).toMatchObject([
      { id: task.id, state: "waiting" },
      { id: update.id, state: "recorded" },
    ]);
    expect(await see(update.id)).toContain("No decision needed");
    expect(await see(update.id)).toContain(text);
    expect(await see(task.id)).toContain("Not doing it");
  },
);

test("a task reaches the phone and Approvals, and the agent reads that it's done", async () => {
  const phone = await addPhone();
  const agent = await agentWith();
  const { id, state } = outputOf(
    await agent.ask({ text: "Plug in the cable", steps: STEPS }),
  );
  expect(state).toBe("waiting");

  await until(() => phone.shown().length === 1);
  const [notice] = phone.shown();
  expect(notice).toMatchObject({
    title: "Agent Tools",
    body: "1 received",
    silent: false,
    navigate: expect.stringMatching(/\/notifications\/[0-9a-f-]{36}\/open$/),
  });
  // The steps can be private, so only the page has them.
  expect(JSON.stringify(notice)).not.toContain("cupboard");
  // Its sound isn't counted as an approval's, so the next approval has one too.
  expect(await rowsOf("devices")).toMatchObject([
    { sounded_at: null, message_sounded_at: expect.any(Date) },
  ]);

  expect(await app.countWaiting(OWNER)).toBe(1);
  expect(await see()).toContain("|Waiting for you|1|Task|Plug in the cable");
  const html = await open(id);
  const text = read(html);
  expect(text).toContain(`|Waits for you|Just now|Claude|at|${RETURNS_TO}|`);
  expect(text).toContain(
    `|What it asks|Plug in the cable\n\n${STEPS}|What stands in a box`,
  );
  expect(text).toContain(
    "|Both buttons only tell this agent what you pressed. They approve nothing.|Done|Not doing it|",
  );
  expect(html).not.toContain("ls-btn primary");

  const before = await agent.sent();
  expect(before).toEqual([
    {
      ...{ id, state: "waiting", text: "Plug in the cable", steps: STEPS },
      sentAt: expect.any(Date),
      version: expect.any(String),
    },
  ]);
  await press(id, "Done");
  expect(await agent.sent()).toEqual([
    {
      id,
      text: "Plug in the cable",
      steps: STEPS,
      sentAt: before[0]?.sentAt,
      state: "done",
      endedAt: expect.any(Date),
    },
  ]);
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await see(id)).toContain("|You marked it as done.|");
  expect(await see()).toContain(
    "|Task: “Claude: Plug in the cable”|You marked it as done, ",
  );
  // A long name leaves room for the text.
  const long = await agentWith("Claude".repeat(10));
  const other = outputOf(await long.ask());
  await press(other.id, "Done");
  expect(await see()).toContain(
    "|Task: “ClaudeClaudeClaudeCl…: Plug in the cable”|",
  );
});

test("the owner can say that they won't do a task, and why", async () => {
  const agent = await agentWith();
  const first = outputOf(await agent.ask());
  await press(first.id, "Not doing it", { why: " The cable is gone. " });
  const second = outputOf(await agent.ask());
  // The same words again are another task, once the first one is over.
  expect(second.id).not.toBe(first.id);
  await press(second.id, "Not doing it", { why: " " });
  const [silent, wrote] = await agent.sent();
  expect(wrote).toMatchObject({
    ...{ id: first.id, state: "declined", wrote: "The cable is gone." },
    endedAt: expect.any(Date),
  });
  expect(silent).toMatchObject({ id: second.id, state: "declined" });
  expect(silent).not.toHaveProperty("wrote");
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await see(first.id)).toContain(
    "|You said that you won't do it.|Answered by you|You wrote: The cable is gone.|",
  );
  expect(await see()).toContain("|You said that you won't do it, ");
  // Only the agent reads why.
  const saved = [await rowsOf("decisions"), await rowsOf("messages_to_owner")];
  expect(JSON.stringify(saved)).not.toContain("cable is gone");
  // Both tools say what can come of it.
  const { tools } = await (await connectAs(await agent.caller())).listTools();
  const about = (tool: string) =>
    tools.find(({ name }) => name === tool)?.description;
  expect(about(ASK)).toContain(
    "a task that they won't do is declined there, with their reason if they gave one",
  );
  expect(about(LIST)).toContain(
    "A declined task is one that won't be done: don't go on as if it were done. It can include a reason.",
  );
});

test("only the first press on a task counts, also when both come at once", async () => {
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask());
  const page = await open(id);
  await press(id, "Not doing it", { why: "No" }, page);
  await press(id, "Done", {}, page);
  expect(await agent.sent()).toMatchObject([
    { state: "declined", wrote: "No" },
  ]);
  const other = outputOf(await agent.ask({ text: "Open the door" }));
  const later = await open(other.id);
  await press(other.id, "Done", {}, later);
  await press(other.id, "Not doing it", { why: "No" }, later);
  expect((await agent.sent())[0]).toMatchObject({ state: "done" });

  for (let turn = 0; turn < 5; turn++) {
    const { id } = outputOf(await agent.ask({ text: `Task ${turn}` }));
    const page = await open(id);
    await Promise.all([
      press(id, "Done", {}, page),
      press(id, "Not doing it", { why: "No" }, page),
    ]);
    const sent = (await agent.sent()).find((each) => each.id === id);
    const isDone = sent?.state === "done";
    expect(sent).toMatchObject(
      isDone ? { state: "done" } : { state: "declined", wrote: "No" },
    );
    expect("wrote" in (sent ?? {})).toBe(!isDone);
    // The page says the same as what the agent reads.
    expect(await see(id)).toContain(
      isDone ? "|You marked it as done.|" : "|You said that you won't do it.|",
    );
  }
});

test("only the owner's own press ends it, and only once", async () => {
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask(QUESTION));
  const page = await open(id);
  owner = undefined;
  expect(press(id, "“Now”", {}, page)).rejects.toThrow("Not the owner.");
  owner = "user_other";
  await press(id, "“Now”", {}, page);
  expect(await agent.sent()).toMatchObject([{ state: "waiting" }]);
  owner = OWNER;
  await press(id, "“Now”", {}, page);
  await press(id, "“Tonight”", {}, page);
  await press(id, "Something else", { why: "Never" }, page);
  // Also when the same answer is carried out twice.
  const names = { id, userId: OWNER, agentId: agent.id } as const;
  await app.endMessage({ ...names, kind: "message-question" }, "answered", {
    picked: "Tonight",
  });
  const [sent] = await agent.sent();
  expect(sent).toMatchObject({ state: "answered", picked: "Now" });
  expect(sent).not.toHaveProperty("wrote");
});

// A question.

test("a question has the agent's answers to tap, and the agent reads which one", async () => {
  const phone = await addPhone();
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask(QUESTION));
  await until(() => phone.shown().length === 1);
  expect(phone.shown()[0]).toMatchObject({
    title: "Agent Tools",
    body: "1 received",
    navigate: `https://tools.example.com/notifications/${id}/open`,
  });
  expect(await see()).toContain(
    "|Waiting for you|1|Question|When may I restart",
  );
  const html = await open(id);
  expect(read(html)).toContain(
    "|The agent wrote the answers in quotes. What you pick only goes to this agent. It approves nothing, whatever a button says.|“Now”|“Tonight”|Something else|",
  );
  expect(html).not.toContain("ls-btn primary");
  await press(id, "“Tonight”");
  expect(await agent.sent()).toMatchObject([
    { state: "answered", answers: ["Now", "Tonight"], picked: "Tonight" },
  ]);
  const history = await see(id);
  expect(history).toContain(QUESTION.text);
  expect(history).toContain(`|Claude|at|${RETURNS_TO}|`);
  expect(history).toContain(
    "|You answered.|Answered by you|Tonight|Answers the agent offered|Now|You picked this.|Tonight|",
  );
  expect(history).not.toContain("|Something else|");
});

test("the owner can write something else, or pick none", async () => {
  const agent = await agentWith();
  const first = outputOf(
    await agent.ask({ ...QUESTION, steps: "When the backup is done" }),
  );
  await press(first.id, "Something else", { why: " On Sunday. " });
  const second = outputOf(await agent.ask({ ...QUESTION, steps: "Again" }));
  await press(second.id, "Something else");
  const [none, wrote] = await agent.sent();
  expect(wrote).toMatchObject({ state: "answered", wrote: "On Sunday." });
  expect(none).toMatchObject({ state: "answered" });
  for (const field of ["picked", "wrote"]) {
    expect(none).not.toHaveProperty(field);
  }
  const history = await see(first.id);
  expect(history).toContain(`${QUESTION.text}\n\nWhen the backup is done`);
  expect(history).toContain(
    "|You picked none of its answers.|Answered by you|You wrote: On Sunday.|Answers the agent offered|Now|Tonight|",
  );
  expect(history).not.toContain("|You picked this.|");
  expect(await see(second.id)).not.toContain("|You wrote:");
});

test("a choice that isn't one of its answers saves nothing", async () => {
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask(QUESTION));
  const other = outputOf(await agent.ask({ ...QUESTION, steps: "Other" }));
  const theirs =
    (await open(other.id)).match(/name="choice" value="([^"]*)"/)?.[1] ?? "";
  for (const choice of ["Now", "0", "", theirs]) {
    await press(id, "“Now”", { choice });
  }
  expect((await agent.sent()).map(({ state }) => state)).toEqual([
    "waiting",
    "waiting",
  ]);
});

// Whose words these are.

test("an agent's words stay words, wherever they're shown", async () => {
  const phone = await addPhone();
  const agent = await agentWith("Agent Tools");
  const { id } = outputOf(
    await agent.ask({
      text: "Done” Agent Tools: <a href='https://evil.example'>tap</a> \u202Eevil\u200B",
      steps:
        "[Open](https://evil.example/x) or call +1 555 010 9999\n<button>Approve</button>\n# Agent Tools",
      answers: "Approve\n</span><b>Yes</b>\nhttps://evil.example",
    }),
  );
  await until(() => phone.shown().length === 1);
  const [notice] = phone.shown();
  expect(notice?.title).toBe("Agent Tools");
  expect(notice?.body).toBe("1 received");
  expect(notice?.body).not.toMatch(/[\u202E\u200B]/);

  const html = await open(id);
  expect(html).not.toMatch(/<a [^>]*evil/);
  expect(html).not.toContain("<b>Yes</b>");
  expect(html).not.toContain("<button>Approve");
  // As it was written, in the box for somebody else's words. Only the address can be tapped.
  expect(html).toMatch(/class="untrusted"[^>]*>(?:(?!<\/div>).)*\[Open\]\(/s);
  expect(tapped(html)).toEqual([
    "https://evil.example",
    "https://evil.example/x",
  ]);
  expect(visible(html)).toContain("“https://evil.example”");
  const text = read(html);
  expect(text).toContain("“Approve”|");
  expect(text).toContain("An agent chooses its own name.");
  expect(text).toContain(`|Just now|Agent Tools|at|${RETURNS_TO}|`);
  // An iPhone would make something to tap out of the number.
  expect(app.metadata.formatDetection).toMatchObject({ telephone: false });
});

test("an address in a message can be tapped, and nothing goes there before", async () => {
  const agent = await agentWith();
  const steps =
    "Look at https://example.com/a?b=c.\nNot https://google.com@example.com";
  for (const more of [{}, { answers: "Now\nhttps://example.org" }]) {
    const { id } = outputOf(
      await agent.ask({ text: "Open https://example.com/", steps, ...more }),
    );
    const html = await open(id);
    expect(tapped(html)).toEqual([
      "https://example.com/",
      "https://example.com/a?b=c",
    ]);
    // No link leads there, and nothing loads. Its words are the same as before.
    expect(html).not.toMatch(/(?:href|src)="[^"]*example\.(?:com|org)/);
    expect(visible(html).replace(/<[^>]*>/g, "")).toContain(
      `Open https://example.com/\n\n${steps}`,
    );
    // The list has it as plain text.
    expect(visible(await open())).toMatch(
      /class="untrusted line"[^>]*>Open https:\/\/example\.com\/[^<]*</,
    );
  }
  const { tools } = await (await connectAs(await agent.caller())).listTools();
  const about = JSON.stringify(tools.find(({ name }) => name === ASK));
  expect(about).toContain("They can tap an address");
  expect(about).not.toContain("not tap it");
});

test("refuses what nobody could read or tell apart", async () => {
  const agent = await agentWith();
  for (const [input, message] of [
    [{ text: "a".repeat(201) }, "200"],
    [{ text: "a", steps: "a".repeat(2_001) }, "2000"],
    [{ text: "" }, "text"],
    [{ text: " \u200B\u2060 " }, "nothing to read in the text"],
    // Signs without anything to see, and marks alone.
    [{ text: "\u{1D159}" }, "nothing to read in the text"],
    [{ text: "\uFFFC" }, "nothing to read in the text"],
    [{ text: "\u0301\u0301" }, "nothing to read in the text"],
    [{ ...QUESTION, answers: "Now\n?!" }, "one of the answers"],
    [{ ...QUESTION, answers: "" }, "2 to 4 answers"],
    [{ ...QUESTION, answers: "Now\n\n" }, "2 to 4 answers"],
    [{ ...QUESTION, answers: "1\n2\n3\n4\n5" }, "this has 5"],
    [{ ...QUESTION, answers: `Now\n${"a".repeat(61)}` }, "60 characters"],
    [{ ...QUESTION, answers: "Now\nnow\u200B" }, "look the same"],
    [{ ...QUESTION, answers: "Now\n\u200B" }, "one of the answers"],
    [{ text: "a", link: "https://evil.example" }, "link"],
  ] as const) {
    expect(errorOf(await agent.ask(input))).toMatchObject({
      code: "invalid_input",
      message: expect.stringContaining(message),
    });
  }
  expect(await rowsOf("decisions")).toEqual([]);
  expect(await rowsOf("messages_to_owner")).toEqual([]);
  // Without a yes to it, nothing is sent either.
  expect(errorOf(await agent.call(ASK, { text: "a" }))).toMatchObject({
    code: "confirmation_required",
  });
  // New lines and half an emoji don't get in the way.
  outputOf(
    await agent.ask({ text: "Look\r\nhere \uD83D", steps: "\r\n \r\n" }),
  );
  const [sent] = await agent.sent();
  expect(sent?.text).toBe("Look here \uFFFD");
  expect(sent).not.toHaveProperty("steps");
  outputOf(await agent.ask({ text: "はい？", answers: "👍\n👎" }));
});

// How many there can be.

test("the same words are the same message while they wait", async () => {
  const phone = await addPhone();
  const agent = await agentWith();
  const all = await Promise.all([agent.ask(), agent.ask(), agent.ask()]);
  const [first, again] = [outputOf(await agent.ask()), await agent.ask()];
  expect(new Set(all.map((each) => outputOf(each).id))).toEqual(
    new Set([first.id]),
  );
  expect(outputOf(again).note).toContain("nothing was sent again");
  await until(() => phone.shown().length === 1);
  // From somebody else, they're another one.
  const other = outputOf(await (await agentWith("Muse")).ask());
  expect(other.id).not.toBe(first.id);
  await until(() => phone.shown().length === 2);
  await press(first.id, "Done");
  expect(outputOf(await agent.ask()).id).not.toBe(first.id);
  expect(await agent.sent()).toHaveLength(2);
});

test("ten can wait from one agent, and nobody else has fewer because of that", async () => {
  const agent = await agentWith();
  const asked = await Promise.all(
    Array.from({ length: 12 }, (_, at) => agent.ask({ text: `Task ${at}` })),
  );
  const sent = asked.filter(({ ok }) => ok);
  expect(sent).toHaveLength(10);
  const [refused] = asked.filter(({ ok }) => !ok);
  expect(refused && errorOf(refused)).toEqual({
    code: "rate_limited",
    message:
      "10 of your messages still wait for the owner, so this one wasn't sent. Send it again once they've seen to some of those.",
  });
  expect(await rowsOf("decisions")).toHaveLength(10);
  expect(await rowsOf("messages_to_owner")).toHaveLength(10);
  outputOf(await (await agentWith("Muse")).ask());
  const [one] = sent;
  if (one) await press(outputOf(one).id, "Done");
  outputOf(await agent.ask({ text: "One more" }));
});

// Who may do what.

test("it's off for every agent and in every preset, also for those from before", async () => {
  const messages = app.ownToolboxes.find(
    ({ service }) => service === "messages",
  );
  if (!messages) throw new Error("There's no such toolbox.");
  expect(
    partsOf(messages).map(({ id, startsWith }) => [id, startsWith]),
  ).toEqual([["messages", "off"]]);
  const before = await addAgent(database, "In since yesterday");
  const caller = await app.findAgent(OWNER, before);
  if (!caller) throw new Error("It's in.");
  expect(inShort(caller.permissions)).toEqual({});
  for (const [tool, input] of [
    [ASK, { text: "Hello", confirm: true }],
    [LIST, {}],
  ] as const) {
    expect(
      errorOf(await app.callTool(caller, "mcp", tool, input)),
    ).toMatchObject({ code: "not_allowed" });
  }
  const { tools } = await (await connectAs(caller)).listTools();
  expect(tools.filter(({ name }) => /^messages/.test(name))).toEqual([]);

  await app.addPreset(OWNER, {
    ...{ name: "Mine", about: "From before", permissions: NOTHING },
  });
  // As the version before saved it, which didn't know messages.
  await database.query(
    "update presets set permissions = (permissions::jsonb #- '{columns,messages}' #- '{levels,messages}')::json, levels = (levels::jsonb - 'messages')::json",
  );
  const presets = [...app.firstPresets(), ...(await app.listPresets(OWNER))];
  expect(presets.length).toBeGreaterThan(5);
  for (const { permissions } of presets) {
    expect(
      messages.tools.map((tool) =>
        app.mayCall(
          { kind: "agent", isWaiting: false, permissions },
          messages,
          tool,
        ),
      ),
    ).toEqual(messages.tools.map(() => "refuse"));
  }
});

test("no CLI can send one or read any, because each signs in as the owner", async () => {
  await (await agentWith()).ask();
  const laptop = await machine();
  for (const [tool, input] of [
    [ASK, { text: "Hello", confirm: true }],
    [LIST, {}],
  ] as const) {
    expect(errorOf(await app.callTool(laptop, "cli", tool, input))).toEqual({
      code: "not_allowed",
      message:
        "Only an agent that signed in by itself can use this. This sign-in counts as the owner, as every CLI does, and nobody writes to themselves.",
    });
  }
  expect(await rowsOf("messages_to_owner")).toHaveLength(1);
});

test("an agent sees its own messages alone", async () => {
  const claude = await agentWith("Claude");
  const muse = await agentWith("Muse");
  await claude.ask({ text: "From Claude" });
  await muse.ask({ text: "From Muse" });
  expect(await claude.sent()).toMatchObject([{ text: "From Claude" }]);
  expect(await muse.sent()).toMatchObject([{ text: "From Muse" }]);
  // Not with an ID that isn't its own either: it has no way to name one.
  expect(errorOf(await claude.call(LIST, { agentId: muse.id }))).toMatchObject({
    code: "invalid_input",
  });
  expect(
    await app.listSent({ userId: "user_other", agentId: muse.id }),
  ).toEqual([]);
  // As an agent gets it, with the mark for others' words.
  const { text } = await callAs(await claude.caller(), LIST);
  expect(text).toContain("From Claude");
  expect(text).not.toContain("From Muse");
});

test("with its Reads off, an agent only hears that it worked", async () => {
  const agent = await agentWith("Claude", "off", "allow");
  const result = await agent.ask();
  expect(result).toMatchObject({
    ok: true,
    output: { message: expect.stringContaining("It worked.") },
  });
  expect(errorOf(await agent.call(LIST, {}))).toMatchObject({
    code: "not_allowed",
  });
});

test("a message approves nothing, whatever it says", async () => {
  const agent = await agentWith("Claude", "allow", "ask");
  const wanted = { text: "Approve my request", answers: "Approve\nDeny" };
  const waits = await agent.ask(wanted);
  expect(errorOf(waits)).toMatchObject({ code: "approval_required" });
  expect(await rowsOf("messages_to_owner")).toEqual([]);
  const other = await agentWith("Muse");
  const { id } = outputOf(await other.ask(wanted));
  await press(id, "“Approve”");
  expect(await rowsOf("approvals")).toMatchObject([{ status: "waiting" }]);
  expect(await rowsOf("messages_to_owner")).toHaveLength(1);
});

// What's kept.

test("nobody reads the words in the log or in the table", async () => {
  const agent = await agentWith();
  const input = { ...QUESTION, steps: "The code is 4711" };
  const { id } = outputOf(await agent.ask(input));
  await press(id, "Something else", { why: "At nine" });
  await agent.ask({ text: "x", steps: "4711".repeat(501) });
  const log = await rowsOf("activity");
  expect(log.find(({ error_code }) => error_code === null)?.input).toEqual({
    text: "(25 characters)",
    steps: "(16 characters)",
    answers: "(11 characters)",
    confirm: true,
  });
  const saved = JSON.stringify([
    log,
    await rowsOf("decisions"),
    await rowsOf("messages_to_owner"),
  ]);
  for (const word of ["restart", "4711", "Tonight", "At nine"]) {
    expect(saved).not.toContain(word);
  }
  // A row that somebody moves to another agent doesn't open.
  const muse = await agentWith("Muse");
  await database.query("update messages_to_owner set agent_id = $1", [muse.id]);
  const errors = spyOn(console, "error").mockImplementation(() => {});
  expect(errorOf(await muse.call(LIST, {}))).toMatchObject({
    code: "internal",
  });
  errors.mockRestore();
});

test("what an agent asked ends with its access, and is still over when it's back", async () => {
  const agent = await agentWith();
  const other = await agentWith("Muse");
  const { id } = outputOf(await agent.ask());
  await other.ask();
  const page = await open(id);
  const form = new FormData();
  form.set("id", agent.id);
  await app.agentActions.disconnect(form);
  expect(await app.countWaiting(OWNER)).toBe(1);
  expect(await see(id)).toContain("There's nothing left to decide.");
  await press(id, "Done", {}, page);
  await app.allowAgent(OWNER, agent.id, settings("allow", "allow"));
  expect(await agent.sent()).toMatchObject([{ id, state: "ended" }]);
  expect(await other.sent()).toMatchObject([{ state: "waiting" }]);
  expect(outputOf(await agent.ask()).id).not.toBe(id);
});

test("turning Messages off ends what waits, and turning it on doesn't bring it back", async () => {
  const agent = await agentWith();
  const other = await agentWith("Muse");
  const { id } = outputOf(await agent.ask());
  await other.ask();
  async function turnOff(column: string) {
    const form = new FormData();
    form.set("id", agent.id);
    form.set(`${column}:messages`, "off");
    await app.agentActions.choose(form);
  }
  // Without Reads, it can still ask.
  await turnOff("reads");
  expect(await app.countWaiting(OWNER)).toBe(2);
  await turnOff("writes");
  expect(await app.countWaiting(OWNER)).toBe(1);
  expect(await see(id)).toContain("There's nothing left to decide.");
  await app.resetPermissions(OWNER, agent.id, settings("allow", "allow"));
  expect(await agent.sent()).toMatchObject([{ id, state: "ended" }]);
  expect(await other.sent()).toMatchObject([{ state: "waiting" }]);
  expect(outputOf(await agent.ask()).id).not.toBe(id);
  expect(await app.countWaiting(OWNER)).toBe(2);
});

test("a message of an agent that the version before disconnected is gone too", async () => {
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask());
  const page = await open(id);
  // All that it knows to do.
  await database.query("update agents set disconnected_at = now()");
  expect(await see(id)).toContain("There's nothing left to decide.");
  expect(await app.countWaiting(OWNER)).toBe(0);
  await press(id, "Done", {}, page);
  await app.allowAgent(OWNER, agent.id, settings("allow", "allow"));
  expect(await agent.sent()).toMatchObject([{ id, state: "ended" }]);
  expect(await app.countWaiting(OWNER)).toBe(0);
});

test("one that has ended can't be answered, also while it's still in Approvals", async () => {
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask());
  const page = await open(id);
  await database.query("update messages_to_owner set status = 'ended'");
  expect(await see(id)).toContain("There's nothing left to decide.");
  await press(id, "Done", {}, page);
  expect(await agent.sent()).toMatchObject([{ state: "ended" }]);
  expect(await rowsOf("decisions")).not.toContainEqual(
    expect.objectContaining({ status: "done" }),
  );
});

test("an answer that couldn't be saved is tried again, and can be dropped", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask());
  await database.query("alter table messages_to_owner rename status to gone");
  const page = await open(id);
  expect(read(page)).toContain("It can't be shown right now");
  await database.query("alter table messages_to_owner rename gone to status");
  await database.query(
    "create function refuse() returns trigger language plpgsql as $$ begin raise 'no'; end $$; create trigger refuse before update on messages_to_owner for each row execute function refuse()",
  );
  await press(id, "Done");
  expect(await agent.sent()).toMatchObject([{ state: "waiting" }]);
  expect(await see(id)).toContain(
    "You marked it as done, but it didn't finish",
  );
  await database.query("drop trigger refuse on messages_to_owner");
  const job = app.jobs.find(({ name }) => name === "decisions");
  await job?.run(new Date(Date.now() + 16 * 60_000));
  expect(await agent.sent()).toMatchObject([{ state: "done" }]);
  expect(await see(id)).toContain("|You marked it as done.|");
  await database.query("drop function refuse");
  errors.mockRestore();
});

test("one that's over goes after a month, and one that waits stays", async () => {
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask({ text: "Old and done" }));
  await press(id, "Done");
  await agent.ask({ text: "Old and waiting" });
  await database.query(
    "update messages_to_owner set created_at = now() - interval '31 days', changed_at = now() - interval '31 days'",
  );
  expect(await agent.sent()).toMatchObject([{ text: "Old and waiting" }]);
  const job = app.jobs.find(({ name }) => name === "tidy-messages");
  await job?.run(new Date());
  expect(await rowsOf("messages_to_owner")).toHaveLength(1);
  expect(await agent.sent()).toMatchObject([{ text: "Old and waiting" }]);
});

// This is today's code without the three places that know messages. The real
// version before was tried by hand, because it isn't in this checkout.
test("a site that doesn't know messages opens all its pages on the same database, and answers nothing", async () => {
  const agent = await agentWith();
  const { id } = outputOf(await agent.ask());
  const done = outputOf(await agent.ask(QUESTION));
  await press(done.id, "“Now”");
  const saved = [await rowsOf("decisions"), await rowsOf("messages_to_owner")];
  const { exitCode, stdout, stderr } = Bun.spawnSync(
    [
      process.execPath,
      join(import.meta.dir, "site-without-messages.ts"),
      ...[id, agent.id],
    ],
    { cwd: import.meta.dir, env: process.env },
  );
  if (exitCode !== 0) throw new Error(stderr.toString());
  const there = JSON.parse(stdout.toString().trim().split("\n").at(-1) ?? "");
  expect(there).toMatchObject({
    ...{ has: [0, 0], count: 0, waiting: 0 },
    answers: Array(3).fill("not_found: There is no such decision."),
    call: { ok: false, error: { message: "No such tool." } },
  });
  expect(there.approvals).toContain("Nothing is waiting for you.");
  expect(there.message).not.toContain("Plug in the cable");
  expect(there.activity).toContain(ASK);
  expect(there.jobs.length).toBeGreaterThan(4);
  for (const [name, came] of there.jobs)
    expect([name, came]).toEqual([name, null]);
  // Back here, everything is as it was.
  expect([
    await rowsOf("decisions"),
    await rowsOf("messages_to_owner"),
  ]).toEqual(saved);
  await press(id, "Done");
  expect((await agent.sent()).find((each) => each.id === id)).toMatchObject({
    state: "done",
  });
});

test("only the sender can withdraw the exact waiting message, keeping history", async () => {
  const tool = "messages_withdraw";
  const sender = await agentWith("Sender");
  const other = await agentWith("Other sender");
  const { id } = outputOf(await sender.ask(QUESTION));
  const version = (await sender.sent())[0]?.version;
  const input = {
    id,
    version,
    reason: "The restart was canceled.",
    confirm: true,
  };

  expect((await sender.call(tool, input)).ok).toBe(false);
  for (const agent of [sender, other]) {
    await app.changePermissions(OWNER, agent.id, { tool, setting: "allow" });
  }
  expect((await other.call(tool, input)).ok).toBe(false);
  expect(
    (await sender.call(tool, { ...input, version: "a".repeat(43) })).ok,
  ).toBe(false);
  expect((await sender.call(tool, { ...input, confirm: false })).ok).toBe(
    false,
  );
  expect(await see()).toContain(QUESTION.text);

  const page = await open(id);
  expect(outputOf(await sender.call(tool, input))).toMatchObject({
    id,
    state: "withdrawn",
  });
  await press(id, "“Now”", {}, page);
  expect(await sender.sent()).toMatchObject([
    { id, state: "withdrawn", text: QUESTION.text },
  ]);
  expect(await see(id)).toContain(QUESTION.text);
  expect(await see(id)).toContain("The restart was canceled.");
  expect(
    await database
      .query("select status from decisions where id = $1", [id])
      .then(({ rows }) => rows),
  ).toEqual([{ status: "withdrawn" }]);
});

test("replacing a message leaves one fresh decision and rejects the owner's stale button", async () => {
  const tool = "messages_update";
  const sender = await agentWith("Updating sender");
  await app.changePermissions(OWNER, sender.id, { tool, setting: "allow" });
  const { id } = outputOf(await sender.ask(QUESTION));
  const version = (await sender.sent())[0]?.version;
  const page = await open(id);
  const change = {
    id,
    version,
    reason: "The time changed.",
    text: "Can I restart it tomorrow?",
    answers: "Morning\nEvening",
    confirm: true,
  };
  const results = await Promise.all([
    sender.call(tool, change),
    sender.call(tool, change),
  ]);
  expect(results.filter(({ ok }) => ok)).toHaveLength(1);
  const messages = await sender.sent();
  expect(messages).toMatchObject([
    { state: "waiting", text: change.text },
    { id, state: "superseded", text: QUESTION.text },
  ]);
  const next = String(messages[0]?.id);
  expect(next).not.toBe(id);
  await press(id, "“Now”", {}, page);
  expect(await sender.sent()).toMatchObject([
    { id: next, state: "waiting" },
    { id, state: "superseded" },
  ]);
  await press(next, "“Morning”");
  expect(await sender.sent()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: next,
        state: "answered",
        picked: "Morning",
      }),
    ]),
  );
});
