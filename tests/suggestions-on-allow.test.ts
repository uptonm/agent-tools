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
import type { DecisionKind } from "../apps/mcp/decisions/kind";
import type { Rules } from "../apps/mcp/suggestions/in-line";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { FakeHome } from "./fake-text-home";

// What agents on Allow change without a press, and what machines suggest, on a
// real Postgres. The texts live in an invented home.

const PLACE = "docs/specs/backups.md";
const TEXT = `# Backups

Every machine makes one.

The nightly copy is kept for 7 days.

The weekly copy is kept for a year.
`;
const NIGHTLY = "The nightly copy is kept for 7 days.";
const LONGER = "The nightly copy is kept for 30 days.";
const WEEKLY = "The weekly copy is kept for a year.";
const MINUTE_MS = 60_000;

const kinds: Record<string, DecisionKind> = {};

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
  const agents = await import("../apps/mcp/db/agents");
  const pause = await import("../apps/mcp/db/pause");
  const look = await import("../apps/mcp/decisions/look");
  const decide = await import("../apps/mcp/decisions/decide");
  const { withdrawEmpty } = await import("../apps/mcp/suggestions/withdraw");
  const saved = await import("../apps/mcp/db/suggestions");
  return {
    ...{ ...agents, ...pause, ...look, ...decide, ...saved },
    ...{ suggestionsFor, withdrawEmpty },
  };
}

type Agent = Awaited<ReturnType<typeof addAgent>>;
type Suggested = { readonly id: string };

let home: FakeHome;
let fake: ReturnType<typeof app.suggestionsFor>;
let atlas: Agent;
/** What was looked up for a save, in that order. */
let steps: string[];
let rules: { mayChange: Rules["mayChange"]; isPaused: Rules["isPaused"] };

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop?.());

beforeEach(async () => {
  await database.query(
    "delete from suggestions; delete from decisions; delete from pauses",
  );
  spyOn(console, "error").mockImplementation(() => {});
  home = new FakeHome({ [PLACE]: "Backups" });
  home.put(PLACE, TEXT);
  steps = [];
  rules = {
    mayChange: async () => "allowed",
    isPaused: async (userId) => (await app.readPause(userId)) !== undefined,
  };
  fake = app.suggestionsFor(home, {
    mayChange: (...asked) => rules.mayChange(...asked),
    isPaused: (userId) => rules.isPaused(userId),
  });
  kinds.fake = fake.decision;
  atlas = await addAgent("Atlas");
});

async function addAgent(name: string, userId = OWNER) {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, 'https://agent.example/callback', now()) returning id",
    [userId, randomUUID(), name],
  );
  return { userId, agentId: String(rows[0].id) };
}

async function addMachine() {
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', $2) returning id",
    [OWNER, randomUUID()],
  );
  return { userId: OWNER, machineId: String(rows[0].id) };
}

type Who = Parameters<typeof fake.suggest>[0];

const suggest = (
  who: Who,
  before: string | undefined,
  after: string,
  { place = PLACE, setting = "allow" as "ask" | "allow" } = {},
) => fake.suggest(who, place, { before, after, why: "It overlaps." }, setting);

const outcomeOf = ({ userId: _, ...by }: Who, { id }: Suggested) =>
  fake.outcome(by, id);
const statusOf = async (who: Who, one: Suggested) =>
  (await outcomeOf(who, one)).status;

/** As the database has it. */
async function rowOf({ id }: Suggested) {
  const { rows } = await database.query(
    "select * from suggestions where id = $1",
    [id],
  );
  return rows[0];
}

const text = () => home.textIn(PLACE);
const withIt = (after = LONGER) => TEXT.replace(NIGHTLY, after);
const countAsked = () => app.countWaiting(OWNER);

/** What waits in Approvals, as the page has it. */
async function openOnly() {
  const { rows } = await database.query(
    "select id from decisions where status = 'waiting'",
  );
  expect(rows).toHaveLength(1);
  const decision = await app.findDecision(OWNER, rows[0].id);
  if (!decision || decision.isUnreadable) throw new Error("It can't be read.");
  return decision;
}

/** The owner looks and presses a button. */
async function press(said: Parameters<typeof app.answer>[3]) {
  const { id, seen = "" } = await openOnly();
  return app.answer(OWNER, id, seen, said);
}

/** `clock` at some later time, or when it's told to look again. */
async function clock(at?: Date) {
  const now = at ?? (await fake.job.due(new Date()));
  if (!now) throw new Error("Nothing is due.");
  await fake.job.run(now);
}

const minutesFromNow = (minutes: number) =>
  new Date(Date.now() + minutes * MINUTE_MS);

/** So many others had their turn some minutes ago. */
async function useUp(turns: number, minutesAgo = 10, who = atlas) {
  for (let left = turns; left > 0; left--) {
    await database.query(
      "insert into suggestions (user_id, agent_id, kind, text_digest, digest, request, status, is_allowed, tries, tried_at) values ($1, $2, 'fake', 'other', $3, $4, 'saved', true, 1, now() - make_interval(mins => $5))",
      [who.userId, who.agentId, randomUUID(), randomUUID(), minutesAgo],
    );
  }
}

test("on Allow, a change to an approved text is saved at once, and nobody is asked", async () => {
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(one).toEqual({
    id: expect.any(String),
    status: "saved",
    message: "It's in the text.",
  });
  expect(text()).toBe(withIt());
  expect(home.saved).toHaveLength(1);
  expect(home.saved[0]).toMatchObject({ id: one.id, isProposed: false });
  expect(home.saved[0]?.isUndo).toBeFalsy();
  // It counts as approved, but only what this agent wrote.
  expect(home.approved).toHaveLength(1);
  expect(home.approved[0]?.addTo(TEXT)).toBe(withIt());
  expect(await countAsked()).toBe(0);
  expect(await fake.job.due(new Date())).toBeNull();

  // The next one goes onto that.
  expect(
    await statusOf(atlas, await suggest(atlas, WEEKLY, "Two years.")),
  ).toBe("saved");
  expect(text()).toBe(withIt().replace(WEEKLY, "Two years."));
});

test("everything is looked up right before the save, in the same order", async () => {
  const { read, save } = home;
  home.read = async (...asked) => {
    const current = await read.apply(home, asked);
    steps.push(`read ${current.isApproved}`);
    return current;
  };
  home.save = (...asked) => {
    steps.push("save");
    return save.apply(home, asked);
  };
  rules = {
    async mayChange(userId, by) {
      steps.push("may");
      expect([userId, by]).toEqual([OWNER, { agentId: atlas.agentId }]);
      return "allowed";
    },
    async isPaused() {
      steps.push("paused");
      return false;
    },
  };
  await suggest(atlas, NIGHTLY, LONGER);
  const at = steps.indexOf("may");
  expect(steps.slice(at - 1, at + 3)).toEqual([
    "read true",
    "may",
    "paused",
    "save",
  ]);
  expect(steps.filter((step) => step === "save")).toHaveLength(1);
});

test("a new text is saved at once too, and the owner can take all of it out again", async () => {
  const place = "docs/specs/new.md";
  const words = "# New\n\nAll of it.\n";
  const add = (after = words) => suggest(atlas, undefined, after, { place });
  const one = await add();
  expect(one.status).toBe("saved");
  expect(home.textIn(place)).toBe(words);
  expect(home.approved[0]?.addTo(undefined)).toBe(words);
  expect(await countAsked()).toBe(0);
  expect(
    await app.listAllowedIn({ userId: OWNER, kind: "fake", place }),
  ).toMatchObject([{ change: { undo: { is: { text: words } } } }]);

  // Not once somebody has added to it.
  home.put(place, `${words}\nAnd more.\n`);
  expect(await fake.putBack(OWNER, one.id)).toBe("changed");
  home.put(place, words);
  expect(await fake.putBack(OWNER, one.id)).toBe("done");
  expect(home.textIn(place)).toBeUndefined();
  expect(home.saved.at(-1)).toMatchObject({ isUndo: true });
  expect(home.none).toEqual([place]);
  expect(home.approved).toHaveLength(1);
  expect(await statusOf(atlas, one)).toBe("undone");
  // The same one again waits for them.
  expect((await add()).status).toBe("waiting");

  // One that's gone already, and one that waits in a pull request.
  const other = await add("# Other\n");
  home.put(place, undefined);
  expect(await fake.putBack(OWNER, other.id)).toBe("done");
  const last = await add("# Last\n");
  home.link = "https://github.com/octo/basement/pull/9";
  expect(await fake.putBack(OWNER, last.id)).toEqual({ link: home.link });
  expect(home.none).toEqual([place, place, place]);
});

test("where somebody deleted what the owner approved, a new text waits for them", async () => {
  home.put(PLACE, undefined, { isApproved: false });
  const one = await suggest(atlas, undefined, "# Backups\n\nNone.\n");
  expect(one.status).toBe("waiting");
  expect(one.message).toStartWith(
    "You may change this without asking, but somebody else has changed or deleted it",
  );
  expect(one.message).toContain("The owner hasn't decided yet.");
  expect(home.saved).toEqual([]);
  expect(await countAsked()).toBe(1);
  // Later, it's an ordinary one.
  expect((await outcomeOf(atlas, one)).message).toStartWith(
    "The owner hasn't decided yet.",
  );
  expect((await rowOf(one)).is_allowed).toBe(false);
});

test("nothing is saved into a text that has something else than what the owner approved", async () => {
  home.put(PLACE, TEXT.replace(WEEKLY, "Never."), { isApproved: false });
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(one.status).toBe("waiting");
  expect(one.message).toContain("the owner hasn't accepted that yet");
  expect(home.saved).toEqual([]);
  expect(await countAsked()).toBe(1);

  // They say yes to this one, and that's a yes to nothing else in there.
  expect(await press({ answer: "yes" })).toBe("done");
  expect(text()).toBe(withIt().replace(WEEKLY, "Never."));
  expect(home.approved.at(-1)?.addTo(TEXT)).toBe(withIt());
});

test("what somebody else writes between the look and the save never gets in with it", async () => {
  const theirs = TEXT.replace(WEEKLY, "Never.");
  home.whileSaving.push(async () =>
    home.put(PLACE, theirs, { isApproved: false }),
  );
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(home.saved).toEqual([]);
  expect(text()).toBe(theirs);
  expect(one.status).toBe("waiting");
  expect(await countAsked()).toBe(1);

  // With something newer that they approved, it's saved onto that.
  await press({ answer: "no" });
  home.put(PLACE, TEXT);
  const newer = TEXT.replace(WEEKLY, "Two years.");
  home.whileSaving.push(async () => home.put(PLACE, newer));
  const other = await suggest(atlas, NIGHTLY, "Kept for 14 days.");
  expect(other.status).toBe("saved");
  expect(text()).toBe(newer.replace(NIGHTLY, "Kept for 14 days."));
});

test("what the owner has said no to or put back waits for them the next time", async () => {
  const asked = await suggest(atlas, NIGHTLY, LONGER, { setting: "ask" });
  expect(asked.status).toBe("waiting");
  await press({ answer: "no", why: "It's too much." });
  // First, the agent hears the no.
  expect(await suggest(atlas, NIGHTLY, LONGER)).toMatchObject({
    ...{ id: asked.id, status: "denied", answer: "It's too much." },
  });
  const again = await suggest(atlas, NIGHTLY, LONGER);
  expect(again.status).toBe("waiting");
  expect(again.message).toContain("said no to exactly this change before");
  expect(home.saved).toEqual([]);

  const other = await suggest(atlas, WEEKLY, "Two years.");
  expect(other.status).toBe("saved");
  expect(await fake.putBack(OWNER, other.id)).toBe("done");
  expect(await outcomeOf(atlas, other)).toMatchObject({
    status: "undone",
    message: expect.stringContaining("the owner put back what was there"),
  });
  const once = await suggest(atlas, WEEKLY, "Two years.");
  expect(once.status).toBe("waiting");
  // Another agent hasn't heard any of that, and has a setting of its own.
  const muse = await addAgent("Muse");
  expect((await suggest(muse, WEEKLY, "Two years.")).status).toBe("saved");
});

test("what others suggested for the same paragraph leaves Approvals", async () => {
  const muse = await addAgent("Muse");
  const waits = await suggest(muse, NIGHTLY, "Forever.", { setting: "ask" });
  const other = await suggest(muse, WEEKLY, "Two years.", { setting: "ask" });
  expect(await countAsked()).toBe(2);
  expect((await suggest(atlas, NIGHTLY, LONGER)).status).toBe("saved");
  expect(await statusOf(muse, waits)).toBe("outdated");
  expect(await statusOf(muse, other)).toBe("waiting");
  expect(await countAsked()).toBe(1);
});

test("more than 30 in an hour stand in line, and are saved in their order", async () => {
  await useUp(29, 40);
  const muse = await addAgent("Muse");
  expect((await suggest(muse, NIGHTLY, LONGER)).status).toBe("saved");
  // All agents of this owner together, whichever it was.
  const second = await suggest(atlas, WEEKLY, "Two years.");
  expect(second).toMatchObject({
    status: "in line",
    message: expect.stringContaining("stands in line and is saved by itself"),
  });
  const third = await suggest(muse, "Every machine makes one.", "Most do.");
  expect(third.status).toBe("in line");
  expect(home.saved).toHaveLength(1);
  expect(await app.countInLine(OWNER, "fake")).toBe(2);
  expect(await countAsked()).toBe(0);

  // Another owner has room of their own.
  const theirs = await addAgent("Atlas", "user_other");
  expect((await suggest(theirs, LONGER, NIGHTLY)).status).toBe("saved");

  // Before there's room again, nothing happens. That's when the 29 are an hour old.
  const due = await fake.job.due(new Date());
  expect(due?.getTime()).toBeGreaterThan(minutesFromNow(19).getTime());
  expect(due?.getTime()).toBeLessThan(minutesFromNow(21).getTime());
  await clock(minutesFromNow(1));
  expect(await statusOf(atlas, second)).toBe("in line");
  expect((await rowOf(second)).tries).toBe(0);

  // With only one place, it's the first one's.
  await database.query(
    "update suggestions set tried_at = now() + interval '20 minutes' where id in (select id from suggestions where text_digest = 'other' limit 28)",
  );
  await clock(minutesFromNow(21));
  expect(await statusOf(atlas, second)).toBe("saved");
  expect(await statusOf(muse, third)).toBe("in line");
  await clock(minutesFromNow(90));
  expect(await statusOf(muse, third)).toBe("saved");
  expect(await fake.job.due(new Date())).toBeNull();
});

test("one in line is there once, and a newer one for its paragraph takes its place", async () => {
  await useUp(30);
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(await suggest(atlas, NIGHTLY, LONGER)).toEqual(one);
  const newer = await suggest(atlas, NIGHTLY, "Forever.");
  expect(newer.id).not.toBe(one.id);
  expect(await statusOf(atlas, one)).toBe("replaced");
  expect(await app.countInLine(OWNER, "fake")).toBe(1);

  // Once it's on Ask, the one that waits takes its place too.
  const asks = await suggest(atlas, NIGHTLY, LONGER, { setting: "ask" });
  expect(asks.status).toBe("waiting");
  expect(await statusOf(atlas, newer)).toBe("replaced");
  expect(await app.countInLine(OWNER, "fake")).toBe(0);
});

test("a try that fails is made again, and after five the owner decides", async () => {
  home.fails = "before";
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(one.status).toBe("in line");
  expect(home.saved).toEqual([]);
  let at = new Date();
  for (const minutes of [15, 60, 4 * 60, 12 * 60]) {
    const due = await fake.job.due(at);
    const waited = ((due?.getTime() ?? 0) - at.getTime()) / MINUTE_MS;
    expect(Math.round(waited)).toBe(minutes);
    if (!due) throw new Error("It's due.");
    at = due;
    home.fails = "before";
    await clock(at);
    expect((await rowOf(one)).status).toBe("saving");
    expect(await countAsked()).toBe(0);
  }
  await clock((await fake.job.due(at)) ?? undefined);
  expect(await statusOf(atlas, one)).toBe("waiting");
  expect(home.saved).toEqual([]);
  expect(await fake.job.due(at)).toBeNull();
  // Now it's the owner's yes.
  expect(await press({ answer: "yes" })).toBe("done");
  expect(await outcomeOf(atlas, one)).toMatchObject({
    message: "The owner said yes, and it's in the text.",
  });
});

test("one whose answer got lost is found in the text, and not saved twice", async () => {
  home.fails = "after";
  const one = await suggest(atlas, NIGHTLY, LONGER);
  // Never "saved" before anybody knows it.
  expect(one.status).toBe("in line");
  await clock();
  expect((await rowOf(one)).status).toBe("saved");
  expect(home.saved).toHaveLength(1);
  expect(home.approved).toHaveLength(1);
  expect(await outcomeOf(atlas, one)).toMatchObject({ status: "saved" });

  // The agent can find that out too, by asking.
  home.fails = "after";
  const two = await suggest(atlas, WEEKLY, "Two years.");
  expect(two.status).toBe("in line");
  expect(await statusOf(atlas, two)).toBe("saved");
  expect(home.saved).toHaveLength(2);
});

test("where nothing can be saved for good, the owner is asked at once", async () => {
  home.fails = "for good";
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(one.status).toBe("waiting");
  expect(await countAsked()).toBe(1);
});

test("on Ask by then, it waits for the owner, together with others for the paragraph", async () => {
  await useUp(30, 59);
  const [one, two] = [
    await suggest(atlas, NIGHTLY, LONGER),
    await suggest(atlas, WEEKLY, "Two years."),
  ];
  const muse = await addAgent("Muse");
  await suggest(muse, NIGHTLY, "Forever.", { setting: "ask" });
  rules.mayChange = async () => "asks";
  await clock();
  expect(home.saved).toEqual([]);
  expect(await statusOf(atlas, one)).toBe("waiting");
  expect(await statusOf(atlas, two)).toBe("waiting");
  // One decision for each paragraph.
  expect(await countAsked()).toBe(2);
  expect((await rowOf(one)).is_allowed).toBe(false);
  expect(await app.countInLine(OWNER, "fake")).toBe(0);
  const { rows } = await database.query(
    "select count(*)::int as many from suggestions where status = 'waiting' group by request order by many",
  );
  expect(rows).toEqual([{ many: 1 }, { many: 2 }]);
});

test("what can't be looked up counts as a no for now, and nothing is saved", async () => {
  const fail = async () => {
    throw new Error("The database doesn't answer.");
  };
  rules.mayChange = fail;
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(one.status).toBe("in line");
  rules.mayChange = async () => "allowed";
  const { isPaused } = rules;
  rules.isPaused = fail;
  await clock();
  expect((await rowOf(one)).status).toBe("saving");
  expect(home.saved).toEqual([]);
  rules.isPaused = isPaused;
  await clock();
  expect(await statusOf(atlas, one)).toBe("saved");
});

test("while all agents are paused, it keeps its place in line, however long that is", async () => {
  await useUp(30, 59);
  const one = await suggest(atlas, NIGHTLY, LONGER);
  await app.pauseAgents(OWNER);
  expect(await fake.job.due(new Date())).toBeNull();
  await clock(minutesFromNow(5));
  expect(await rowOf(one)).toMatchObject({ status: "saving", tries: 0 });
  // Neither the daily tidying nor its age ends it.
  await database.query(
    "update suggestions set changed_at = now() - interval '40 days', created_at = now() - interval '40 days' where id = $1",
    [one.id],
  );
  await app.tidySuggestions();
  expect(await statusOf(atlas, one)).toBe("in line");
  await app.resumeAgents(OWNER);
  expect(await fake.job.due(new Date())).not.toBeNull();
  await clock(minutesFromNow(5));
  expect(await statusOf(atlas, one)).toBe("saved");

  // Paused at the last moment, it isn't saved either.
  rules.isPaused = async () => true;
  const two = await suggest(atlas, WEEKLY, "Two years.");
  expect(two.status).toBe("in line");
  expect(home.saved).toHaveLength(1);
});

test("it ends with its agent, with its place and with its paragraph", async () => {
  await useUp(30);
  const muse = await addAgent("Muse");
  const [first, second, third] = [
    await suggest(muse, NIGHTLY, LONGER),
    await suggest(atlas, WEEKLY, "Two years."),
    await suggest(atlas, "Every machine makes one.", "Most do."),
  ];
  await app.withdrawEmpty(await app.disconnectAgent(OWNER, muse.agentId));
  expect((await rowOf(first)).status).toBe("cancelled");
  expect((await rowOf(first)).encrypted_change).toBeNull();

  home.put(PLACE, TEXT.replace(WEEKLY, "Never."));
  await fake.textsChanged(OWNER, () => true);
  expect(await statusOf(atlas, second)).toBe("outdated");
  expect(await statusOf(atlas, third)).toBe("in line");
  await fake.textsChanged(
    OWNER,
    () => false,
    () => true,
  );
  expect(await statusOf(atlas, third)).toBe("gone");
  expect(await fake.job.due(new Date())).toBeNull();

  // Disconnected at the moment of its turn.
  await database.query("delete from suggestions where text_digest = 'other'");
  home.put(PLACE, TEXT);
  rules.mayChange = async () => "gone";
  const last = await suggest(atlas, NIGHTLY, LONGER);
  expect(last.status).toBe("cancelled");
  expect(home.saved).toEqual([]);
});

test("one that nobody can read any more ends, and never stops the others", async () => {
  await useUp(30, 59);
  const [one, two] = [
    await suggest(atlas, NIGHTLY, LONGER),
    await suggest(atlas, WEEKLY, "Two years."),
  ];
  await database.query(
    "update suggestions set encrypted_change = 'nonsense' where id = $1",
    [one.id],
  );
  await clock();
  expect((await rowOf(one)).status).toBe("outdated");
  expect(await statusOf(atlas, two)).toBe("saved");
  expect(await fake.job.due(new Date())).toBeNull();
});

test("one that fails doesn't stop the next one either", async () => {
  await useUp(30, 59);
  const [one, two] = [
    await suggest(atlas, NIGHTLY, LONGER),
    await suggest(atlas, WEEKLY, "Two years."),
  ];
  home.fails = "before";
  await clock();
  expect((await rowOf(one)).status).toBe("saving");
  expect(await statusOf(atlas, two)).toBe("saved");
});

test("where the repo wants a pull request, it waits in one, and is listed until it's merged", async () => {
  home.link = "https://github.com/octo/basement/pull/7";
  const one = await suggest(atlas, NIGHTLY, LONGER);
  expect(one).toMatchObject({
    status: "proposed",
    link: home.link,
    message: expect.stringContaining(
      "waits in a pull request for the owner to merge it",
    ),
  });
  expect(text()).toBe(TEXT);
  expect(home.approved).toEqual([]);
  expect(await countAsked()).toBe(0);
  expect(await app.listProposed(OWNER, "fake")).toMatchObject([
    { id: one.id, link: home.link, agent: { name: "Atlas" }, isAllowed: true },
  ]);
  // It takes as long as it takes.
  await database.query(
    "update suggestions set changed_at = now() - interval '40 days', looked_at = null",
  );
  await app.tidySuggestions();
  expect(await statusOf(atlas, one)).toBe("proposed");

  // Merged by the owner, as it was.
  home.saved.push({} as never);
  Object.assign(home.saved[0] ?? {}, { id: one.id });
  home.put(PLACE, withIt());
  await fake.textsChanged(OWNER, () => true);
  expect(await outcomeOf(atlas, one)).toMatchObject({
    message: "It's in the text.",
  });
  expect(home.approved).toHaveLength(1);
  expect(await app.listProposed(OWNER, "fake")).toEqual([]);
  // And it can be put back like any other.
  home.link = undefined;
  expect(await fake.putBack(OWNER, one.id)).toBe("done");
  expect(text()).toBe(TEXT);
});

test("the owner can put it back, once, and only as long as the paragraph is the same", async () => {
  const one = await suggest(atlas, NIGHTLY, LONGER);
  const place = { userId: OWNER, kind: "fake", place: PLACE };
  const [listed] = await app.listAllowedIn(place);
  expect(listed).toMatchObject({
    ...{ id: one.id, status: "saved", agent: { name: "Atlas" } },
    change: { undo: { was: { text: NIGHTLY }, is: { text: LONGER } } },
  });
  // Something else in the text doesn't matter, whoever wrote it.
  const other = withIt().replace(WEEKLY, "Never.");
  home.put(PLACE, other, { isApproved: false });
  for (const nobody of ["nonsense", randomUUID()]) {
    expect(await fake.putBack(OWNER, nobody)).toBe("gone");
  }
  expect(await fake.putBack("user_other", one.id)).toBe("gone");
  expect(home.saved).toHaveLength(1);

  const pressed = await Promise.all([
    fake.putBack(OWNER, one.id),
    fake.putBack(OWNER, one.id),
  ]);
  expect(pressed).toContain("done");
  expect(text()).toBe(other.replace(LONGER, NIGHTLY));
  expect(home.saved).toHaveLength(2);
  expect(home.saved[1]).toMatchObject({ isUndo: true });
  // Their press says yes to the text without it, and to nothing else in there.
  expect(home.approved.at(-1)?.addTo(withIt())).toBe(TEXT);
  expect(await fake.putBack(OWNER, one.id)).toBe("gone");
  expect(await app.listAllowedIn(place)).toMatchObject([{ status: "undone" }]);

  home.put(PLACE, TEXT);
  const two = await suggest(atlas, WEEKLY, "Two years.");
  const since = TEXT.replace(WEEKLY, "Three years.");
  home.put(PLACE, since);
  expect(await fake.putBack(OWNER, two.id)).toBe("changed");
  expect(text()).toBe(since);
  expect(await statusOf(atlas, two)).toBe("saved");

  // Somebody else has put it back already.
  home.put(PLACE, TEXT);
  const saves = home.saved.length;
  expect(await fake.putBack(OWNER, two.id)).toBe("done");
  expect(home.saved).toHaveLength(saves);
  expect(await statusOf(atlas, two)).toBe("undone");
});

test("putting back can wait in a pull request too, and one that the owner said yes to has no such button", async () => {
  const one = await suggest(atlas, NIGHTLY, LONGER);
  home.link = "https://github.com/octo/basement/pull/8";
  expect(await fake.putBack(OWNER, one.id)).toEqual({ link: home.link });
  expect(text()).toBe(withIt());
  expect(await statusOf(atlas, one)).toBe("undone");

  home.link = undefined;
  const asked = await suggest(atlas, WEEKLY, "Two years.", { setting: "ask" });
  expect(await press({ answer: "yes" })).toBe("done");
  expect(await fake.putBack(OWNER, asked.id)).toBe("gone");
  // Nothing of it is kept, as before.
  expect((await rowOf(asked)).encrypted_change).toBeNull();
  expect((await rowOf(one)).encrypted_change).not.toBeNull();
});

test("what a machine suggests waits for the owner, who sees that it's from the CLI", async () => {
  const [laptop, other] = [await addMachine(), await addMachine()];
  const one = await suggest(laptop, NIGHTLY, LONGER, { setting: "ask" });
  expect(one.status).toBe("waiting");
  const { shown } = await openOnly();
  expect(shown).toMatchObject({
    title: "Change Backups",
    line: "From the CLI",
    words: "It overlaps.",
  });
  expect(shown?.from).toBeUndefined();
  expect(await rowOf(one)).toMatchObject({
    ...{ machine_id: laptop.machineId, agent_id: null },
  });
  // It hears what came of its own, and nobody else does.
  for (const who of [other, atlas]) {
    expect(outcomeOf(who, one)).rejects.toThrow("no such suggestion");
  }

  // Next to an agent's for the same paragraph, each says whose it is.
  await suggest(atlas, NIGHTLY, "Forever.", { setting: "ask" });
  const both = (await openOnly()).shown;
  expect(both?.choices).toMatchObject([
    { value: one.id, label: "From the CLI" },
    { from: { name: "Atlas" } },
  ]);
  expect(await press({ answer: "choice", choice: one.id })).toBe("done");
  expect(await outcomeOf(laptop, one)).toMatchObject({
    message: "The owner said yes, and it's in the text.",
  });

  // It's the owner's own, so no limit holds it up.
  for (let at = 0; at < 12; at++) {
    const place = `docs/specs/new-${at}.md`;
    await suggest(laptop, undefined, "# New\n", { place, setting: "ask" });
  }
  expect(await countAsked()).toBe(12);
  await database.query("update machines set revoked_at = now() where id = $1", [
    laptop.machineId,
  ]);
  expect(suggest(laptop, WEEKLY, "Never.", { setting: "ask" })).rejects.toThrow(
    "The owner disconnected this machine.",
  );
});

test("the table has either an agent or a machine for each, and never both or none", async () => {
  const { machineId } = await addMachine();
  const insert = (agent: string | null, machine: string | null) =>
    database.query(
      "insert into suggestions (user_id, agent_id, machine_id, kind, text_digest, digest, request) values ($1, $2, $3, 'fake', 'x', 'x', $4)",
      [OWNER, agent, machine, randomUUID()],
    );
  expect(insert(null, null)).rejects.toThrow("suggestions_one_suggester");
  expect(insert(atlas.agentId, machineId)).rejects.toThrow(
    "suggestions_one_suggester",
  );
  await insert(atlas.agentId, null);
  await insert(null, machineId);
});
