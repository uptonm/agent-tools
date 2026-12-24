import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { Asked, DecisionKind } from "../apps/mcp/decisions/kind";
import type { CurrentText, Home, NextText } from "../apps/mcp/suggestions/home";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { reroutePush } from "./fake-push";
import { makePushKeys, startFakePush } from "./fake-push-server";

// Suggested changes to texts, on a real Postgres. The texts live in an invented home.

const PLACE = "docs/specs/backups.md";
const TEXT = `# Backups

Every machine makes one.

## Nightly copy

The nightly copy starts at 2:00 AM and is kept for 7 days.

- It covers the photos.
- It asks first.

## Weekly copy

- It covers the notes.
- It asks first.
`;
const NIGHTLY = "The nightly copy starts at 2:00 AM and is kept for 7 days.";
const LATER = "The nightly copy starts at 3:30 AM and is kept for 7 days.";
const LONGER = "The nightly copy starts at 2:00 AM and is kept for 30 days.";

/** What the site knows: the kind of the home that a test uses. */
const kinds: Record<string, DecisionKind> = {};

const push = startFakePush();
let putBack: () => void;
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  await mock.module("../apps/mcp/decision-kinds", () => ({
    decisionKinds: kinds,
  }));
  const { suggestionsFor } = await import(
    "../apps/mcp/suggestions/suggestions"
  );
  const { NotAgain } = await import("../apps/mcp/decisions/kind");
  const look = await import("../apps/mcp/decisions/look");
  const decide = await import("../apps/mcp/decisions/decide");
  const { nextTime, runDue } = await import("../apps/mcp/decisions/carry-out");
  const { turnOn } = await import("../apps/mcp/notify/turn-on");
  const agents = await import("../apps/mcp/db/agents");
  const { addSuggestion, tidySuggestions } = await import(
    "../apps/mcp/db/suggestions"
  );
  const { db } = await import("../apps/mcp/db/client");
  return {
    ...look,
    ...decide,
    ...agents,
    suggestionsFor,
    NotAgain,
    nextTime,
    runDue,
    turnOn,
    addSuggestion,
    tidySuggestions,
    db,
  };
}

/** Texts in memory, which behave as a repo does: each save makes a new version. */
class FakeHome implements Home {
  readonly kind = "fake";
  readonly texts = new Map<string, CurrentText>([
    [PLACE, { text: TEXT, version: "1" }],
  ]);
  readonly saved: NextText[] = [];
  /** Runs before the next save, such as somebody who's faster. */
  before: (() => void) | undefined;
  /** What goes wrong with the next save: before it's done, or after. */
  fails: "before" | "after" | "for good" | undefined;
  isDown = false;
  /** Runs in the middle of the next look at a text. */
  whileReading: (() => Promise<unknown>) | undefined;
  /** Runs in the middle of the next save. */
  whileSaving: (() => Promise<unknown>) | undefined;

  nameOf = (place: string) => (place === PLACE ? "Backups" : "Something new");

  put(text: string, place = PLACE) {
    this.texts.set(place, { text, version: randomUUID() });
  }

  get text() {
    return this.texts.get(PLACE)?.text;
  }

  async read(_: string, place: string) {
    if (this.isDown) throw new Error("The repo doesn't answer.");
    const { whileReading } = this;
    this.whileReading = undefined;
    await whileReading?.();
    return this.texts.get(place);
  }

  async save(_: string, place: string, next: NextText) {
    const { before, fails, whileSaving } = this;
    this.before = undefined;
    this.fails = undefined;
    this.whileSaving = undefined;
    await whileSaving?.();
    before?.();
    if (fails === "before") throw new Error("No way there.");
    if (fails === "for good") throw new app.NotAgain("The repo is archived.");
    if (this.texts.get(place)?.version !== next.version) return false;
    this.put(next.text, place);
    this.saved.push(next);
    if (fails === "after") throw new Error("No way back.");
    return true;
  }
}

let home: FakeHome;
let fake: ReturnType<typeof app.suggestionsFor>;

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
  for (const table of ["suggestions", "decisions", "devices"]) {
    await database.query(`delete from ${table}`);
  }
  push.deliveries.length = 0;
  home = new FakeHome();
  fake = app.suggestionsFor(home);
  kinds.fake = fake.decision;
});

async function addAgent(name: string) {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID(), name],
  );
  return { userId: OWNER, agentId: rows[0].id as string };
}

type Agent = Awaited<ReturnType<typeof addAgent>>;

const suggest = (
  agent: Agent,
  before: string | undefined,
  after: string,
  more: { section?: string; why?: string; place?: string } = {},
) =>
  fake.suggest(agent, more.place ?? PLACE, {
    before,
    after,
    section: more.section,
    why: more.why ?? "It overlaps.",
  });

/** All decisions so far, the first one first. */
async function requests(): Promise<Asked[]> {
  const { rows } = await database.query(
    'select user_id as "userId", id, about from decisions order by created_at',
  );
  return rows;
}

async function last(): Promise<Asked> {
  const request = (await requests()).at(-1);
  if (!request) throw new Error("Nothing was asked.");
  return request;
}

/** What the owner sees, and what comes of it: the request with exactly that in it. */
async function look(request?: Asked) {
  const asked = request ?? (await last());
  const shown = await fake.decision.show(asked);
  return { shown, answered: { ...asked, version: shown?.version } };
}

// As `decisions` calls it, to do that twice, too late, or with something in between.
const yes = (asked: Asked) => fake.decision.yes?.(asked);
const no = (asked: Asked, why?: string) => fake.decision.no?.(asked, why);
const choose = (asked: Asked, id: string) => fake.decision.choose?.(asked, id);

/** As the page has it when the owner opens it. */
async function open(request?: Asked) {
  const { id } = request ?? (await last());
  const decision = await app.findDecision(OWNER, id);
  if (!decision) throw new Error("There is no such decision.");
  return decision;
}

type Said = Parameters<typeof app.answer>[3];

/** The owner looks and presses a button. */
async function press(said: Said = { answer: "yes" }, request?: Asked) {
  const { id, seen = "" } = await open(request);
  return app.answer(OWNER, id, seen, said);
}

const statusOf = async (agent: Agent, { id }: { id: string }) =>
  (await fake.outcome(agent.agentId, id)).status;

test("the owner sees a suggestion, says yes, and it's saved once", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  expect(suggested).toMatchObject({ status: "waiting" });
  const { shown, answered } = await look();
  expect(shown).toEqual({
    title: "Change Backups",
    version: suggested.id,
    from: { name: "Atlas", returnsTo: "https://agent.example/callback" },
    words: "It overlaps.",
    details: {
      before: TEXT,
      suggestions: [
        {
          id: suggested.id,
          after: TEXT.replace(NIGHTLY, LATER),
        },
      ],
    },
  });
  await yes(answered);
  await yes(answered);
  expect(home.text).toBe(TEXT.replace(NIGHTLY, LATER));
  expect(home.saved).toEqual([
    {
      text: TEXT.replace(NIGHTLY, LATER),
      version: "1",
      by: "Atlas",
      why: "It overlaps.",
    },
  ]);
  expect(await statusOf(atlas, suggested)).toBe("saved");
  expect((await look()).shown).toBeUndefined();
});

test("the owner answers on the page, and hears of it once", async () => {
  const phone = push.addBrowser();
  await app.turnOn(OWNER, { name: "iPhone", ...phone.subscription });
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  for (let left = 200; phone.shown().length === 0 && left > 0; left--) {
    await Bun.sleep(20);
  }
  await Bun.sleep(100);
  expect(phone.shown()).toMatchObject([
    { title: "Suggestion: Backups", body: "“Atlas” suggests a change." },
  ]);
  expect(await app.countWaiting(OWNER)).toBe(1);
  expect((await open()).can).toMatchObject({
    yes: false,
    choose: true,
    no: true,
  });

  // What they looked at before the second one came doesn't count.
  const { id, seen = "" } = await open();
  await suggest(atlas, NIGHTLY, "Something else.");
  const pressed = { answer: "choice", choice: second.id } as const;
  expect(await app.answer(OWNER, id, seen, pressed)).toBe("changed");
  expect(home.saved).toEqual([]);
  expect(await press(pressed)).toBe("done");
  expect(home.text).toBe(TEXT.replace(NIGHTLY, LONGER));
  expect(await app.countWaiting(OWNER)).toBe(0);
});

test("a yes that doesn't work is tried again, and can be dropped", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  home.fails = "after";
  expect(await press()).toBe("answered");
  const [request] = await requests();
  // The page still says what the yes was for, though the text has it already.
  expect((await open(request)).status).toBe("answered");
  const next = await app.nextTime();
  if (!next) throw new Error("Nothing is due.");
  await app.runDue(next);
  expect((await open(request)).status).toBe("done");
  expect(home.saved).toHaveLength(1);
  expect(await statusOf(atlas, first)).toBe("saved");

  // Once it's no use to go on, the owner decides again.
  home.put(TEXT);
  const second = await suggest(atlas, NIGHTLY, LATER);
  home.fails = "for good";
  expect(await press()).toBe("stuck");
  const stuck = await open();
  expect(stuck).toMatchObject({
    problem: "The repo is archived.",
    shown: { words: "It overlaps.", version: second.id },
  });
  expect(await statusOf(atlas, second)).toBe("failed");
  expect(await app.tryAgain(OWNER, stuck.id)).toBe("done");
  expect(await statusOf(atlas, second)).toBe("saved");

  // Dropped, it isn't saved, and one that came meanwhile gets its turn.
  home.put(TEXT);
  const third = await suggest(atlas, NIGHTLY, LATER);
  const { id } = await last();
  for (let time = 0; time < 5; time++) {
    home.fails = "before";
    if (time === 0) expect(await press()).toBe("answered");
    else await app.runDue((await app.nextTime()) ?? new Date());
  }
  const before = (await requests()).length;
  expect((await app.findDecision(OWNER, id))?.status).toBe("stuck");
  const fourth = await suggest(muse, NIGHTLY, LONGER);
  expect(await app.drop(OWNER, id)).toBe("dropped");
  expect(await statusOf(atlas, third)).toBe("failed");
  expect(await statusOf(muse, fourth)).toBe("waiting");
  expect(home.text).toBe(TEXT);
  expect(await requests()).toHaveLength(before + 1);
  expect((await open()).shown?.version).toBe(fourth.id);
  quiet.mockRestore();
});

test("a dropped yes is over, and the one that wasn't picked waits again", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  const { answered } = await look();
  // It didn't even get as far as the text.
  home.isDown = true;
  await expect(choose(answered, first.id)).rejects.toThrow("doesn't answer");
  home.isDown = false;
  for (let time = 0; time < 2; time++) {
    await fake.decision.dropped?.(answered);
    expect(await statusOf(atlas, first)).toBe("failed");
    expect(await statusOf(muse, second)).toBe("waiting");
    expect(await requests()).toHaveLength(2);
    expect((await open()).shown?.version).toBe(second.id);
  }
  expect(home.saved).toEqual([]);
});

test("a new text, and only while there's none", async () => {
  const atlas = await addAgent("Atlas");
  const place = "docs/specs/new.md";
  const suggested = await suggest(atlas, undefined, "\n# New\n\nHi.\n\n", {
    place,
  });
  const { shown, answered } = await look();
  expect(shown).toMatchObject({
    title: "Add Something new",
    details: { before: "", suggestions: [{ after: "# New\n\nHi.\n" }] },
  });
  await yes(answered);
  expect(home.texts.get(place)?.text).toBe("# New\n\nHi.\n");
  expect(await statusOf(atlas, suggested)).toBe("saved");
  await expect(suggest(atlas, undefined, "# Other", { place })).rejects.toThrow(
    "There's a text with this name already.",
  );
});

test("a paragraph can go, get more after it, or be one of a list", async () => {
  const atlas = await addAgent("Atlas");
  const approve = async (before: string, after: string, section?: string) => {
    home.put(TEXT);
    await suggest(atlas, before, after, { section });
    await yes((await look()).answered);
    return home.text;
  };
  expect(await approve(NIGHTLY, "")).toBe(TEXT.replace(`${NIGHTLY}\n\n`, ""));
  expect(await approve("- It covers the photos.", "")).toBe(
    TEXT.replace("- It covers the photos.\n", ""),
  );
  expect(await approve(`\n${NIGHTLY}  \n`, `${NIGHTLY}\n\nMore.`)).toBe(
    TEXT.replace(NIGHTLY, `${NIGHTLY}\n\nMore.`),
  );
  expect(
    await approve(
      "- It asks first.",
      "- It never asks.",
      "section-weekly-copy",
    ),
  ).toBe(TEXT.replace(/It asks first\.\n$/, "It never asks.\n"));

  home.put(TEXT.replaceAll("\n", "\r\n"));
  await suggest(atlas, NIGHTLY, "One.\n\nTwo.");
  await yes((await look()).answered);
  expect(home.text).toBe(
    TEXT.replace(NIGHTLY, "One.\n\nTwo.").replaceAll("\n", "\r\n"),
  );
});

test("what can't work is refused, and the owner isn't asked", async () => {
  const atlas = await addAgent("Atlas");
  for (const [before, after, message, more] of [
    ["Not there.", "x", "no such paragraph"],
    ["nightly copy", "x", "no such paragraph"],
    ["- It asks first.", "x", "is there 2 times"],
    [NIGHTLY, "x", "no such paragraph", { section: "section-weekly-copy" }],
    [NIGHTLY, NIGHTLY, "says exactly this already"],
    [NIGHTLY, "x".repeat(200_000), "longer than 200,000"],
    [NIGHTLY, "x", "Say why", { why: " " }],
    [NIGHTLY, "x", "Say why", { why: "x".repeat(2_001) }],
    [undefined, "x", "already"],
    [undefined, " \n", "Nothing would be left", { place: "new.md" }],
    [NIGHTLY, "x", "no such text", { place: "new.md" }],
  ] as const) {
    await expect(suggest(atlas, before, after, more)).rejects.toThrow(message);
  }
  expect(await requests()).toEqual([]);
  expect((await database.query("select from suggestions")).rowCount).toBe(0);
});

test("two for the same paragraph are one request, and the other agent hears of it", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const early = await look();
  const second = await suggest(muse, NIGHTLY, LONGER);
  const other = await suggest(muse, "Every machine makes one.", "All do.");
  expect(await requests()).toHaveLength(2);

  const [request] = await requests();
  const { shown, answered } = await look(request);
  expect(shown).toMatchObject({
    line: "2 suggestions to pick from",
    choices: [
      { value: first.id, from: { name: "Atlas" }, words: "It overlaps." },
      { value: second.id, from: { name: "Muse" }, words: "It overlaps." },
    ],
    details: { suggestions: [{ id: first.id }, { id: second.id }] },
  });
  expect(shown?.from).toBeUndefined();
  expect(shown?.version).not.toBe(early.shown?.version);
  // There's nothing to say yes to, and no third choice.
  await expect(yes(answered)).rejects.toBeInstanceOf(app.NotAgain);
  await expect(choose(answered, randomUUID())).rejects.toBeInstanceOf(
    app.NotAgain,
  );
  expect(home.saved).toEqual([]);

  await choose(answered, second.id);
  await choose(answered, second.id);
  expect(home.text).toBe(TEXT.replace(NIGHTLY, LONGER));
  expect(home.saved).toHaveLength(1);
  expect(await statusOf(atlas, first)).toBe("outdated");
  expect((await fake.outcome(atlas.agentId, first.id)).message).toContain(
    "The text has changed",
  );
  expect(await statusOf(muse, second)).toBe("saved");
  // Another paragraph of the same text isn't touched.
  expect(await statusOf(muse, other)).toBe("waiting");
  await yes((await look()).answered);
  expect(home.text).toContain("All do.");
  expect(await requests()).toHaveLength(2);
});

test("several at the same moment are one request too", async () => {
  const agents = await Promise.all(
    ["Atlas", "Muse", "Iris", "Juno", "Nova", "Vega"].map(addAgent),
  );
  const lines = Array.from({ length: 9 }, (_, line) => `Line ${line}.`);
  home.put(lines.join("\n\n"));
  for (const [round, line] of lines.entries()) {
    await Promise.all(
      agents.map((agent, index) => suggest(agent, line, `${index}`)),
    );
    expect(await requests()).toHaveLength(round + 1);
    expect((await look()).shown?.choices).toHaveLength(agents.length);
  }
});

test("no goes to all that the owner saw, with their sentence", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  const { answered } = await look();
  await no(answered, " Keep it at 2. ");
  await no(answered, "Something else");
  for (const [agent, suggestion] of [
    [atlas, first],
    [muse, second],
  ] as const) {
    expect(await fake.outcome(agent.agentId, suggestion.id)).toEqual({
      id: suggestion.id,
      status: "denied",
      message: "The owner said no.",
      answer: "Keep it at 2.",
    });
  }
  expect(home.saved).toEqual([]);
  expect(await requests()).toHaveLength(1);
  // Nothing private stays, but the owner's sentence, which nobody else can read.
  const { rows } = await database.query("select * from suggestions");
  for (const row of rows) expect(row.encrypted_change).toBeNull();
  expect(JSON.stringify(rows)).not.toContain("Keep it");
});

test("an answer only counts for what the owner saw", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  // While their no is on its way, another agent suggests something.
  const first = await suggest(atlas, NIGHTLY, LATER);
  const denied = await look();
  const second = await suggest(muse, NIGHTLY, LONGER);
  await no(denied.answered);
  await no(denied.answered);
  expect(await statusOf(atlas, first)).toBe("denied");
  expect(await statusOf(muse, second)).toBe("waiting");
  expect(await requests()).toHaveLength(2);
  expect(await fake.decision.show(denied.answered)).toBeUndefined();

  // While their yes is, the agent puts something else in its place.
  const approved = await look();
  expect(approved.shown?.version).toBe(second.id);
  const third = await suggest(muse, NIGHTLY, "Delete everything.");
  for (let time = 0; time < 2; time++) {
    await expect(yes(approved.answered)).rejects.toBeInstanceOf(app.NotAgain);
  }
  expect(home.saved).toEqual([]);
  expect(await statusOf(muse, second)).toBe("replaced");
  expect((await look()).shown?.version).toBe(third.id);
  expect(await requests()).toHaveLength(3);
});

/** Those that wait and that nobody asks the owner about. There may never be any. */
async function forgotten() {
  const { rows } = await database.query(
    "select s.* from suggestions s where s.status = 'waiting' and not exists (select from decisions d where d.about = s.request::text and d.status = 'waiting')",
  );
  return rows;
}

test("one that comes while an answer is carried out isn't forgotten", async () => {
  const [atlas, muse, iris] = [
    await addAgent("Atlas"),
    await addAgent("Muse"),
    await addAgent("Iris"),
  ];
  await suggest(atlas, NIGHTLY, LATER);
  const { answered } = await look();
  // Too late for what the owner saw.
  const second = await suggest(muse, NIGHTLY, LONGER);
  await database.query("update decisions set status = 'answered'");
  // And this one comes after `no` has looked for what's left.
  let third = "";
  home.whileReading = async () => {
    third = (await suggest(iris, NIGHTLY, "Never.")).id;
  };
  await no(answered);
  expect(third).not.toBe("");
  expect(await forgotten()).toEqual([]);
  expect((await open()).shown?.choices?.map(({ value }) => value)).toEqual([
    second.id,
    third,
  ]);
});

/** Muse joins the only request while `ending` ends what's in it. It's saved a little later than it looked. */
async function joinDuring(muse: Agent, ending: () => Promise<unknown>) {
  const { about } = await last();
  let ended: Promise<unknown> | undefined;
  await app.db().transaction(async (transaction) => {
    const change = { before: NIGHTLY, after: LONGER, section: "", why: "" };
    await app.addSuggestion(
      transaction,
      {
        ...muse,
        kind: "fake",
        place: PLACE,
        change: { ...change, isOnly: true },
      },
      (waiting) => (waiting.length > 0 ? about : undefined),
    );
    ended = ending().catch(String);
    await Bun.sleep(150);
  });
  await ended;
  return statusesOf(muse);
}

async function statusesOf({ agentId }: Agent) {
  const { rows } = await database.query(
    "select status from suggestions where agent_id = $1",
    [agentId],
  );
  return rows.map(({ status }) => status);
}

test("one that's being saved while the others end isn't forgotten", async () => {
  const [atlas, muse, iris] = [
    await addAgent("Atlas"),
    await addAgent("Muse"),
    await addAgent("Iris"),
  ];
  const start = async () => {
    await database.query("delete from suggestions");
    home.put(TEXT);
    await suggest(atlas, NIGHTLY, LATER);
    return (await look()).answered;
  };

  let answered = await start();
  await database.query("update decisions set status = 'answered'");
  expect(await joinDuring(muse, async () => no(answered))).toEqual(["waiting"]);
  expect(await forgotten()).toEqual([]);

  // A yes that can't be saved for good.
  answered = await start();
  await database.query("update decisions set status = 'answered'");
  home.fails = "for good";
  expect(await joinDuring(muse, async () => yes(answered))).toEqual([
    "waiting",
  ]);
  expect(await forgotten()).toEqual([]);

  // One that can: the paragraph isn't there any more.
  answered = await start();
  expect(await joinDuring(muse, async () => yes(answered))).toEqual([
    "outdated",
  ]);

  // The text changes. Muse saw the old one, so that one has to end too.
  await start();
  home.put(TEXT.replace(NIGHTLY, "It's gone."));
  expect(await joinDuring(muse, () => look())).toEqual(["outdated"]);

  // The same when only the agent looks. Nobody has seen yet that Muse's ended too.
  await start();
  const { rows } = await database.query(
    "select id from suggestions where agent_id = $1",
    [atlas.agentId],
  );
  home.put(TEXT.replace(NIGHTLY, "It's gone."));
  expect(await joinDuring(muse, () => statusOf(atlas, rows[0]))).toEqual([
    "waiting",
  ]);
  expect(await forgotten()).toEqual([]);

  // Iris waits too, so Muse can join after the owner has picked Atlas's.
  await start();
  await suggest(iris, NIGHTLY, "Never.");
  ({ answered } = await look());
  const [picked = ""] = answered.version?.split(" ") ?? [];
  let joined: Promise<unknown> | undefined;
  home.whileSaving = () =>
    new Promise((goOn) => {
      joined = joinDuring(muse, async () => goOn(undefined));
    });
  await choose(answered, picked);
  await joined;
  expect(await statusesOf(muse)).toEqual(["outdated"]);

  await start();
  const leave = () => app.disconnectAgent(OWNER, atlas.agentId);
  expect(await joinDuring(muse, leave)).toEqual(["waiting"]);
  expect(await forgotten()).toEqual([]);
});

test("what can't be shown in full gets no yes", async () => {
  const atlas = await addAgent("Atlas");
  const many = "New.\n\n".repeat(6_000);
  await expect(suggest(atlas, NIGHTLY, many)).rejects.toThrow(
    "That's too much at once",
  );
  expect(await requests()).toEqual([]);
  // The text can also grow later on.
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const { answered } = await look();
  home.put(TEXT + "Word. ".repeat(33_333));
  expect((await look(answered)).shown).toBeDefined();
  expect((await open()).status).toBe("gone");
  expect(await statusOf(atlas, suggested)).toBe("outdated");
});

test("whatever happens at the same moment, none is forgotten", async () => {
  const agents = await Promise.all(
    ["Atlas", "Muse", "Iris", "Juno", "Nova", "Vega"].map((name) =>
      addAgent(name),
    ),
  );
  for (let round = 0; round < 24; round++) {
    const leaving = await addAgent("Leaving");
    await suggest(leaving, NIGHTLY, `Leaving ${round}.`);
    const { id, seen = "" } = await open();
    await Promise.all([
      app.disconnectAgent(OWNER, leaving.agentId),
      app.answer(OWNER, id, seen, { answer: "no" }),
      ...agents.map((agent, index) =>
        Bun.sleep((index * round) % 9).then(() =>
          suggest(agent, NIGHTLY, `Round ${round}.`),
        ),
      ),
    ]);
    expect(await forgotten()).toEqual([]);
  }
});

test("one that no longer fits is gone, and its agent hears why", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const { answered } = await look();
  // Another part of the text doesn't matter, nor another name of its section.
  home.put(TEXT.replace("Every", "Each").replace("## Nightly", "## Daily"));
  expect((await look()).shown).toBeDefined();
  home.isDown = true;
  await expect(look()).rejects.toThrow("doesn't answer");
  home.isDown = false;
  expect(await statusOf(atlas, suggested)).toBe("waiting");

  home.put(TEXT.replace(NIGHTLY, LONGER));
  await expect(yes(answered)).rejects.toThrow("no longer fits");
  expect(home.saved).toEqual([]);
  expect(await statusOf(atlas, suggested)).toBe("outdated");
  expect((await open()).status).toBe("gone");

  // Also when only the agent looks, or whoever has the text says so.
  const again = await suggest(atlas, LONGER, LATER);
  const other = await suggest(atlas, "Every machine makes one.", "All do.");
  expect(await app.countWaiting(OWNER)).toBe(2);
  home.put(TEXT);
  expect(await statusOf(atlas, again)).toBe("outdated");
  expect(await app.countWaiting(OWNER)).toBe(1);
  await fake.textChanged(OWNER, PLACE);
  expect(await app.countWaiting(OWNER)).toBe(1);
  home.texts.delete(PLACE);
  await fake.textChanged(OWNER, PLACE);
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await statusOf(atlas, other)).toBe("outdated");
});

test("one for a paragraph that's there twice never moves to the other", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, "- It asks first.", "- It doesn't.", {
    section: "section-nightly-copy",
  });
  home.put(TEXT.replace("- It asks first.\n", ""));
  expect((await look()).shown).toBeUndefined();
  expect(await statusOf(atlas, suggested)).toBe("outdated");
});

test("saving is safe to repeat, wherever it stopped", async () => {
  const atlas = await addAgent("Atlas");
  const more = `${NIGHTLY}\n\nMore.`;
  for (const [before, after] of [
    [NIGHTLY, LATER],
    // The old paragraph is still there after this one was saved.
    [NIGHTLY, more],
    [NIGHTLY, ""],
    ["- It covers the photos.", "- It covers the photos.\n- And more."],
  ] as const) {
    const wanted = TEXT.replace(after ? before : `${before}\n\n`, after);
    for (const fails of ["before", "after"] as const) {
      for (const meanwhile of [false, true]) {
        home.put(TEXT);
        home.saved.length = 0;
        const suggested = await suggest(atlas, before, after);
        const { answered } = await look();
        home.fails = fails;
        expect(await yes(answered)?.catch(String)).toContain("No way");
        expect(await statusOf(atlas, suggested)).toBe("saving");
        const edit = (text = "") =>
          meanwhile ? text.replace("Every", "Each") : text;
        if (meanwhile) home.put(edit(home.text));
        await yes(answered);
        await yes(answered);
        expect(home.text).toBe(edit(wanted));
        expect(home.saved).toHaveLength(1);
        expect(await statusOf(atlas, suggested)).toBe("saved");
      }
    }
  }
});

test("somebody who saves at the same moment loses nothing", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const { answered } = await look();
  home.before = () => home.put(TEXT.replace("Every", "Each"));
  await yes(answered);
  expect(home.text).toBe(TEXT.replace("Every", "Each").replace(NIGHTLY, LATER));
  expect(await statusOf(atlas, suggested)).toBe("saved");
});

test("the same answer twice at once saves once, and neither run says it failed", async () => {
  const atlas = await addAgent("Atlas");
  for (const after of [LATER, `${NIGHTLY}\n\nMore.`, ""]) {
    // The second run starts at another moment of the first each time.
    for (let wait = 0; wait < 24; wait += 2) {
      home.put(TEXT);
      home.saved.length = 0;
      const suggested = await suggest(atlas, NIGHTLY, after);
      const { answered } = await look();
      await Promise.all([
        yes(answered),
        Bun.sleep(wait).then(() => yes(answered)),
      ]);
      expect(home.saved).toHaveLength(1);
      expect(await statusOf(atlas, suggested)).toBe("saved");
    }
  }
});

test("when it can't be saved, the others wait for the owner again", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  const { answered } = await look();
  home.fails = "for good";
  expect(await choose(answered, first.id)?.catch(String)).toContain("archived");
  expect(await statusOf(atlas, first)).toBe("failed");
  expect(await statusOf(muse, second)).toBe("waiting");
  expect((await look()).shown?.version).toBe(second.id);
  expect(await requests()).toHaveLength(2);
});

test("the same one again changes nothing, and another one replaces it", async () => {
  const atlas = await addAgent("Atlas");
  const first = await suggest(atlas, NIGHTLY, LATER);
  expect(await suggest(atlas, NIGHTLY, LATER, { why: "Again." })).toEqual(
    first,
  );
  const second = await suggest(atlas, NIGHTLY, LONGER);
  expect(await requests()).toHaveLength(1);
  expect(await statusOf(atlas, first)).toBe("replaced");
  const { shown, answered } = await look();
  expect(shown?.version).toBe(second.id);
  expect(shown?.choices).toBeUndefined();

  // The owner's no counts until the agent has heard it.
  await no(answered);
  expect(await suggest(atlas, NIGHTLY, LONGER)).toMatchObject({
    id: second.id,
    status: "denied",
  });
  expect(await statusOf(atlas, second)).toBe("denied");
  const third = await suggest(atlas, NIGHTLY, LONGER);
  expect(third).toMatchObject({ status: "waiting" });
  expect(await requests()).toHaveLength(2);
});

test("an agent hears only of its own, and can't fill the page", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const text = Array.from({ length: 12 }, (_, i) => `Line ${i}.`).join("\n\n");
  home.put(text);
  const first = await suggest(atlas, "Line 0.", "x");
  await expect(fake.outcome(muse.agentId, first.id)).rejects.toThrow("no such");
  const elsewhere = app.suggestionsFor(
    Object.assign(new FakeHome(), { kind: "other" }),
  );
  await expect(elsewhere.outcome(atlas.agentId, first.id)).rejects.toThrow(
    "no such",
  );
  for (let line = 1; line < 10; line++) {
    await suggest(atlas, `Line ${line}.`, "x");
  }
  await expect(suggest(atlas, "Line 10.", "x")).rejects.toThrow("too many");
  await suggest(muse, "Line 10.", "x");
  // In place of an earlier one, it's not one more.
  expect(await suggest(atlas, "Line 0.", "y")).toMatchObject({
    status: "waiting",
  });
  expect(await requests()).toHaveLength(11);
});

test("an agent's suggestions end when it's disconnected, and others stay", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  const { answered } = await look();
  await suggest(atlas, "Every machine makes one.", "All do.");
  expect(await app.countWaiting(OWNER)).toBe(2);
  await app.disconnectAgent(OWNER, atlas.agentId);
  expect(await app.countWaiting(OWNER)).toBe(1);
  const [request] = await requests();
  expect((await look(request)).shown).toMatchObject({ version: second.id });
  await expect(choose(answered, first.id)).rejects.toBeInstanceOf(app.NotAgain);
  expect(home.saved).toEqual([]);
  await expect(suggest(atlas, NIGHTLY, "x")).rejects.toThrow("disconnected");
});

test("one that waits never ends by itself, and what's over goes", async () => {
  const atlas = await addAgent("Atlas");
  const waiting = await suggest(atlas, NIGHTLY, LATER);
  const denied = await suggest(atlas, "Every machine makes one.", "x");
  await no((await look()).answered);
  await database.query(
    "update suggestions set created_at = now() - interval '1 year', changed_at = now() - interval '1 year'",
  );
  await app.tidySuggestions();
  expect(await statusOf(atlas, waiting)).toBe("waiting");
  await expect(statusOf(atlas, denied)).rejects.toThrow("no such");
});

test("nothing of a suggestion can be read in the database", async () => {
  const atlas = await addAgent("Atlas");
  await suggest(atlas, NIGHTLY, LATER, { why: "Privately." });
  const { rows } = await database.query("select * from suggestions");
  expect(JSON.stringify(rows)).not.toMatch(/nightly|Privately/);
});
