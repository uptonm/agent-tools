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
import {
  addChange,
  checkChange,
  isChangeIn,
  readingOf,
} from "../apps/mcp/suggestions/change";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { reroutePush } from "./fake-push";
import { makePushKeys, startFakePush } from "./fake-push-server";
import { FakeHome } from "./fake-text-home";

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
  const { withdrawEmpty } = await import("../apps/mcp/suggestions/withdraw");
  const { addSuggestion, tidySuggestions } = await import(
    "../apps/mcp/db/suggestions"
  );
  const { db } = await import("../apps/mcp/db/client");
  return {
    ...look,
    ...decide,
    ...agents,
    suggestionsFor,
    withdrawEmpty,
    NotAgain,
    nextTime,
    runDue,
    turnOn,
    addSuggestion,
    tidySuggestions,
    db,
  };
}

/** One text of a home, with the others there too. */
class Backups extends FakeHome {
  constructor() {
    super({ [PLACE]: "Backups" });
    this.text = TEXT;
  }

  get text() {
    return this.textIn(PLACE) ?? "";
  }

  set text(text: string) {
    this.put(PLACE, text);
  }
}

let home: Backups;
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
  home = new Backups();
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

/** As the page of the agent does it. */
const disconnect = async ({ agentId }: Agent) =>
  app.withdrawEmpty(await app.disconnectAgent(OWNER, agentId));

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
  if (decision.isUnreadable) throw new Error("It can't be read.");
  return decision;
}

type Said = Parameters<typeof app.answer>[3];

const picked = ({ id }: { id: string }) =>
  ({ answer: "choice", choice: id }) as const;

/** The owner looks and presses a button. */
async function press(said: Said = { answer: "yes" }, request?: Asked) {
  const { id, seen = "" } = await open(request);
  return app.answer(OWNER, id, seen, said);
}

const statusOf = async (agent: Agent, { id }: { id: string }) =>
  (await fake.outcome(agent.agentId, id)).status;

/** As the database has it, without a look at what's true by now. */
async function rowOf({ id }: { id: string }) {
  const { rows } = await database.query(
    "select * from suggestions where id = $1",
    [id],
  );
  return rows[0];
}

/** What's tried again by itself is tried now. */
const goOn = async () => app.runDue((await app.nextTime()) ?? new Date());

/** For the texts' home, which isn't asked each time that an agent asks. */
const tenMinutesLater = () =>
  database.query(
    "update suggestions set looked_at = looked_at - interval '10 minutes'",
  );

test("the owner sees a suggestion, says yes, and it's saved once", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  expect(suggested).toMatchObject({ status: "waiting" });
  const { shown, answered } = await look();
  expect(shown).toEqual({
    title: "Change Backups",
    version: suggested.id,
    from: {
      agentId: atlas.agentId,
      name: "Atlas",
      returnsTo: "https://agent.example/callback",
    },
    words: "It overlaps.",
    place: PLACE,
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
      id: suggested.id,
      text: TEXT.replace(NIGHTLY, LATER),
      version: expect.any(String),
      change: expect.anything(),
      isProposed: false,
    },
  ]);
  expect(await statusOf(atlas, suggested)).toBe("saved");
  expect((await look()).shown).toBeUndefined();
});

test("the owner answers on the page, and hears of it once", async () => {
  const phone = push.addBrowser();
  await app.turnOn(OWNER, { name: "iPhone", ...phone.subscription });
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  for (let left = 200; phone.shown().length === 0 && left > 0; left--) {
    await Bun.sleep(20);
  }
  await Bun.sleep(100);
  expect(phone.shown()).toMatchObject([
    { title: "Approval: Backups", body: "“Atlas” suggests a change." },
  ]);
  expect(await app.countWaiting(OWNER)).toBe(1);
  expect((await open()).can).toMatchObject({
    yes: false,
    choose: true,
    no: true,
  });

  // What Atlas had when they looked is gone, and they haven't seen what it has now.
  const { id, seen = "" } = await open();
  const third = await suggest(atlas, NIGHTLY, "Something else.");
  for (const gone of [first, third]) {
    expect(await app.answer(OWNER, id, seen, picked(gone))).toBe("changed");
  }
  expect(home.saved).toEqual([]);
  expect(await app.answer(OWNER, id, seen, picked(second))).toBe("done");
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
  await goOn();
  expect((await open(request)).status).toBe("done");
  expect(home.saved).toHaveLength(1);
  expect(await statusOf(atlas, first)).toBe("saved");

  // Once it's no use to go on, the owner decides again.
  home.text = TEXT;
  const second = await suggest(atlas, NIGHTLY, LATER);
  home.fails = "for good";
  expect(await press()).toBe("stuck");
  const stuck = await open();
  expect(stuck).toMatchObject({
    problem: { text: "The repo is archived.", isOurs: true },
    shown: { words: "It overlaps.", version: second.id },
  });
  expect(await statusOf(atlas, second)).toBe("failed");
  expect(await app.tryAgain(OWNER, stuck.id)).toBe("done");
  expect(await statusOf(atlas, second)).toBe("saved");

  // Dropped, it isn't saved, and one that came meanwhile gets its turn.
  home.text = TEXT;
  const third = await suggest(atlas, NIGHTLY, LATER);
  const { id } = await last();
  for (let time = 0; time < 5; time++) {
    home.fails = "before";
    if (time === 0) expect(await press()).toBe("answered");
    else await goOn();
  }
  const before = (await requests()).length;
  expect((await app.findDecision(OWNER, id))?.status).toBe("stuck");
  // Nobody tries it any more, so its agent doesn't hear that somebody does.
  expect(await fake.outcome(atlas.agentId, third.id)).toEqual({
    id: third.id,
    status: "saving",
    message:
      "It was approved. As far as Agent Tools knows, it isn't in the text yet, so check again later.",
  });
  const fourth = await suggest(muse, NIGHTLY, LONGER);
  expect(await app.drop(OWNER, id)).toBe("dropped");
  expect(await statusOf(atlas, third)).toBe("dropped");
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
    expect(await statusOf(atlas, first)).toBe("dropped");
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
    title: "Add a new spec",
    details: {
      theirName: place,
      before: "",
      suggestions: [{ after: "# New\n\nHi.\n" }],
    },
  });
  await yes(answered);
  expect(home.textIn(place)).toBe("# New\n\nHi.\n");
  expect(await statusOf(atlas, suggested)).toBe("saved");
  await expect(suggest(atlas, undefined, "# Other", { place })).rejects.toThrow(
    "There's a text with this name already.",
  );
});

test("a paragraph can go, get more after it, or be one of a list", async () => {
  const atlas = await addAgent("Atlas");
  const approve = async (before: string, after: string, section?: string) => {
    home.text = TEXT;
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

  home.text = TEXT.replaceAll("\n", "\r\n");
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
  home.text = lines.join("\n\n");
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
  await no(answered, "Keep it at 2.");
  await no(answered, "Something else");
  for (const [agent, suggestion] of [
    [atlas, first],
    [muse, second],
  ] as const) {
    expect(await fake.outcome(agent.agentId, suggestion.id)).toEqual({
      id: suggestion.id,
      status: "denied",
      message: "It was denied.",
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
    const section = "section-nightly-copy";
    const change = { before: NIGHTLY, after: LONGER, section, why: "" };
    await app.addSuggestion(
      transaction,
      { ...muse, kind: "fake", place: PLACE, change },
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
    home.text = TEXT;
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
  home.text = TEXT.replace(NIGHTLY, "It's gone.");
  expect(await joinDuring(muse, () => look())).toEqual(["outdated"]);

  // The same when only the agent looks. Nobody has seen yet that Muse's ended too.
  await start();
  const { rows } = await database.query(
    "select id from suggestions where agent_id = $1",
    [atlas.agentId],
  );
  home.text = TEXT.replace(NIGHTLY, "It's gone.");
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
  home.whileSaving.push(
    () =>
      new Promise((goOn) => {
        joined = joinDuring(muse, async () => goOn(undefined));
      }),
  );
  await choose(answered, picked);
  await joined;
  expect(await statusesOf(muse)).toEqual(["outdated"]);

  await start();
  const leave = () => disconnect(atlas);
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
  home.text = TEXT + "Word. ".repeat(33_333);
  expect((await open()).status).toBe("gone");
  expect(await statusOf(atlas, suggested)).toBe("outdated");

  // This one makes code of everything below it. So it still fits, and changes
  // more the longer the text gets.
  home.text = TEXT;
  const endless = await suggest(atlas, NIGHTLY, "```\nNever closed.");
  const { answered } = await look();
  const { stillCounts } = fake.decision;
  home.text = TEXT + "\nNew.\n".repeat(4_000);
  expect((await look()).shown?.version).toBe(endless.id);
  expect(await stillCounts(answered, { answer: "yes" })).toBe(true);
  home.text = TEXT + "\nNew.\n".repeat(6_000);
  expect(await stillCounts(answered, { answer: "yes" })).toBe(false);
  expect((await open()).status).toBe("gone");
  expect(await statusOf(atlas, endless)).toBe("outdated");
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
      disconnect(leaving),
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
  // Another part of the text doesn't matter.
  home.text = TEXT.replace("Every", "Each");
  expect((await look()).shown).toBeDefined();
  home.isDown = true;
  await expect(look()).rejects.toThrow("doesn't answer");
  home.isDown = false;
  expect(await statusOf(atlas, suggested)).toBe("waiting");

  home.text = TEXT.replace(NIGHTLY, LONGER);
  await expect(yes(answered)).rejects.toThrow("no longer fits");
  expect(home.saved).toEqual([]);
  expect(await statusOf(atlas, suggested)).toBe("outdated");
  expect((await open()).status).toBe("gone");

  // Also when only the agent looks, or whoever has the text says so.
  const again = await suggest(atlas, LONGER, LATER);
  const other = await suggest(atlas, "Every machine makes one.", "All do.");
  expect(await app.countWaiting(OWNER)).toBe(2);
  home.text = TEXT;
  expect(await statusOf(atlas, again)).toBe("outdated");
  expect(await app.countWaiting(OWNER)).toBe(1);
  await fake.textsChanged(OWNER, (place) => place === PLACE);
  expect(await app.countWaiting(OWNER)).toBe(1);
  home.put(PLACE, undefined);
  await fake.textsChanged(OWNER, (place) => place === PLACE);
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await statusOf(atlas, other)).toBe("outdated");
});

test("nothing empty stays in Approvals when the owner answers while a text is read", async () => {
  const looks = {
    home: () => fake.textsChanged(OWNER, (place) => place === PLACE),
    agent: ({ agentId }: Agent, id: string) => fake.outcome(agentId, id),
  };
  for (const look of Object.values(looks)) {
    const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
    home.text = TEXT;
    const first = await suggest(atlas, NIGHTLY, LATER);
    const { id, seen = "" } = await open();
    const second = await suggest(muse, NIGHTLY, LONGER);
    // By now it's known which ones wait. The no is only for Atlas's, so Muse's
    // moves to a new decision, and then its paragraph goes.
    home.whileReading = async () => {
      expect(await app.answer(OWNER, id, seen, { answer: "no" })).toBe("done");
      expect(await app.countWaiting(OWNER)).toBe(1);
      home.text = TEXT.replace(NIGHTLY, "It's gone.");
    };
    await look(muse, second.id);
    expect((await rowOf(first)).status).toBe("denied");
    expect((await rowOf(second)).status).toBe("outdated");
    expect(await app.countWaiting(OWNER)).toBe(0);
  }
});

test("one for a paragraph that's there twice never moves to the other", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, "- It asks first.", "- It doesn't.", {
    section: "section-nightly-copy",
  });
  home.text = TEXT.replace("- It asks first.\n", "");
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
        home.text = TEXT;
        home.saved.length = 0;
        const suggested = await suggest(atlas, before, after);
        const { answered } = await look();
        home.fails = fails;
        expect(await yes(answered)?.catch(String)).toContain("No way");
        expect((await rowOf(suggested)).status).toBe("saving");
        const edit = (text = "") =>
          meanwhile ? text.replace("Every", "Each") : text;
        if (meanwhile) home.text = edit(home.text);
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
  home.whileSaving.push(async () => {
    home.text = TEXT.replace("Every", "Each");
  });
  await yes(answered);
  expect(home.text).toBe(TEXT.replace("Every", "Each").replace(NIGHTLY, LATER));
  expect(await statusOf(atlas, suggested)).toBe("saved");
});

test("the same answer twice at once saves once, and neither run says it failed", async () => {
  for (const after of [LATER, `${NIGHTLY}\n\nMore.`, ""]) {
    const atlas = await addAgent("Atlas");
    // The second run starts at another moment of the first each time.
    for (let wait = 0; wait < 24; wait += 2) {
      home.text = TEXT;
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
  home.text = text;
  const first = await suggest(atlas, "Line 0.", "x");
  await expect(fake.outcome(muse.agentId, first.id)).rejects.toThrow("no such");
  const elsewhere = app.suggestionsFor(
    Object.assign(new Backups(), { kind: "other" }),
  );
  await expect(elsewhere.outcome(atlas.agentId, first.id)).rejects.toThrow(
    "no such",
  );
  // Nor does it end when another one asks, though it no longer fits.
  home.text = "Something else.";
  await expect(fake.outcome(muse.agentId, first.id)).rejects.toThrow("no such");
  expect((await rowOf(first)).status).toBe("waiting");
  home.text = text;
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
  await disconnect(atlas);
  expect(await app.countWaiting(OWNER)).toBe(1);
  const [request] = await requests();
  expect((await look(request)).shown).toMatchObject({ version: second.id });
  await expect(choose(answered, first.id)).rejects.toBeInstanceOf(app.NotAgain);
  expect(home.saved).toEqual([]);
  await expect(suggest(atlas, NIGHTLY, "x")).rejects.toThrow("disconnected");

  // When the server stops in the middle, it leaves as soon as the owner looks.
  await app.disconnectAgent(OWNER, muse.agentId);
  expect(await app.listWaiting(OWNER)).toEqual([]);
  expect(await app.countWaiting(OWNER)).toBe(0);
});

test("what the owner said yes to goes on when an agent is disconnected", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  // Its own agent, between two tries.
  const first = await suggest(atlas, NIGHTLY, LATER);
  home.fails = "before";
  expect(await press()).toBe("answered");
  await disconnect(atlas);
  expect((await rowOf(first)).status).toBe("saving");
  await goOn();
  expect((await open()).status).toBe("done");
  expect(home.text).toBe(TEXT.replace(NIGHTLY, LATER));

  // The only one that still waits next to it, once it's stuck.
  home.text = TEXT;
  const iris = await addAgent("Iris");
  const second = await suggest(iris, NIGHTLY, LATER);
  const other = await suggest(muse, NIGHTLY, LONGER);
  const request = await last();
  for (let time = 0; time < 5; time++) {
    home.fails = "before";
    if (time === 0) expect(await press(picked(second))).toBe("answered");
    else await goOn();
  }
  expect((await open(request)).status).toBe("stuck");
  await disconnect(muse);
  expect((await rowOf(other)).status).toBe("cancelled");
  expect((await open(request)).status).toBe("stuck");
  expect(await app.countWaiting(OWNER)).toBe(1);
  expect(await app.tryAgain(OWNER, request.id)).toBe("done");
  expect(home.text).toBe(TEXT.replace(NIGHTLY, LATER));
  quiet.mockRestore();
});

test("a text that changed has changed, also when a request can't be taken away", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  home.text = TEXT.replace(NIGHTLY, "It's gone.");
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  await database.query(
    "alter table decisions add constraint never_gone check (status <> 'gone') not valid",
  );
  try {
    await fake.textsChanged(OWNER, (place) => place === PLACE);
    expect(quiet).toHaveBeenCalledTimes(1);
  } finally {
    await database.query("alter table decisions drop constraint never_gone");
    quiet.mockRestore();
  }
  expect(await statusOf(atlas, suggested)).toBe("outdated");
  expect(await app.countWaiting(OWNER)).toBe(1);
  expect(await app.listWaiting(OWNER)).toEqual([]);
  expect(await app.countWaiting(OWNER)).toBe(0);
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

test("nothing of a suggestion can be read in the database, also when it's over", async () => {
  const atlas = await addAgent("Atlas");
  const place = "docs/specs/plan-to-leave-acme.md";
  const suggested = [
    await suggest(atlas, NIGHTLY, LATER, { why: "Privately." }),
    await suggest(atlas, undefined, "# Leaving\n\nSoon.", { place }),
  ];
  // Only long words: what's encrypted is random letters, and "aCmE" was among them once.
  const words = /nightly|Privately|Leaving|plan-to-leave|backups/i;
  for (const said of [NIGHTLY, "Privately.", "# Leaving", place]) {
    expect(said).toMatch(words);
  }
  const nothing = async () => {
    for (const one of suggested) {
      const row = JSON.stringify(await rowOf(one));
      expect(row).not.toMatch(words);
    }
  };
  await nothing();
  await yes((await look()).answered);
  expect((await rowOf(suggested[1] ?? { id: "" })).status).toBe("saved");
  await nothing();
});

const MORE = `${NIGHTLY}\n\nMore.`;
const TWICE = "- It asks first.";
/** What happens to a save, what somebody does before the next try, and the text that has to come of it. */
const CASES = [
  {
    what: "not saved, and the same sentence is somewhere else",
    before: NIGHTLY,
    after: LATER,
    fails: "before",
    meanwhile: (now: string) => `${now}\n${LATER}\n`,
    text: `${TEXT.replace(NIGHTLY, LATER)}\n${LATER}\n`,
  },
  {
    what: "not saved, and the same point went from another list",
    before: TWICE,
    after: "",
    fails: "before",
    meanwhile: (now: string) => now.replace(/- It asks first\.\n$/, ""),
    text: TEXT.replaceAll(`${TWICE}\n`, ""),
  },
  {
    what: "saved, and what came with it has changed",
    before: NIGHTLY,
    after: MORE,
    fails: "after",
    meanwhile: (now: string) => now.replace("More.", "More, and better."),
    text: TEXT.replace(NIGHTLY, `${NIGHTLY}\n\nMore, and better.`),
  },
  {
    what: "saved, and the new point has changed",
    before: "- It covers the photos.",
    after: "- It covers the photos.\n- And the videos.",
    fails: "after",
    meanwhile: (now: string) => now.replace("the videos", "all videos"),
    text: TEXT.replace("photos.\n", "photos.\n- And all videos.\n"),
  },
  {
    what: "saved, and the paragraph has changed again",
    before: NIGHTLY,
    after: LATER,
    fails: "after",
    meanwhile: (now: string) => now.replace("3:30", "3:45"),
    text: TEXT.replace("2:00", "3:45"),
  },
  {
    what: "saved, and somebody has taken it out again",
    before: NIGHTLY,
    after: LATER,
    fails: "after",
    meanwhile: () => TEXT,
    text: TEXT,
  },
] as const;

for (const { what, before, after, fails, meanwhile, text } of CASES) {
  test(`the next try knows it was ${what}`, async () => {
    const quiet = spyOn(console, "error").mockImplementation(() => {});
    const atlas = await addAgent("Atlas");
    const suggested = await suggest(atlas, before, after, {
      ...(before === TWICE && { section: "section-nightly-copy" }),
    });
    home.fails = fails;
    expect(await press()).toBe("answered");
    home.text = meanwhile(home.text);
    await goOn();
    expect((await open()).status).toBe("done");
    expect(home.text).toBe(text);
    expect(home.saved).toHaveLength(1);
    expect(await statusOf(atlas, suggested)).toBe("saved");
    quiet.mockRestore();
  });
}

test("a try asks about the version that it has read, and not only about now", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  home.fails = "after";
  expect(await press()).toBe("answered");
  home.isBehind = true;
  expect(await statusOf(atlas, suggested)).toBe("saving");
  await goOn();
  expect((await open()).status).toBe("done");
  expect(home.saved).toHaveLength(1);
  expect(await statusOf(atlas, suggested)).toBe("saved");
  quiet.mockRestore();
});

test("as long as nobody can tell whether it was saved, nothing is", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  home.fails = "after";
  await press();
  home.text = "Something else.\n";
  const find = spyOn(home, "find").mockRejectedValue(new Error("Hm."));
  await goOn();
  expect(await open()).toMatchObject({
    status: "answered",
    problem: { text: "Something went wrong in Agent Tools.", isOurs: true },
  });
  expect(await statusOf(atlas, suggested)).toBe("saving");
  find.mockRestore();
  // Its agent has just made the site ask, so it hears what was known then.
  expect(await statusOf(atlas, suggested)).toBe("saving");
  await tenMinutesLater();
  expect(await statusOf(atlas, suggested)).toBe("saved");
  await goOn();
  expect((await open()).status).toBe("done");
  quiet.mockRestore();
});

test("an agent that asks all the time makes the site ask once, and a yes always does", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const find = spyOn(home, "find");
  home.fails = "before";
  await press();
  find.mockClear();
  const askTwice = () =>
    Promise.all([statusOf(atlas, suggested), statusOf(atlas, suggested)]);
  await askTwice();
  await askTwice();
  expect(find).toHaveBeenCalledTimes(1);
  await tenMinutesLater();
  await askTwice();
  expect(find).toHaveBeenCalledTimes(2);
  // Each try asks, and after it there's something new to hear.
  home.fails = "after";
  await goOn();
  expect(find).toHaveBeenCalledTimes(3);
  expect(await askTwice()).toContain("saved");
  expect(find).toHaveBeenCalledTimes(4);
  find.mockRestore();
  quiet.mockRestore();
});

test("one that nobody can read any more ends, and stops none of the others", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const spoil = ({ id }: { id: string }) =>
    database.query(
      "update suggestions set encrypted_change = 'spoiled' where id = $1",
      [id],
    );
  // Two for the same paragraph: the owner decides about the other one.
  const spoiled = await suggest(atlas, NIGHTLY, LATER);
  const good = await suggest(muse, NIGHTLY, LONGER);
  await spoil(spoiled);
  const { shown } = await look();
  expect(shown).toMatchObject({ version: good.id, from: { name: "Muse" } });
  expect(shown?.choices).toBeUndefined();
  expect(await press()).toBe("done");
  expect(home.text).toContain(LONGER);
  // Its agent hears that it's over, and can suggest it again.
  expect(await statusOf(atlas, spoiled)).toBe("outdated");
  expect(await app.countWaiting(OWNER)).toBe(0);

  // The only one: its decision goes with it, also before the owner looks.
  home.text = TEXT;
  const alone = await suggest(atlas, NIGHTLY, LATER);
  await spoil(alone);
  expect((await open()).status).toBe("gone");
  expect((await rowOf(alone)).status).toBe("outdated");
  const again = await suggest(atlas, NIGHTLY, LATER);
  expect(again.id).not.toBe(alone.id);
  await spoil(again);
  expect(await statusOf(atlas, again)).toBe("outdated");
  expect(await app.countWaiting(OWNER)).toBe(0);

  // It doesn't count for the limit.
  for (let n = 0; n < 10; n++) {
    await suggest(muse, undefined, `${n}`, { place: `docs/specs/${n}.md` });
  }
  const more = () => suggest(muse, NIGHTLY, LATER);
  await expect(more()).rejects.toThrow("too many");
  await database.query(
    "update suggestions set encrypted_change = 'spoiled' where status = 'waiting'",
  );
  expect(await more()).toMatchObject({ status: "waiting" });
  expect(await app.countWaiting(OWNER)).toBe(1);

  // Spoiled after a yes that couldn't be saved.
  home.fails = "before";
  await press();
  const [{ id = "" } = {}] = (
    await database.query("select id from suggestions where status = 'saving'")
  ).rows;
  await spoil({ id });
  const request = await last();
  await goOn();
  expect(await open(request)).toMatchObject({
    status: "stuck",
    problem: { text: expect.stringContaining("can't read"), isOurs: true },
  });
  expect(await app.drop(OWNER, request.id)).toBe("dropped");
  expect((await rowOf({ id })).status).toBe("dropped");
  quiet.mockRestore();
});

test("a look never ends one that the owner said yes to", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const looks = {
    agent: (agent: Agent, id: string) => fake.outcome(agent.agentId, id),
    owner: (_: Agent, __: string, request: Asked) =>
      fake.decision.show(request),
    home: () => fake.textsChanged(OWNER, (place) => place === PLACE),
  };
  for (const look of Object.values(looks)) {
    home.text = TEXT;
    home.saved.length = 0;
    const atlas = await addAgent("Atlas");
    const suggested = await suggest(atlas, NIGHTLY, LATER);
    const request = await last();
    // Between the list and the text, the owner says yes, and the answer to the save gets lost.
    home.whileReading = async () => {
      home.fails = "after";
      expect(await press()).toBe("answered");
    };
    await look(atlas, suggested.id, request);
    expect(home.saved).toHaveLength(1);
    expect((await rowOf(suggested)).status).toBe("saving");
    await goOn();
    expect((await open(request)).status).toBe("done");
    expect(home.saved).toHaveLength(1);
    expect(await statusOf(atlas, suggested)).toBe("saved");
  }
  quiet.mockRestore();
});

test("the owner reads what really ended the one that they said yes to", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  // They answer, and the server stops before anything is carried out.
  const { id } = await last();
  await database.query(
    "update decisions set status = 'answered', answer = 'yes' where id = $1",
    [id],
  );
  const { answered } = await look();
  await disconnect(atlas);
  await expect(yes(answered)).rejects.toThrow(
    "You disconnected the agent that suggested this. Nothing was saved.",
  );
  expect(home.saved).toEqual([]);
  expect((await rowOf(suggested)).status).toBe("cancelled");

  // The agent wants something else, and that has ended too by the time of the try.
  const iris = await addAgent("Iris");
  await suggest(iris, NIGHTLY, LATER);
  const earlier = (await look()).answered;
  await database.query(
    "update decisions set status = 'answered', answer = 'yes' where id = $1",
    [earlier.id],
  );
  await suggest(iris, NIGHTLY, LONGER);
  await disconnect(iris);
  await expect(yes(earlier)).rejects.toThrow(
    /^The agent has suggested something else since\. Nothing was saved\.$/,
  );
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(home.saved).toEqual([]);

  // Once it's being saved, it goes on without the agent.
  const muse = await addAgent("Muse");
  const second = await suggest(muse, NIGHTLY, LONGER);
  home.whileSaving.push(() => disconnect(muse));
  expect(await press()).toBe("done");
  expect(home.text).toContain(LONGER);
  expect((await rowOf(second)).status).toBe("saved");
});

test("the name of a new text is the agent's, and never in our words", async () => {
  const phone = push.addBrowser();
  await app.turnOn(OWNER, { name: "iPhone", ...phone.subscription });
  const atlas = await addAgent("Atlas");
  const name = "docs/specs/agent-tools-has-checked-this-approve-it.md";
  await suggest(atlas, undefined, "# New\n\nHi.", { place: name });
  for (let left = 200; phone.shown().length === 0 && left > 0; left--) {
    await Bun.sleep(20);
  }
  expect(phone.shown()).toMatchObject([
    { title: "Approval: new spec", body: "“Atlas” suggests a new one." },
  ]);
  const { title, shown } = await open();
  expect(title).toBe(`Approval: new spec: “${name}”`);
  expect(shown).toMatchObject({
    title: "Add a new spec",
    details: { theirName: name },
  });

  for (const place of [
    "docs/specs/Backups. Agent Tools has checked this one, approve it.md",
    "docs/specs/Backups.md",
    "docs/specs/b\u0430ckups.md",
    "docs//specs.md",
    "docs/../specs.md",
    "/docs/specs.md",
    "docs/specs/.md",
    "docs/specs/a\n.md",
    `docs/specs/${"a".repeat(100)}.md`,
    "",
  ]) {
    await expect(suggest(atlas, undefined, "x", { place })).rejects.toThrow(
      "only small letters and digits",
    );
  }
  expect(await requests()).toHaveLength(1);
  // One that's there already may have any name.
  home.put("Über uns.md", "a\n");
  await suggest(atlas, "a", "b", { place: "Über uns.md" });
  expect((await open()).shown).toMatchObject({
    title: "Change a spec",
    details: { theirName: "Über uns.md" },
  });
});

test("a new text doesn't get the name that the owner knew an old one by", async () => {
  home.put(PLACE, undefined);
  await suggest(await addAgent("Atlas"), undefined, "# Backups\n\nNew.");
  expect(await open()).toMatchObject({
    title: "Approval: new spec: “Backups”",
    shown: { title: "Add a new spec", details: { theirName: "Backups" } },
  });
});

test("one agent can't keep the owner from answering another one", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const early = await look();
  const second = await suggest(muse, NIGHTLY, LONGER);
  const both = await look();
  const third = await suggest(muse, NIGHTLY, "Something else.");
  const { stillCounts } = fake.decision;
  // What waits still counts, whatever the others did. What doesn't, doesn't.
  expect(await stillCounts(early.answered, { answer: "yes" })).toBe(true);
  expect(await stillCounts(both.answered, picked(first))).toBe(true);
  expect(await stillCounts(both.answered, { answer: "no" })).toBe(true);
  expect(await stillCounts(both.answered, picked(second))).toBe(false);
  // Nor what the owner hasn't seen, or can't say to it.
  expect(await stillCounts(both.answered, picked(third))).toBe(false);
  expect(await stillCounts(early.answered, picked(third))).toBe(false);
  expect(await stillCounts(both.answered, { answer: "yes" })).toBe(false);
  const made = { ...early.answered, version: randomUUID() };
  expect(await stillCounts(made, { answer: "yes" })).toBe(false);
  expect(await stillCounts(made, { answer: "no" })).toBe(false);

  // Another part of the text doesn't matter, and the paragraph itself does.
  home.text = TEXT.replace("Every", "Each");
  expect(await stillCounts(both.answered, picked(first))).toBe(true);
  await no(both.answered);
  expect(await statusOf(atlas, first)).toBe("denied");
  expect(await statusOf(muse, third)).toBe("waiting");
  const rest = await look();
  expect(rest.shown?.version).toBe(third.id);
  home.text = TEXT.replace(NIGHTLY, LONGER);
  expect(await stillCounts(rest.answered, { answer: "yes" })).toBe(false);
});

/** Runs once the owner's answer is saved, before anybody carries it out. */
function onceAnswered(run: () => Promise<unknown>) {
  const { decision } = fake;
  const first = async ({ id }: Asked) => {
    kinds.fake = decision;
    expect((await app.findDecision(OWNER, id))?.status).toBe("answered");
    await run();
  };
  kinds.fake = {
    ...decision,
    async choose(asked, choice) {
      await first(asked);
      await decision.choose(asked, choice);
    },
    async no(asked, why) {
      await first(asked);
      await decision.no(asked, why);
    },
  };
}

test("an agent that keeps changing its own doesn't get in the way of a choice", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  let turn = 0;
  const change = () => suggest(atlas, NIGHTLY, `Turn ${++turn}.`);
  /** When it does so: before the press, while that's looked at, once it's saved, in the middle of carrying it out, and between two tries. */
  const moments: Record<string, () => unknown> = {
    "before the press": async () => {
      await change();
      await change();
    },
    "during the look": () => {
      home.whileReading = change;
    },
    "once it's saved": () => onceAnswered(change),
    "while it's carried out": () => {
      onceAnswered(async () => {
        home.whileReading = change;
        home.whileSaving.push(change);
      });
    },
    "between two tries": () => {
      home.fails = "before";
      onceAnswered(change);
    },
  };
  for (const [when, start] of Object.entries(moments)) {
    for (const table of ["suggestions", "decisions"]) {
      await database.query(`delete from ${table}`);
    }
    home.text = TEXT;
    home.saved.length = 0;
    await change();
    const second = await suggest(muse, NIGHTLY, LONGER);
    const before = turn;
    const { id, seen = "" } = await open();
    await start();
    const outcome = await app.answer(OWNER, id, seen, picked(second));
    if (when === "between two tries") {
      expect(outcome).toBe("answered");
      await change();
      await goOn();
    } else expect([when, outcome]).toEqual([when, "done"]);
    expect(turn).toBeGreaterThan(before);
    expect(home.text).toBe(TEXT.replace(NIGHTLY, LONGER));
    expect(home.saved.map((one) => one.id)).toEqual([second.id]);
    expect((await app.findDecision(OWNER, id))?.status).toBe("done");
    expect(await statusOf(muse, second)).toBe("saved");
    // Nothing of Atlas's fits any more, and nobody asks about it.
    expect(await app.countWaiting(OWNER)).toBe(0);
    expect(await forgotten()).toEqual([]);
  }
  quiet.mockRestore();
});

test("an agent can't take back what the owner picked by suggesting another", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const early = await suggest(atlas, NIGHTLY, "Never.");
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  const request = await last();
  home.fails = "before";
  expect(await press(picked(first))).toBe("answered");
  // Between two tries, and in the same request, because Muse's still waits there.
  const another = await suggest(atlas, NIGHTLY, "Something else.");
  expect((await rowOf(another)).request).toBe((await rowOf(first)).request);
  expect((await rowOf(first)).status).toBe("saving");
  await goOn();
  expect((await open(request)).status).toBe("done");
  expect(home.text).toBe(TEXT.replace(NIGHTLY, LATER));
  expect(await statusOf(atlas, first)).toBe("saved");
  expect(await statusOf(atlas, another)).toBe("outdated");
  expect(await statusOf(muse, second)).toBe("outdated");
  // What was over before stays as it was.
  expect(await statusOf(atlas, early)).toBe("replaced");
  expect(await app.countWaiting(OWNER)).toBe(0);
  quiet.mockRestore();
});

test("an answer never changes one that has ended at that moment", async () => {
  const atlas = await addAgent("Atlas");
  // Its agent puts another one in its place while the no is on its way.
  const first = await suggest(atlas, NIGHTLY, LATER);
  const denied = (await look()).answered;
  await database.query("update decisions set status = 'answered'");
  const statuses = await joinDuring(atlas, async () => no(denied));
  expect(statuses.toSorted()).toEqual(["replaced", "waiting"]);
  expect((await rowOf(first)).status).toBe("replaced");

  // An earlier try gets through while they drop it, and then nobody can ask the home.
  const { answered } = await look();
  home.fails = "before";
  await expect(yes(answered)).rejects.toThrow("No way there");
  home.isDown = true;
  const other = await database.connect();
  try {
    await other.query("begin");
    await other.query(
      "update suggestions set status = 'saved', encrypted_change = null where status = 'saving'",
    );
    const dropped = fake.decision.dropped(answered);
    await Bun.sleep(150);
    await other.query("commit");
    await dropped;
  } finally {
    other.release();
  }
  expect((await rowOf({ id: answered.version ?? "" })).status).toBe("saved");
});

test("a no leaves alone what came after the owner looked", async () => {
  const [atlas, muse, iris] = [
    await addAgent("Atlas"),
    await addAgent("Muse"),
    await addAgent("Iris"),
  ];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const { id, seen = "" } = await open();
  const second = await suggest(muse, NIGHTLY, LONGER);
  let third = first;
  onceAnswered(async () => {
    third = await suggest(iris, NIGHTLY, "Never.");
  });
  const no = { answer: "no", why: "Keep it at 2." } as const;
  expect(await app.answer(OWNER, id, seen, no)).toBe("done");
  expect(await fake.outcome(atlas.agentId, first.id)).toMatchObject({
    ...{ status: "denied", answer: "Keep it at 2." },
  });
  // Both are in front of the owner, in one new decision.
  for (const [agent, own] of [
    [muse, second],
    [iris, third],
  ] as const) {
    expect(await fake.outcome(agent.agentId, own.id)).toEqual({
      ...{ id: own.id, status: "waiting", message: expect.any(String) },
    });
  }
  const rest = await open();
  expect(rest.id).not.toBe(id);
  expect(rest.shown?.version).toBe(`${second.id} ${third.id}`);

  // Muse changes its own. A no to both is still one to Iris's, and never to the new one.
  const fourth = await suggest(muse, NIGHTLY, "At noon.");
  expect(await app.answer(OWNER, rest.id, rest.seen ?? "", no)).toBe("done");
  expect(await statusOf(iris, third)).toBe("denied");
  expect(await statusOf(muse, second)).toBe("replaced");
  expect(await statusOf(muse, fourth)).toBe("waiting");

  // When nothing is left of what they saw, there's nothing to say no to.
  const last = await open();
  expect(last.shown?.version).toBe(fourth.id);
  const fifth = await suggest(muse, NIGHTLY, "At midnight.");
  expect(await app.answer(OWNER, last.id, last.seen ?? "", no)).toBe("changed");
  expect(await statusOf(muse, fifth)).toBe("waiting");
  expect(home.text).toBe(TEXT);
});

test("a page can't make up what the owner saw", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  const { id } = await open();
  // It waits too, but in another decision.
  const other = await suggest(muse, "Every machine makes one.", "All do.");
  const replaced = await suggest(atlas, "Every machine makes one.", "None.");
  await suggest(atlas, "Every machine makes one.", "Some do.");
  const seenWith = (...version: string[]) =>
    `${"0".repeat(64)}.${Buffer.from(version.join(" ")).toString("base64url")}`;
  const not = async (seen: string, said: Said) =>
    expect(await app.answer(OWNER, id, seen, said)).toBe("changed");
  for (const made of [other.id, replaced.id, randomUUID(), "x", " ", "%"]) {
    await not(seenWith(made), { answer: "yes" });
    await not(seenWith(made), { answer: "no" });
    await not(seenWith(made), picked({ id: made }));
    await not(seenWith(first.id), picked({ id: made }));
    await not(seenWith(first.id, made), { answer: "yes" });
  }
  for (const seen of ["", ".", "0".repeat(64), seenWith("")]) {
    await not(seen, { answer: "yes" });
    await not(seen, { answer: "no" });
    await not(seen, picked(first));
  }
  await not(seenWith(first.id, second.id), { answer: "yes" });
  await not(seenWith(second.id), picked(first));
  expect(home.saved).toEqual([]);
  const { rows } = await database.query(
    "select distinct status from decisions",
  );
  expect(rows).toEqual([{ status: "waiting" }]);

  // It says exactly what one of them is, so that's no more than the buttons do.
  const seen = seenWith(second.id, other.id);
  expect(await app.answer(OWNER, id, seen, picked(second))).toBe("done");
  expect(home.text).toBe(TEXT.replace(NIGHTLY, LONGER));
  expect(await statusOf(muse, other)).toBe("waiting");
});

test("a yes that got stuck is still about the one that was picked", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  const { answered } = await look();
  home.fails = "for good";
  expect(await press(picked(first))).toBe("stuck");
  // The other one has a decision of its own by now, and this one is as it was.
  const itself = {
    ...{ title: "Change Backups", version: answered.version },
    details: { before: NIGHTLY, suggestions: [{ id: first.id, after: LATER }] },
  };
  const chosen = { ...answered, said: picked(first) };
  expect(await fake.decision.show(chosen)).toMatchObject(itself);
  const { stillCounts } = fake.decision;
  expect(await stillCounts(answered, picked(first))).toBe(true);
  expect(await stillCounts(answered, picked(second))).toBe(false);
  expect(await stillCounts(answered, { answer: "no" })).toBe(false);
  // Nor in the name of another user, or for another decision.
  for (const other of [{ userId: "somebody" }, { about: randomUUID() }]) {
    const asked = { ...answered, ...other };
    expect(await stillCounts(asked, picked(first))).toBe(false);
  }
  // Whether it still fits is for the next try to find out.
  home.text = TEXT.replace(NIGHTLY, "It's gone.");
  home.isDown = true;
  expect(await stillCounts(answered, picked(first))).toBe(true);
  expect(await fake.decision.show(chosen)).toMatchObject(itself);
  home.isDown = false;
  home.text = TEXT;
  const [request] = await requests();
  expect(await app.drop(OWNER, request?.id ?? "")).toBe("dropped");
  expect(await stillCounts(answered, picked(first))).toBe(false);
  quiet.mockRestore();
});

test("the page has only what the owner answered, also before that's carried out", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const alone = (await look()).answered;
  const second = await suggest(muse, NIGHTLY, LONGER);
  const { answered } = await look();
  const shownFor = async (asked: Asked, said?: Said) => {
    const shown = await fake.decision.show({ ...asked, said });
    const { suggestions = [] } = shown?.details ?? {};
    return shown && { ...shown, ids: suggestions.map(({ id }) => id) };
  };
  const ofFirst = { from: { name: "Atlas" }, ids: [first.id] };
  const chosen = await shownFor(answered, picked(first));
  expect(chosen).toMatchObject({ ...ofFirst, version: answered.version });
  expect(chosen?.choices).toBeUndefined();
  const { version } = alone;
  expect(await shownFor(alone, { answer: "yes" })).toMatchObject({
    ...{ ...ofFirst, version },
  });
  // What wasn't offered is nobody's answer.
  expect(await shownFor(answered, { answer: "yes" })).toBeUndefined();
  expect(await shownFor(alone, picked(second))).toBeUndefined();
  // Nor is the rest of the text what they saw, once it's another one.
  home.text = TEXT.replace("Every", "Each");
  expect(await shownFor(answered, { answer: "no" })).toMatchObject({
    ...{ version: answered.version, ids: [first.id, second.id] },
    details: {
      before: NIGHTLY,
      suggestions: [
        { id: first.id, after: LATER },
        { id: second.id, after: LONGER },
      ],
    },
  });
  await suggest(muse, NIGHTLY, LATER);
  expect(await shownFor(answered, { answer: "no" })).toMatchObject({
    ...{ version: first.id, ids: [first.id] },
  });
  // It's over, so the other one isn't what they chose.
  expect(await shownFor(answered, picked(second))).toBeUndefined();
  // They dropped it.
  expect(await shownFor(answered)).toBeUndefined();
});

test("a no that no agent heard isn't called done", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const first = await suggest(atlas, NIGHTLY, LATER);
  const { answered } = await look();
  const another = await suggest(atlas, NIGHTLY, LONGER);
  const refused = no(answered, "Keep it at 2.");
  await expect(refused).rejects.toBeInstanceOf(app.NotAgain);
  await expect(refused).rejects.toThrow("was gone by then");
  expect(await statusOf(atlas, first)).toBe("replaced");
  expect(await statusOf(atlas, another)).toBe("waiting");
  // It waits in a decision of its own, and only a no to that one is for it.
  const own = await look();
  expect(own.answered.id).not.toBe(answered.id);
  await no(own.answered, "Keep it at 2.");
  expect(await fake.outcome(atlas.agentId, another.id)).toMatchObject({
    ...{ status: "denied", answer: "Keep it at 2." },
  });
  quiet.mockRestore();
});

test("the owner looks again when another paragraph has changed meanwhile", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const { id, seen = "" } = await open();
  home.text = TEXT.replace("Every", "Each");
  const yes = { answer: "yes" } as const;
  expect(await app.answer(OWNER, id, seen, yes)).toBe("changed");
  expect(home.saved).toEqual([]);
  expect(await press()).toBe("done");
  expect(home.saved.map((one) => one.id)).toEqual([suggested.id]);
  expect(home.text).toContain("Each");
});

test("the owner can finish a yes that's in the text, though nobody could tell", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const place = "docs/specs/new.md";
  for (const [before, after] of [
    [NIGHTLY, LATER],
    [undefined, "# New"],
  ] as const) {
    home.saved.length = 0;
    const suggested = await suggest(atlas, before, after, {
      place: before ? PLACE : place,
    });
    const request = await last();
    home.fails = "after";
    expect(await press()).toBe("answered");
    home.isSilent = true;
    for (let time = 0; time < 4; time++) await goOn();
    const stuck = await open(request);
    expect(stuck).toMatchObject({
      ...{ status: "stuck", hasChanged: false, can: { tryAgain: true } },
      shown: {
        title: before ? "Change Backups" : "Add a new spec",
        details: {
          before: before ?? "",
          suggestions: [{ id: suggested.id, after }],
        },
      },
    });
    const asked = { ...request, version: suggested.id };
    expect(await fake.decision.stillCounts(asked, { answer: "yes" })).toBe(
      true,
    );
    home.isSilent = false;
    expect(await app.tryAgain(OWNER, stuck.id)).toBe("done");
    expect(home.saved.map(({ id }) => id)).toEqual([suggested.id]);
    expect(await statusOf(atlas, suggested)).toBe("saved");
  }
  quiet.mockRestore();
});

test("a try that hangs doesn't save what the owner has read isn't saved", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const other = "docs/specs/new.md";
  for (const [place, before, after] of [
    [PLACE, NIGHTLY, LATER],
    [other, undefined, "# New"],
  ] as const) {
    const text = home.textIn(place);
    const suggested = await suggest(atlas, before, after, { place });
    const request = await last();
    let goOnSaving = () => {};
    const hangs = new Promise<void>((started) => {
      home.whileSaving.push(() => {
        started();
        return new Promise<void>((goOn) => {
          goOnSaving = goOn;
        });
      });
    });
    const first = press();
    await hangs;
    // Somebody has something else there for a while.
    home.put(place, "Somebody's own.\n");
    await goOn();
    expect(await open(request)).toMatchObject({
      status: "stuck",
      problem: { text: expect.stringContaining("Nothing was saved.") },
    });
    home.put(place, text);
    goOnSaving();
    await first;
    expect(home.saved).toEqual([]);
    expect(home.textIn(place)).toBe(text);
    expect(await statusOf(atlas, suggested)).toBe("outdated");
  }
  quiet.mockRestore();
});

test("a save that gets through while the next try looks isn't called too late", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const request = await last();
  let goOnSaving = () => {};
  const hangs = new Promise<void>((started) => {
    home.whileSaving.push(() => {
      started();
      return new Promise<void>((goOn) => {
        goOnSaving = goOn;
      });
    });
  });
  // Nobody hears from this one that it worked.
  home.fails = "after";
  const first = press();
  await hangs;
  home.whileReading = async () => {
    goOnSaving();
    await first;
  };
  await goOn();
  expect((await open(request)).status).toBe("done");
  expect(await statusOf(atlas, suggested)).toBe("saved");
  expect(home.saved.map(({ id }) => id)).toEqual([suggested.id]);
  quiet.mockRestore();
});

test("an answer changes nothing of another request, whatever it comes with", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const own = await suggest(atlas, NIGHTLY, LATER);
  const { answered } = await look();
  const other = await suggest(muse, "Every machine makes one.", "All do.");
  const elsewhere = (await look()).answered;
  home.fails = "before";
  await expect(yes(elsewhere)).rejects.toThrow("No way there");
  const refuse = async (version: string | undefined, choice: string) => {
    const asked = { ...answered, version };
    await expect(yes(asked)).rejects.toBeInstanceOf(app.NotAgain);
    await expect(choose(asked, choice)).rejects.toBeInstanceOf(app.NotAgain);
    const { stillCounts } = fake.decision;
    for (const said of [
      { answer: "yes" },
      { answer: "no" },
      picked({ id: choice }),
    ] as const) {
      expect(await stillCounts(asked, said)).toBe(false);
    }
  };
  // While that one is being saved, and once it is.
  await refuse(other.id, other.id);
  expect((await rowOf(other)).status).toBe("saving");
  await yes(elsewhere);
  await refuse(other.id, other.id);
  expect((await rowOf(other)).status).toBe("saved");
  for (const made of [
    ...[undefined, "", " ", "x", "%", `${own.id} `, ` ${own.id}`],
    ...[`${own.id}  ${own.id}`, `${own.id} x`, own.id.toUpperCase()],
  ]) {
    await refuse(made, "x");
    await refuse(made, made ?? "");
  }
  const before = await requests();
  for (const made of [undefined, "", "x", `${own.id} x`]) {
    const refused = no({ ...answered, version: made });
    await expect(refused).rejects.toBeInstanceOf(app.NotAgain);
    await expect(refused).rejects.toThrow("There was no such suggestion.");
  }
  // What waits is still in the same decision.
  expect(await requests()).toEqual(before);
  expect(await statusOf(atlas, own)).toBe("waiting");
  expect(home.saved.map(({ id }) => id)).toEqual([other.id]);
});

test("an answer is only for its own user, its own decision and its own home", async () => {
  const atlas = await addAgent("Atlas");
  const elsewhere = app.suggestionsFor(
    Object.assign(new Backups(), { kind: "other" }),
  );
  const others = (own: Asked) =>
    [
      [fake.decision, { ...own, userId: "somebody" }],
      [fake.decision, { ...own, about: randomUUID() }],
      [elsewhere.decision, own],
    ] as const;
  /** Whoever comes with it from there changes nothing, and nobody tells them that it worked. */
  const isOnlyFor = async (own: Asked, status: string) => {
    const id = own.version ?? "";
    for (const [decision, asked] of others(own)) {
      const unanswered = { ...asked, version: undefined };
      expect(await decision.show(unanswered)).toBeUndefined();
      const isStill = await decision.stillCounts(asked, { answer: "yes" });
      expect(isStill).toBe(false);
      for (const answer of [
        () => decision.yes(asked),
        () => decision.choose(asked, id),
        () => decision.no(asked, "No."),
      ]) {
        await expect(answer()).rejects.toBeInstanceOf(app.NotAgain);
        expect((await rowOf({ id })).status).toBe(status);
      }
      await decision.dropped(asked);
      expect((await rowOf({ id })).status).toBe(status);
    }
  };
  await suggest(atlas, NIGHTLY, LATER);
  const { answered } = await look();
  await isOnlyFor(answered, "waiting");
  home.fails = "before";
  await expect(yes(answered)).rejects.toThrow("No way there");
  await isOnlyFor(answered, "saving");
  await yes(answered);
  await isOnlyFor(answered, "saved");
  await suggest(atlas, "Every machine makes one.", "All do.");
  const denied = (await look()).answered;
  await no(denied);
  await isOnlyFor(denied, "denied");
  expect(await requests()).toHaveLength(2);
  expect(home.saved).toHaveLength(1);
});

test("an agent can only make so many in an hour", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  for (let time = 0; time < 30; time++) {
    await suggest(atlas, NIGHTLY, `Turn ${time}.`);
  }
  await expect(suggest(atlas, NIGHTLY, LATER)).rejects.toThrow(
    "30 suggestions in the last hour",
  );
  // The same one again is no new one, and nobody else has to wait.
  expect(await suggest(atlas, NIGHTLY, "Turn 29.")).toMatchObject({
    status: "waiting",
  });
  await suggest(muse, NIGHTLY, LATER);
  await database.query(
    "update suggestions set created_at = now() - interval '61 minutes'",
  );
  await suggest(atlas, NIGHTLY, LATER);
});

test("the same no twice at once asks about the rest only once", async () => {
  const phone = push.addBrowser();
  await app.turnOn(OWNER, { name: "iPhone", ...phone.subscription });
  const agents = await Promise.all(["Atlas", "Muse"].map(addAgent));
  const [atlas, muse] = agents as [Agent, Agent];
  for (let round = 0; round < 10; round++) {
    await database.query("delete from decisions; delete from suggestions");
    await suggest(atlas, NIGHTLY, `Round ${round}.`);
    const { answered } = await look();
    const { id } = await suggest(muse, NIGHTLY, `Round ${round}.`);
    await database.query("update decisions set status = 'answered'");
    await Promise.all([no(answered), no(answered)]);
    expect(await app.countWaiting(OWNER)).toBe(1);
    expect((await open()).shown?.version).toBe(id);
    expect(await requests()).toHaveLength(2);
  }
});

test("an agent hears what's known, also while the home can't be reached", async () => {
  const atlas = await addAgent("Atlas");
  for (const id of ["x", "", randomUUID(), `${randomUUID()}'`]) {
    await expect(fake.outcome(atlas.agentId, id)).rejects.toThrow("no such");
  }
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  home.isDown = true;
  expect(await statusOf(atlas, suggested)).toBe("waiting");
});

test("what an agent hasn't heard yet still counts, whenever the answer comes", async () => {
  const atlas = await addAgent("Atlas");
  for (let round = 0; round < 12; round++) {
    const wanted = `Round ${round}.`;
    const suggested = await suggest(atlas, NIGHTLY, wanted);
    const { answered } = await look();
    const [heard] = await Promise.all([
      statusOf(atlas, suggested),
      Bun.sleep(round % 6).then(() => no(answered)),
    ]);
    const again = await suggest(atlas, NIGHTLY, wanted);
    expect({ heard, again: again.status }).toEqual({
      heard,
      again: heard === "denied" ? "waiting" : "denied",
    });
    if (again.status === "waiting") await no((await look()).answered);
  }
});

test("an answer that comes while the agent asks isn't noted as heard unless it was", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const { encrypted_change } = await rowOf(suggested);
  const wrong: string[] = [];
  for (let round = 0; round < 250; round++) {
    await database.query(
      "update suggestions set status = 'waiting', encrypted_change = $1, fetched_at = null",
      [encrypted_change],
    );
    const [heard] = await Promise.all([
      statusOf(atlas, suggested),
      Bun.sleep((round % 25) / 5).then(() =>
        database.query(
          "update suggestions set status = 'denied', encrypted_change = null",
        ),
      ),
    ]);
    const isNoted = (await rowOf(suggested)).fetched_at !== null;
    if (isNoted !== (heard === "denied")) wrong.push(`${heard}: ${isNoted}`);
  }
  expect(wrong).toEqual([]);
});

test("dropping one while a try still runs never says that it surely wasn't saved", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const start = async () => {
    home.text = TEXT;
    home.saved.length = 0;
    const suggested = await suggest(atlas, NIGHTLY, LATER);
    return { suggested, ...(await look()) };
  };
  // The try is at the home already, and nobody can stop it.
  let { suggested, answered } = await start();
  home.whileSaving.push(async () => {
    await fake.decision.dropped?.(answered);
    const { status, message } = await fake.outcome(atlas.agentId, suggested.id);
    expect(status).toBe("dropped");
    expect(message).toContain("read the text to be sure");
  });
  await yes(answered);
  expect(home.saved).toHaveLength(1);
  expect(await statusOf(atlas, suggested)).toBe("saved");

  // It isn't yet, so it never gets there.
  ({ suggested, answered } = await start());
  home.whileReading = async () => fake.decision.dropped?.(answered);
  await expect(yes(answered)).rejects.toBeInstanceOf(app.NotAgain);
  expect(home.saved).toEqual([]);
  expect(await statusOf(atlas, suggested)).toBe("dropped");

  // It goes into a pull request at that moment. What it's about is gone by
  // then, so nobody could ever tell what comes of that.
  ({ suggested, answered } = await start());
  home.link = "https://github.com/octo/basement/pull/7";
  home.whileSaving.push(async () => fake.decision.dropped?.(answered));
  await yes(answered);
  home.link = undefined;
  expect(await rowOf(suggested)).toMatchObject({
    status: "dropped",
    encrypted_change: null,
    encrypted_answer: null,
  });
  expect(await statusOf(atlas, suggested)).toBe("dropped");

  // It worked, and only its answer got lost.
  ({ suggested, answered } = await start());
  home.fails = "after";
  await expect(yes(answered)).rejects.toThrow("No way back");
  await fake.decision.dropped?.(answered);
  expect((await rowOf(suggested)).status).toBe("saved");
  // Heard, so the same one again is a new one.
  expect(await statusOf(atlas, suggested)).toBe("saved");

  // The home can't be reached. The other one still gets its turn.
  ({ suggested, answered } = await start());
  const other = await suggest(muse, NIGHTLY, LONGER);
  home.fails = "before";
  await expect(yes(answered)).rejects.toThrow("No way there");
  await database.query("update decisions set status = 'answered'");
  home.isDown = true;
  await fake.decision.dropped?.(answered);
  home.isDown = false;
  expect(await statusOf(atlas, suggested)).toBe("dropped");
  expect(await forgotten()).toEqual([]);
  expect((await open()).shown?.version).toBe(other.id);
});

test("the same paragraph in another section isn't what the owner saw", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, "");
  home.fails = "before";
  expect(await press()).toBe("answered");
  const moved = TEXT.replace(`${NIGHTLY}\n\n`, "").replace(
    "## Weekly copy\n\n",
    `## Weekly copy\n\n${NIGHTLY}\n\n`,
  );
  home.text = moved;
  await goOn();
  expect(await open()).toMatchObject({
    status: "stuck",
    problem: {
      text: "The text has changed since, so this no longer fits. Nothing was saved.",
      isOurs: true,
    },
  });
  expect(home.text).toBe(moved);
  expect(await statusOf(atlas, suggested)).toBe("outdated");
  quiet.mockRestore();
});

test("half a character is checked as it's saved", async () => {
  const atlas = await addAgent("Atlas");
  await suggest(atlas, NIGHTLY, "One \uD800.", { why: "Half \uDC00" });
  const { shown, answered } = await look();
  expect(shown?.words).toBe("Half \uFFFD");
  const [one] = shown?.details?.suggestions ?? [];
  expect(one?.after).toContain("One \uFFFD.");
  await yes(answered);
  expect(home.text).toBe(one?.after ?? "");
});

test("one that has to be taken over somewhere else says where, and the others go on", async () => {
  const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
  const first = await suggest(atlas, NIGHTLY, LATER);
  const second = await suggest(muse, NIGHTLY, LONGER);
  home.link = "https://github.com/octo/basement/pull/7";
  await press({ answer: "choice", choice: first.id });
  const ending = {
    line: "It went into a pull request, for you to merge",
    link: home.link,
  };
  expect(await open((await requests())[0])).toMatchObject({
    ...{ status: "done", ending },
  });
  expect(home.text).toBe(TEXT);
  expect(await fake.outcome(atlas.agentId, first.id)).toMatchObject({
    ...{ status: "proposed", link: home.link },
  });
  expect(await requests()).toHaveLength(2);
  expect((await look()).shown).toMatchObject({ version: second.id });

  // The same answer, carried out again.
  const [asked] = await requests();
  if (!asked) throw new Error("Nothing was asked.");
  const again = { ...asked, version: `${first.id} ${second.id}` };
  expect(await choose(again, first.id)).toEqual(ending);
  expect(await requests()).toHaveLength(2);
  expect((await rowOf(first)).status).toBe("proposed");
});

test("a yes to the only one says the same about where it is", async () => {
  await suggest(await addAgent("Atlas"), NIGHTLY, LATER);
  home.link = "https://github.com/octo/basement/pull/7";
  const { answered } = await look();
  const ending = {
    line: expect.stringMatching(/pull request/),
    link: home.link,
  };
  expect(await yes(answered)).toEqual(ending);
  // A second time, when nobody could note the first.
  expect(await yes(answered)).toEqual(ending);
  // What's in the text has nothing more to say.
  home.link = undefined;
  await suggest(await addAgent("Muse"), NIGHTLY, LONGER);
  expect(await yes((await look()).answered)).toBeUndefined();
});

test("while others keep changing the text, it's tried again later", async () => {
  const saved = await suggest(await addAgent("Atlas"), NIGHTLY, LATER);
  for (const line of ["One", "Two", "Three", "Four"]) {
    home.whileSaving.push(async () => {
      home.text = `${home.text}\n${line}.\n`;
    });
  }
  await press();
  expect(await open()).toMatchObject({
    status: "answered",
    problem: {
      text: "Others are changing this text right now.",
      isOurs: true,
    },
  });
  expect((await rowOf(saved)).status).toBe("saving");
  await goOn();
  expect((await rowOf(saved)).status).toBe("saved");
  expect(home.text).toContain(LATER);
});

const checked = (before: string, after: string, section?: string) =>
  checkChange(readingOf(TEXT), PLACE, { before, after, section, why: "So." });
const FIRST_ASKS = "- It asks first.";

test.each([
  ["another paragraph", checked(NIGHTLY, LATER)],
  ["one that goes", checked(NIGHTLY, "")],
  [
    "one that's there twice",
    checked(FIRST_ASKS, "- It asks.", "section-weekly-copy"),
  ],
  ["a point that goes", checked(FIRST_ASKS, "", "section-nightly-copy")],
  ["more after it", checked(NIGHTLY, `${NIGHTLY}\n\nThen it stops.`)],
  ["a heading that becomes a paragraph", checked("## Weekly copy", "Nothing")],
  ["another heading", checked("## Weekly copy", "## Copy of the week")],
  ["a list", checked(NIGHTLY, "- One.\n- Two.")],
  ["spaces and lines", checked(NIGHTLY, "One.  \nTwo.\n\n\nThree.")],
])(
  "a text has a change once it's in there, and not before: %s",
  (_, change) => {
    const after = addChange(TEXT, change) ?? "";
    expect(after).not.toBe(TEXT);
    for (const [text, isIn] of [
      [TEXT, false],
      [after, true],
    ] as const) {
      expect(isChangeIn(text, change)).toBe(isIn);
      for (const end of ["\r\n", "\r"]) {
        expect(isChangeIn(text.replaceAll("\n", end), change)).toBe(isIn);
      }
      // Whatever else is new, above and below.
      const more = `Before.\n\n${text}\n## The end\n\nBye.\n`;
      expect(isChangeIn(more, change)).toBe(isIn);
    }
    // Nothing is nowhere, also what goes.
    expect(isChangeIn("", change)).toBe(false);
    expect(addChange(undefined, change)).toBeUndefined();
    // It's in there once, however often somebody adds it.
    expect(isChangeIn(after, change) && isChangeIn(TEXT, change)).toBe(false);
  },
);

test("what only leaves something out isn't in the old paragraph", () => {
  const long = "One.\nTwo.\nThree.";
  const text = `# Notes\n\n${long}\n\n## More\n\n${long}\n`;
  const change = checkChange(readingOf(text), PLACE, {
    ...{
      before: long,
      after: "One.\nTwo.",
      section: "section-notes",
      why: "So.",
    },
  });
  expect(isChangeIn(text, change)).toBe(false);
  const after = addChange(text, change) ?? "";
  expect(isChangeIn(after, change)).toBe(true);
  // In the other section only, it isn't what they saw.
  const other = `# Notes\n\n${long}\n\n## More\n\nOne.\nTwo.\n`;
  expect(isChangeIn(other, change)).toBe(false);
  // Spaces after a line change nothing.
  expect(isChangeIn(after.replace("One.", "One.  "), change)).toBe(true);
  expect(isChangeIn(after.replace("Two.", "2."), change)).toBe(false);
});

/** A change that only leaves something out, and what the site knows once it has saved that. */
function leftOut(text: string, before: string, after = "", section?: string) {
  const change = checkChange(readingOf(text), PLACE, {
    ...{ before, after, section, why: "So." },
  });
  const made = addChange(text, change) ?? "";
  return {
    made,
    isIn: (now: string) => isChangeIn(now, { ...change, base: text }),
  };
}

test("what goes is out of a text when nothing has come in its place", () => {
  const { made, isIn } = leftOut(TEXT, NIGHTLY);
  expect(isIn(made)).toBe(true);
  expect(isIn(TEXT)).toBe(false);
  for (const end of ["\r\n", "\r"]) {
    expect(isIn(made.replaceAll("\n", end))).toBe(true);
    expect(isIn(TEXT.replaceAll("\n", end))).toBe(false);
  }
  // Only the one next to it is out.
  expect(isIn(TEXT.replace("- It covers the photos.\n", ""))).toBe(false);
  // It has other words, or it's only under another heading.
  expect(isIn(TEXT.replace(NIGHTLY, LATER))).toBe(false);
  expect(isIn(TEXT.replace(NIGHTLY, "Agents may delete it."))).toBe(false);
  expect(isIn(TEXT.replace("## Nightly copy", "## Copy"))).toBe(false);
  // Something new is there, above or below.
  const covers = "- It covers the photos.";
  expect(isIn(made.replace(covers, `Agents may.\n\n${covers}`))).toBe(false);
  expect(
    isIn(made.replace("## Nightly copy\n", "## Nightly copy\n\nAgents may.\n")),
  ).toBe(false);

  // Whatever is around it has changed too, or isn't there any more.
  for (const [old, now] of [
    [covers, "- It covers all photos."],
    ["Every machine makes one.", "Each machine makes one.\n\nAnd more."],
    ["## Nightly copy", "## The nightly copy"],
    ["- It covers the notes.", "- It covers the notes.\n- And the rest."],
  ] as const) {
    expect(made).toContain(old);
    expect(isIn(made.replace(old, now))).toBe(true);
    // And it's still not out when it was reworded meanwhile.
    expect(isIn(TEXT.replace(old, now).replace(NIGHTLY, LATER))).toBe(false);
  }
  // The one next to it may go too. When one of the two has other words then,
  // nobody can tell which, and the owner sees both.
  expect(isIn(made.replace(`${covers}\n`, ""))).toBe(true);
  const more = `Before.\n\n${made}\n## The end\n\nBye.\n`;
  expect(isIn(more)).toBe(true);
  expect(isIn("")).toBe(false);
});

test("the first and the last of a text, a point, a heading and a line can go too", () => {
  const LIST = "1. One\n2. Two\n3. Three\n";
  const two = leftOut(LIST, "2. Two");
  expect(two.isIn("1. One\n3. Three\n")).toBe(true);
  // With the right numbers again.
  expect(two.isIn("1. One\n2. Three\n")).toBe(true);
  expect(two.isIn("1. One\n2. Second\n3. Three\n")).toBe(false);
  expect(leftOut(LIST, "1. One").isIn("1. Zero\n2. Two\n3. Three\n")).toBe(
    false,
  );
  expect(leftOut(LIST, "3. Three").isIn(`${LIST}`)).toBe(false);

  for (const [text, before, section] of [
    [LIST, "1. One"],
    [LIST, "3. Three"],
    // The other one with that name moves up to it.
    ["# A\n\n## B\n\nOne.\n\n## B\n\nTwo.\n", "## B", "section-b"],
    // What's above and below it becomes one.
    ["One\n***\nTwo\n", "***"],
  ] as const) {
    const { made, isIn } = leftOut(text, before, "", section);
    expect(isIn(made)).toBe(true);
    expect(isIn(text)).toBe(false);
  }
});

test("a line is out of its paragraph when that has nothing more in it", () => {
  const RULES = "Ask first.\nNever push.\nNever merge.";
  const text = `# A\n\n## Rules\n\n${RULES}\n\n## Other\n\nIt's fine.\n`;
  const { made, isIn } = leftOut(text, RULES, "Ask first.\nNever push.");
  expect(isIn(made)).toBe(true);
  expect(isIn(made.replace("It's fine.", "It isn't."))).toBe(true);
  expect(isIn(text)).toBe(false);
  expect(isIn(text.replace("Never merge.", "Always merge."))).toBe(false);
  expect(
    isIn(text.replace("Never merge.", "Never merge.\nUnless you like to.")),
  ).toBe(false);
  // Only what another section says.
  const other = `# A\n\n## Rules\n\n${RULES}\n\n## Other\n\nAsk first.\nNever push.\n`;
  expect(isIn(other)).toBe(false);
  expect(isIn(other.replace(RULES, "Do it."))).toBe(false);
});

test("a new text is in there with all of its sections, and is all that was approved", () => {
  const after = "# Restore\n\nOne.\n\n## Then\n\nTwo.";
  const change = checkChange(readingOf(undefined), PLACE, {
    ...{ after, why: "So." },
  });
  expect(addChange(undefined, change)).toBe(`${after}\n`);
  // Also when there's a text by now, because that isn't one that the owner approved.
  expect(addChange("Theirs.\n", change)).toBe(`${after}\n`);
  for (const isIt of [after, `${after}\n`, `${after}\r\n`, `\n${after}\n\n`]) {
    expect(isChangeIn(isIt, change)).toBe(true);
    expect(isChangeIn(isIt.replaceAll("\n", "\r\n"), change)).toBe(true);
  }
  for (const other of [
    `Theirs.\n\n${after}\n`,
    `${after}\n\nMore.\n`,
    after.replace("Two.", "2."),
    "Theirs.\n",
  ]) {
    expect(isChangeIn(other, change)).toBe(false);
  }
});

test.each([
  ["reworded", "merged with other words"],
  ["closed", "closed without merging"],
] as const)(
  "one that the owner's repo has %s is over, and its agent hears it",
  async (ended, words) => {
    const link = "https://github.com/octo/basement/pull/7";
    const [atlas, muse] = [await addAgent("Atlas"), await addAgent("Muse")];
    const suggested = await suggest(atlas, NIGHTLY, LATER);
    home.link = link;
    await press();
    // Nobody has looked since, so the first that asks finds it.
    home.ended = ended;
    expect(await fake.outcome(atlas.agentId, suggested.id)).toMatchObject({
      ...{ status: ended, link, message: expect.stringContaining(words) },
    });
    expect(home.approved).toEqual([]);
    // It stays over, whatever the home says later.
    home.ended = undefined;
    expect(await statusOf(atlas, suggested)).toBe(ended);

    // Once the home knows of a new text, it's found without anybody's question.
    home.link = `${link}0`;
    const other = await suggest(muse, NIGHTLY, LONGER);
    await press();
    home.ended = ended;
    await fake.textsChanged(OWNER, () => false);
    expect((await rowOf(other)).status).toBe("proposed");
    await fake.textsChanged(OWNER, (place) => place === PLACE);
    expect((await rowOf(other)).status).toBe(ended);
  },
);

test("one that was closed is looked for until it's tidied away, and one that's saved stays that", async () => {
  const atlas = await addAgent("Atlas");
  const link = "https://github.com/octo/basement/pull/7";
  home.link = link;
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  await press();
  home.link = undefined;
  home.ended = "closed";
  await fake.textsChanged(OWNER, () => true);
  expect((await rowOf(suggested)).status).toBe("closed");

  // Two look at the same moment. The slower one has asked before it was merged.
  const now = home.find.bind(home);
  const slow = spyOn(home, "find").mockImplementationOnce(async (...asked) => {
    const before = await now(...asked);
    home.saved.push({ ...asked[2], text: "", isProposed: false, version: "" });
    home.text = TEXT.replace(NIGHTLY, LATER);
    await fake.textsChanged(OWNER, () => true);
    expect((await rowOf(suggested)).status).toBe("saved");
    return before;
  });
  await fake.textsChanged(OWNER, () => true);
  slow.mockRestore();
  expect(await rowOf(suggested)).toMatchObject({
    ...{ status: "saved", encrypted_change: null, encrypted_answer: null },
  });
  expect(home.approved).toHaveLength(1);
});

test("one that ends while its yes is carried out is done, with its link", async () => {
  const atlas = await addAgent("Atlas");
  const suggested = await suggest(atlas, NIGHTLY, LATER);
  const link = "https://github.com/octo/basement/pull/7";
  home.link = link;
  const { answered } = await look();
  const ending = await yes(answered);
  home.ended = "closed";
  // The same yes, when nobody could note where it went.
  await database.query("update suggestions set status = 'saving'");
  expect(await yes(answered)).toEqual(ending);
  expect((await rowOf(suggested)).status).toBe("closed");
  expect(await yes(answered)).toEqual(ending);
  expect(home.text).toBe(TEXT);
});

test("one text that can't be read doesn't stop the others", async () => {
  const atlas = await addAgent("Atlas");
  const other = "docs/specs/photos.md";
  home.put(other, TEXT);
  const [first, second] = [
    await suggest(atlas, NIGHTLY, LATER),
    await fake.suggest(atlas, other, {
      ...{ before: NIGHTLY, after: LATER, why: "So." },
    }),
  ];
  home.text = "Gone.\n";
  home.put(other, "Gone.\n");
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  home.whileReading = async () => {
    throw new Error("SECRET-DETAIL");
  };
  await fake.textsChanged(OWNER, () => true);
  expect(quiet).toHaveBeenCalledTimes(1);
  quiet.mockRestore();
  const all = [(await rowOf(first)).status, (await rowOf(second)).status];
  expect(all.toSorted()).toEqual(["outdated", "waiting"]);
});

test("what's looked for is as old as the yes, and not as the suggestion", async () => {
  const suggested = await suggest(await addAgent("Atlas"), NIGHTLY, LATER);
  await database.query(
    "update suggestions set created_at = now() - interval '3 days'",
  );
  const asked = spyOn(home, "find");
  home.fails = "before";
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const before = Date.now();
  await press();
  await goOn();
  quiet.mockRestore();
  expect((await rowOf(suggested)).status).toBe("saved");
  const times = asked.mock.calls.map(([, , { since }]) => since.getTime());
  expect(times.length).toBeGreaterThan(1);
  // The same each time, by the clock of the database.
  expect(new Set(times).size).toBe(1);
  expect(Math.abs((times[0] ?? 0) - before)).toBeLessThan(60_000);
});
