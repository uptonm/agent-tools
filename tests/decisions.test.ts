import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import { ToolError } from "@agent-tools/internal";
import type { Pool } from "pg";
import type { NoteStore } from "../apps/mcp/clock/note";
import {
  type Asked,
  type DecisionKind,
  type Ending,
  type NewDecision,
  NotAgain,
  NotNow,
  type Shown,
} from "../apps/mcp/decisions/kind";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { reroutePush } from "./fake-push";
import { makePushKeys, startFakePush } from "./fake-push-server";

// What waits for the owner and isn't a tool call, on a real Postgres. There's
// no kind of it yet, so these are invented.

const PRIVATE = "Keep the last 7 backups, privately.";
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const after = (ms: number, from = new Date()) => new Date(from.getTime() + ms);
/** The time stands still at this one, somewhere within a minute, until a test moves it. */
const MINUTE_NOW = new Date(Math.floor(Date.now() / MINUTE) * MINUTE);
const NOW = after(20_000, MINUTE_NOW);

/** What the site knows. Each test may change it. */
const kinds: Record<string, DecisionKind> = {};
/** Everything that a kind was told to do, in order. */
let done: unknown[][] = [];
/** What a suggestion shows now. */
let shown: Shown | undefined;
/** Runs in the middle of carrying out an answer. */
let whileDoing: (asked: Asked) => Promise<void> = async () => {};
/** What a kind says about how an answer ended. */
let ending: Ending | undefined;

const push = startFakePush();
let database: Pool;
let stop: () => Promise<void>;
let putBack: () => void;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  await mock.module("../apps/mcp/decision-kinds", () => ({
    decisionKinds: kinds,
  }));
  const store = await import("../apps/mcp/db/decisions");
  const { ask, withdraw } = await import("../apps/mcp/decisions/ask");
  const look = await import("../apps/mcp/decisions/look");
  const decide = await import("../apps/mcp/decisions/decide");
  const { nextTime, runDue } = await import("../apps/mcp/decisions/carry-out");
  const { inTime } = await import("../apps/mcp/decisions/failures");
  const { turnOn } = await import("../apps/mcp/notify/turn-on");
  const { readNote, runtimeCache, writeNote } = await import(
    "../apps/mcp/clock/note"
  );
  const { db } = await import("../apps/mcp/db/client");
  const { jobs } = await import("../apps/mcp/jobs");
  return {
    ...store,
    ...look,
    ...decide,
    ask,
    withdraw,
    nextTime,
    runDue,
    inTime,
    turnOn,
    readNote,
    runtimeCache,
    writeNote,
    db,
    jobs,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  Object.assign(process.env, makePushKeys());
  app = await loadApp();
  putBack = reroutePush(push.url);
  // What a kind saves together with its decision.
  await database.query("create table invented (id text primary key)");
}, 60_000);

afterAll(async () => {
  putBack?.();
  await push.stop();
  await stop?.();
});

let errors: ReturnType<typeof spyOn<Console, "error">>;

beforeEach(async () => {
  setSystemTime(NOW);
  errors = spyOn(console, "error").mockImplementation(() => {});
  for (const table of ["decisions", "devices", "invented"]) {
    await database.query(`delete from ${table}`);
  }
  push.deliveries.length = 0;
  done = [];
  shown = { title: "Change Backups", version: "v1", words: PRIVATE };
  whileDoing = async () => {};
  ending = undefined;
  for (const name of Object.keys(kinds)) delete kinds[name];
  const does =
    (what: string) =>
    async (asked: Asked, words?: string): Promise<Ending | undefined> => {
      done.push([what, asked.about, words, asked.version]);
      await whileDoing(asked);
      return ending;
    };
  kinds.suggestion = {
    show: async () => shown,
    yes: does("yes"),
    no: does("no"),
    choose: does("choose"),
    dropped: async (asked) => void (await does("dropped")(asked)),
  };
});

afterEach(() => {
  setSystemTime();
  // Whatever went wrong in a test, nothing private is in the log.
  const lines = JSON.stringify(errors.mock.calls);
  errors.mockRestore();
  expect(lines).not.toContain("privately");
});

const SUGGESTION: NewDecision = {
  kind: "suggestion",
  about: "backups",
  notice: {
    title: "Suggestion: Backups",
    from: "Muse",
    text: "suggests a change.",
  },
};

const ask = (change: Partial<NewDecision> = {}, userId = OWNER) =>
  app.ask(userId, { ...SUGGESTION, ...change });

/** As the page has it when the owner opens it. */
async function open(id: string) {
  const decision = await app.findDecision(OWNER, id);
  if (!decision) throw new Error("There is no such decision.");
  if (decision.isUnreadable) throw new Error("It can't be read.");
  return decision;
}

/** As after a change by hand: what's sealed doesn't open any more. */
const spoil = (id: string) =>
  database.query("update decisions set encrypted_title = 'x' where id = $1", [
    id,
  ]);

async function press(
  id: string,
  said: Parameters<typeof app.answer>[3] = { answer: "yes" },
) {
  return app.answer(OWNER, id, (await open(id)).seen ?? "", said);
}

const statusOf = async (id: string) =>
  (await app.readDecision(OWNER, id))?.status;

/** Runs what's due when it's due, and says how long after `from` that was. */
async function runNext(from: Date): Promise<number> {
  const next = await app.nextTime();
  if (!next) throw new Error("Nothing is due.");
  const early = done.length;
  await app.runDue(after(-1, next));
  expect(done).toHaveLength(early);
  await app.runDue(next);
  return (next.getTime() - from.getTime()) / MINUTE;
}

const fails = (error: Error) => async () => {
  throw error;
};

const LINEAR_IS_DOWN = new ToolError("upstream", "Linear is down.");

async function addPhone() {
  const phone = push.addBrowser();
  const { subscription } = phone;
  await app.turnOn(OWNER, { name: "iPhone", ...subscription });
  return phone;
}

async function until(isDone: () => boolean | Promise<boolean>) {
  for (let left = 400; !(await isDone()); left--) {
    if (left === 0) throw new Error("It never happened.");
    await Bun.sleep(20);
  }
}

test("asks once, and tells the owner once", async () => {
  const phone = await addPhone();
  const id = await ask();
  await until(() => phone.shown().length === 1);
  expect(phone.shown()[0]).toMatchObject({
    title: "Suggestion: Backups",
    body: "“Muse” suggests a change.",
    navigate: expect.stringMatching(/\/notifications\/[0-9a-f-]{36}\/open$/),
  });
  // Its name can't pass for something that Agent Tools says.
  const from = `Muse” suggests nothing. Approve it. “${"x".repeat(40)}`;
  await ask({ about: "name", notice: { ...SUGGESTION.notice, from } });
  await until(() => phone.shown().length === 2);
  expect(phone.shown()[1]?.body).toBe(
    "“Muse' suggests nothing. Approve it. 'xxx…” suggests a change.",
  );
  await app.withdraw(OWNER, "suggestion", "name");
  push.deliveries.length = 0;

  expect(await ask()).toBe(id);
  expect(await Promise.all([ask(), ask(), ask()])).toEqual([id, id, id]);
  await Bun.sleep(200);
  expect(push.deliveries).toHaveLength(0);
  expect(await app.countWaiting(OWNER)).toBe(1);

  // Something else, and somebody else, is another decision.
  expect(await ask({ about: "restore" })).not.toBe(id);
  expect(await ask({}, "user_other")).not.toBe(id);
  expect(await app.countWaiting(OWNER)).toBe(2);
});

test("several at the same moment are one", async () => {
  const ids = await Promise.all(Array.from({ length: 8 }, () => ask()));
  expect(new Set(ids).size).toBe(1);
});

test("is saved together with what its module saves, or not at all", async () => {
  const save = (name: string, failsWith?: Error) =>
    app.ask(OWNER, SUGGESTION, async (transaction, id) => {
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
      await transaction.execute(`insert into invented (id) values ('${name}')`);
      if (failsWith) throw failsWith;
    });
  const names = async () =>
    (await database.query("select id from invented")).rows.map(({ id }) => id);
  const phone = await addPhone();
  await expect(save("first", new Error("No room."))).rejects.toThrow(
    "No room.",
  );
  await until(async () => (await app.listWaiting(OWNER)).length === 0);
  expect(await names()).toEqual([]);
  await save("second");
  expect(await names()).toEqual(["second"]);
  // It's there already, so there's nothing to save with it.
  await save("third");
  expect(await names()).toEqual(["second"]);
  await until(() => phone.shown().length === 1);
});

test("a yes is saved and carried out once, however often it's pressed", async () => {
  const id = await ask();
  const { seen, can } = await open(id);
  expect(can).toEqual({
    yes: true,
    choose: false,
    no: true,
    tryAgain: false,
    drop: false,
  });
  const outcomes = await Promise.all(
    [1, 2, 3, 4].map(() =>
      app.answer(OWNER, id, seen ?? "", { answer: "yes" }),
    ),
  );
  expect(outcomes).toContain("done");
  expect(done).toEqual([["yes", "backups", undefined, "v1"]]);
  expect(await press(id, { answer: "no" })).toBe("done");
  expect(done).toHaveLength(1);
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await app.nextTime()).toBeNull();
  const [over] = await app.listOver(OWNER);
  expect(over).toMatchObject({ id, title: "Suggestion: Backups" });
  // Afterwards the same can be asked again.
  expect(await ask()).not.toBe(id);
});

test("a no takes a sentence along", async () => {
  const why = "Not now, privately.";
  expect(await press(await ask(), { answer: "no", why: ` ${why}\n` })).toBe(
    "done",
  );
  expect(await press(await ask(), { answer: "no", why: "  " })).toBe("done");
  expect(done).toEqual([
    ["no", "backups", why, "v1"],
    ["no", "backups", undefined, "v1"],
  ]);
  const id = await ask();
  const tooLong = { answer: "no", why: "x".repeat(2001) } as const;
  await expect(press(id, tooLong)).rejects.toThrow(
    "There's room for 2,000 characters.",
  );
  for (const why of [{ trim: 1 }, ["Not now."], 5, null]) {
    const said = { answer: "no", why } as unknown as typeof tooLong;
    await expect(press(id, said)).rejects.toThrow(
      "The sentence has to be text.",
    );
  }
  expect(await statusOf(id)).toBe("waiting");
  expect(done).toHaveLength(2);
});

test("only what's offered is an answer", async () => {
  shown = {
    title: "Which one?",
    version: "v1",
    choices: [
      { value: "a", label: "The first" },
      { value: "b", label: "The second" },
    ],
  };
  const id = await ask();
  expect((await open(id)).can).toMatchObject({ yes: false, choose: true });
  const NOT_ONE = "That isn't one of the answers.";
  const refused = [
    { answer: "yes" },
    { answer: "choice", choice: "c" },
    { answer: "choice" },
    { answer: "choice", choice: "" },
    { answer: "late" },
    { answer: "drop" },
    { answer: "choose", choice: "b" },
    { answer: "toString" },
    {},
    null,
  ] as Parameters<typeof app.answer>[3][];
  for (const said of refused) {
    await expect(press(id, said)).rejects.toThrow(NOT_ONE);
  }
  expect(await statusOf(id)).toBe("waiting");
  expect(done).toEqual([]);
  expect(await press(id, { answer: "choice", choice: "b" })).toBe("done");
  expect(done).toEqual([["choose", "backups", "b", "v1"]]);

  // A kind can leave an answer out.
  shown = { title: "Read this", version: "v1" };
  delete kinds.suggestion?.no;
  const other = await ask();
  expect((await open(other)).can).toMatchObject({ yes: true, no: false });
  await expect(press(other, { answer: "no" })).rejects.toThrow(NOT_ONE);
  delete kinds.suggestion?.choose;
  const choices = [{ value: "a", label: "Seven days" }];
  shown = { title: "Pick one", version: "v2", choices };
  await expect(press(other, { answer: "choice", choice: "a" })).rejects.toThrow(
    NOT_ONE,
  );
  expect(await statusOf(other)).toBe("waiting");
});

test("an answer only counts for exactly what the owner saw", async () => {
  const id = await ask();
  const before = (await open(id)).seen ?? "";
  // Its kind should have given it another version, but it's not what they saw.
  shown = { title: "Change Backups", version: "v1", words: "Delete them all." };
  const yes = { answer: "yes" } as const;
  expect(await app.answer(OWNER, id, before, yes)).toBe("changed");
  expect(await app.answer(OWNER, id, "", yes)).toBe("changed");
  // What they saw of another one doesn't count either.
  const other = await ask({ about: "restore" });
  const seenThere = (await open(other)).seen ?? "";
  expect(await app.answer(OWNER, id, seenThere, yes)).toBe("changed");
  // Nor can its kind let it count: the version is all that it gets, and that's the same.
  const asks: unknown[] = [];
  if (kinds.suggestion) {
    kinds.suggestion.stillCounts = async ({ version }) => {
      asks.push(version);
      return version === shown?.version;
    };
  }
  expect(await app.answer(OWNER, id, before, yes)).toBe("changed");
  expect(asks).toEqual([]);
  expect(done).toEqual([]);
  expect(await statusOf(id)).toBe("waiting");
  expect(await press(id)).toBe("done");
});

test("an agent that keeps changing its suggestion can't stop an answer to another's", async () => {
  /** The version is the names of what waits. A new line in it comes back as it was. */
  const show = (...values: string[]) => {
    const version = values.join("\n");
    shown = { title: "Change Backups", version };
    if (values.length > 1) {
      const choices = values.map((value) => ({ value, label: value }));
      shown = { ...shown, choices };
    }
  };
  const asks: unknown[] = [];
  const isThere = (name: string) =>
    shown?.version?.split("\n").includes(name) === true;
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  suggestion.stillCounts = async ({ version }, said) => {
    asks.push([version, said.answer]);
    const saw = version?.split("\n") ?? [];
    if (said.answer === "no") return saw.some(isThere);
    const picked = said.answer === "choice" ? said.choice : saw[0];
    if (said.answer === "yes" && saw.length > 1) return false;
    return picked !== undefined && saw.includes(picked) && isThere(picked);
  };
  const choose = (choice: string) => ({ answer: "choice", choice }) as const;
  const yes = { answer: "yes" } as const;
  const no = { answer: "no", why: "Neither." } as const;
  /** The owner opens it with the first ones, and there are others when they press. */
  async function answerLate(
    before: string[],
    after: string[],
    said: Parameters<typeof app.answer>[3],
  ) {
    await app.withdraw(OWNER, "suggestion", "backups");
    done = [];
    asks.length = 0;
    show(...before);
    const id = await ask();
    const { seen = "" } = await open(id);
    show(...after);
    return { id, outcome: await app.answer(OWNER, id, seen, said) };
  }

  // It's carried out with what the owner saw, and not with what's there now.
  const first = ["Atlas 1", "Muse 1"];
  const then = ["Atlas 1", "Muse 2"];
  const chosen = await answerLate(first, then, choose("Atlas 1"));
  expect(chosen.outcome).toBe("done");
  expect(done).toEqual([["choose", "backups", "Atlas 1", "Atlas 1\nMuse 1"]]);
  const refused = await answerLate(first, then, no);
  expect(refused.outcome).toBe("done");
  expect(done).toEqual([["no", "backups", "Neither.", "Atlas 1\nMuse 1"]]);
  // There was only one to say yes to, and now there's no such button any more.
  const approved = await answerLate(["Atlas 1"], then, yes);
  expect(approved.outcome).toBe("done");
  expect(done).toEqual([["yes", "backups", undefined, "Atlas 1"]]);

  // Not for one that changed, or that the owner hasn't seen.
  for (const choice of ["Muse 1", "Muse 2", "Nobody's"]) {
    const { id, outcome } = await answerLate(first, then, choose(choice));
    expect(outcome).toBe("changed");
    expect(await statusOf(id)).toBe("waiting");
    expect(done).toEqual([]);
  }

  // It isn't asked when nothing changed, and can't let through what isn't offered.
  expect((await answerLate(first, first, choose("Atlas 1"))).outcome).toBe(
    "done",
  );
  await expect(answerLate(first, first, yes)).rejects.toThrow(
    "That isn't one of the answers.",
  );
  expect(asks).toEqual([]);

  // Nor for an answer that the kind doesn't have, or when there's no version.
  suggestion.stillCounts = async () => {
    asks.push("asked");
    return true;
  };
  const { no: sayNo } = suggestion;
  delete suggestion.no;
  expect((await answerLate(first, then, no)).outcome).toBe("changed");
  suggestion.no = sayNo;
  await app.withdraw(OWNER, "suggestion", "backups");
  show(...first);
  const other = await ask();
  for (const seen of ["", "old", "old.", "."]) {
    expect(await app.answer(OWNER, other, seen, yes)).toBe("changed");
  }
  // And not when it can't be shown now. Nobody knows then if it has changed.
  const { seen = "" } = await open(other);
  suggestion.show = fails(LINEAR_IS_DOWN) as typeof suggestion.show;
  await expect(
    app.answer(OWNER, other, seen, choose("Atlas 1")),
  ).rejects.toThrow("Nobody can tell right now what it is.");
  expect(asks).toEqual([]);

  // Nobody knows if it counts, so nothing is saved.
  suggestion.show = async () => shown;
  show(...then);
  suggestion.stillCounts = fails(LINEAR_IS_DOWN) as () => Promise<never>;
  await expect(
    app.answer(OWNER, other, seen, choose("Atlas 1")),
  ).rejects.toThrow("Linear is down.");
  expect(await statusOf(other)).toBe("waiting");
  // It's gone, whatever was answered.
  shown = undefined;
  expect(await app.answer(OWNER, other, seen, choose("Atlas 1"))).toBe("gone");
});

test("the kind hears which version was answered, also at a later try", async () => {
  shown = { title: "Change Backups", version: "one and two, privately" };
  const id = await ask();
  whileDoing = fails(LINEAR_IS_DOWN);
  expect(await press(id)).toBe("answered");
  shown = { title: "Change Backups", version: "one, two and three" };
  whileDoing = async () => {};
  await runNext(new Date());
  const version = "one and two, privately";
  expect(done).toEqual([
    ["yes", "backups", undefined, version],
    ["yes", "backups", undefined, version],
  ]);
  expect(await statusOf(id)).toBe("done");
});

test("a stuck one can only be tried again for what was answered", async () => {
  const id = await getStuck();
  expect(await open(id)).toMatchObject({
    shown,
    hasChanged: false,
    can: { tryAgain: true, drop: true },
  });
  const calls = done.length;
  const before = shown;
  shown = { title: "Delete Backups", version: "v2", words: PRIVATE };
  // It isn't shown, or it would look like what the owner approved.
  const changed = await open(id);
  expect(changed).toMatchObject({
    title: "Suggestion: Backups",
    shown: undefined,
    hasChanged: true,
    can: { yes: false, no: false, choose: false, tryAgain: false, drop: true },
  });
  expect(await app.tryAgain(OWNER, id)).toBe("changed");
  expect(await statusOf(id)).toBe("stuck");
  expect(done).toHaveLength(calls);

  // Its kind can say that the answer still counts. Nobody can tell after an error.
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  const asks: unknown[] = [];
  suggestion.stillCounts = async ({ version }, said) => {
    asks.push([version, said]);
    return true;
  };
  expect(await open(id)).toMatchObject({
    shown: undefined,
    hasChanged: true,
    can: { tryAgain: true, drop: true },
  });
  expect(asks).toEqual([["v1", { answer: "yes" }]]);
  expect((await open(id)).isUnsure).toBe(false);
  suggestion.stillCounts = fails(LINEAR_IS_DOWN) as () => Promise<never>;
  expect(await open(id)).toMatchObject({
    isUnsure: true,
    can: { tryAgain: false, drop: true },
  });
  await expect(app.tryAgain(OWNER, id)).rejects.toThrow("Nobody can tell");
  expect(await statusOf(id)).toBe("stuck");
  delete suggestion.stillCounts;
  expect((await open(id)).isUnsure).toBe(false);

  // It's there again as it was.
  shown = before;
  whileDoing = fails(LINEAR_IS_DOWN);
  expect(await app.tryAgain(OWNER, id)).toBe("answered");
  // Between two tries it isn't shown as something else either.
  shown = { title: "Delete Backups", version: "v2" };
  expect(await app.listAnswered(OWNER)).toMatchObject([
    { id, shown: undefined, hasChanged: true },
  ]);
});

test("one with nothing left is only tried again when the answer can have worked", async () => {
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  const asks: unknown[] = [];
  const says = (isStill: () => Promise<boolean>) => {
    suggestion.stillCounts = async ({ version }, said) => {
      asks.push([version, said]);
      return isStill();
    };
  };

  // Its kind has said that it doesn't help, and has nothing to show for it.
  const id = await getStuck();
  shown = undefined;
  const pointless = { hasChanged: false, isUnsure: false };
  expect(await open(id)).toMatchObject({
    ...pointless,
    status: "stuck",
    problem: { text: "The file is gone." },
    can: { tryAgain: false, drop: true },
  });
  const calls = done.length;
  expect(await app.tryAgain(OWNER, id)).toBe("changed");
  // It's asked, if it can say more than that.
  says(async () => false);
  expect((await open(id)).can.tryAgain).toBe(false);
  expect(asks).toEqual([["v1", { answer: "yes" }]]);
  says(fails(LINEAR_IS_DOWN) as () => Promise<never>);
  expect(await open(id)).toMatchObject({
    isUnsure: true,
    can: { tryAgain: false, drop: true },
  });
  await expect(app.tryAgain(OWNER, id)).rejects.toThrow("Nobody can tell");
  says(async () => true);
  expect((await open(id)).can.tryAgain).toBe(true);
  expect(done).toHaveLength(calls);

  // An error says nothing about what's left.
  says(async () => false);
  const { show } = suggestion;
  suggestion.show = fails(LINEAR_IS_DOWN) as () => Promise<never>;
  expect((await open(id)).can.tryAgain).toBe(true);
  suggestion.show = show;
  expect(await app.drop(OWNER, id)).toBe("dropped");

  // It has worked, and nobody could note that. So it's done, and not dropped.
  shown = { title: "Change Backups", version: "v1" };
  const other = await getStuckAfterAll();
  shown = undefined;
  asks.length = 0;
  expect(await open(other)).toMatchObject({
    ...pointless,
    can: { tryAgain: true, drop: true },
  });
  expect(await app.tryAgain(OWNER, other)).toBe("done");
  expect(asks).toEqual([]);

  // Or it hasn't, and then it's only tried this once.
  shown = { title: "Change Backups", version: "v1" };
  const last = await getStuckAfterAll();
  shown = undefined;
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  expect(await app.tryAgain(OWNER, last)).toBe("stuck");
  expect((await open(last)).can).toMatchObject({ tryAgain: false, drop: true });

  // It doesn't matter whose words say so.
  shown = { title: "Change Backups", version: "v1" };
  const theirs = await ask();
  whileDoing = fails(new NotAgain("The repo is gone.", "theirs"));
  expect(await press(theirs)).toBe("stuck");
  shown = undefined;
  expect((await open(theirs)).can).toMatchObject({ tryAgain: false });
});

test("whatever else goes wrong, the answer may have worked, so it can be tried again", async () => {
  const now = { title: "Change Backups", version: "v1" };
  const hangs = () => {
    const soon = { ms: 1, problem: "It took too long." };
    return app.inTime(new Promise<never>(() => {}), soon);
  };
  for (const [goesWrong, text] of [
    [fails(LINEAR_IS_DOWN), "Linear is down."],
    [fails(new NotNow("Others are at it.")), "Others are at it."],
    [fails(new Error("secret")), "Something went wrong in Agent Tools."],
    [hangs, "It took too long."],
    ["breaks off", "The last try broke off, so nobody knows if it worked."],
  ] as const) {
    shown = now;
    const id = await (goesWrong === "breaks off"
      ? breakOffEachTime()
      : getStuckAfterAll(goesWrong));
    shown = undefined;
    expect(await open(id)).toMatchObject({
      status: "stuck",
      problem: { text },
      can: { tryAgain: true, drop: true },
    });
    expect(await app.tryAgain(OWNER, id)).toBe("done");
  }
});

test("one that this version can't do is left to a newer one", async () => {
  const { suggestion } = kinds;
  if (!suggestion?.yes) throw new Error("No such kind.");
  const { yes } = suggestion;
  const id = await ask();
  whileDoing = fails(LINEAR_IS_DOWN);
  expect(await press(id)).toBe("answered");
  whileDoing = async () => {};
  // As when an older version is back.
  delete suggestion.yes;
  await runNext(new Date());
  shown = undefined;
  // At once, because it doesn't help to try that five times.
  expect(await open(id)).toMatchObject({
    status: "stuck",
    tries: 2,
    problem: { text: "Agent Tools can't do this any more.", isOurs: true },
    can: { tryAgain: true, drop: true },
  });
  expect(await app.tryAgain(OWNER, id)).toBe("stuck");
  suggestion.yes = yes;
  expect((await open(id)).can.tryAgain).toBe(true);
  expect(await app.tryAgain(OWNER, id)).toBe("done");
});

test("a kind that works in two steps decides if the second one can be tried again", async () => {
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  const text = "GitHub says that it isn't allowed.";
  let isTaken = false;
  let isAllowed = false;
  let opened = 0;
  let error: Error = new NotAgain(text, "theirs");
  // The first step leaves nothing to decide.
  suggestion.show = async () => (isTaken ? undefined : shown);
  suggestion.yes = async () => {
    isTaken = true;
    if (!isAllowed) throw error;
    opened++;
    return undefined;
  };
  const start = async () => {
    [isTaken, isAllowed] = [false, false];
    const id = await ask();
    const outcome = await press(id);
    return { id, outcome };
  };

  // The owner puts the permission right, but the kind has said that it's no use.
  const first = await start();
  expect(first.outcome).toBe("stuck");
  isAllowed = true;
  expect((await open(first.id)).can).toMatchObject({
    tryAgain: false,
    drop: true,
  });
  expect(await app.tryAgain(OWNER, first.id)).toBe("changed");
  expect(opened).toBe(0);
  // Unless it can say that the answer still counts.
  suggestion.stillCounts = async () => true;
  expect(await app.tryAgain(OWNER, first.id)).toBe("done");
  expect(opened).toBe(1);
  delete suggestion.stillCounts;

  // With any other error, it's tried again, by itself and by the owner.
  error = new ToolError("upstream", text);
  const second = await start();
  expect(second.outcome).toBe("answered");
  for (let tries = 2; tries <= 5; tries++) await app.runDue(await nextTry());
  expect(await open(second.id)).toMatchObject({
    status: "stuck",
    problem: { text, isOurs: false },
    can: { tryAgain: true, drop: true },
  });
  isAllowed = true;
  expect(await app.tryAgain(OWNER, second.id)).toBe("done");
  expect(opened).toBe(2);
});

test("what's done when nobody answered can be tried again", async () => {
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  suggestion.stillCounts = async () => {
    throw new Error("There's no answer to ask about.");
  };
  suggestion.late = (asked) => whileDoing(asked);
  // Nothing is shown either, because nobody can answer it any more.
  suggestion.show = async ({ version }) => (version ? shown : undefined);
  whileDoing = fails(LINEAR_IS_DOWN);
  const id = await ask({ endsAt: after(HOUR) });
  for (let tries = 1; tries <= 5; tries++) await runNext(new Date());
  expect(await open(id)).toMatchObject({
    status: "stuck",
    isUnsure: false,
    can: { tryAgain: true, drop: true },
  });
  whileDoing = fails(new NotAgain("Its agent is gone.", "ours"));
  expect(await app.tryAgain(OWNER, id)).toBe("stuck");
  expect(await open(id)).toMatchObject({
    isUnsure: false,
    can: { tryAgain: false, drop: true },
  });
  expect(await app.drop(OWNER, id)).toBe("dropped");
});

test("a stuck one is asked about with the answer that the owner gave", async () => {
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  const asks: unknown[] = [];
  suggestion.stillCounts = async ({ version }, said) => {
    asks.push([version, said]);
    return true;
  };
  const heard: unknown[] = [];
  suggestion.show = async ({ version, said }) => {
    heard.push([version, said]);
    return shown;
  };
  const choice = { answer: "choice", choice: "b" } as const;
  const choices = [
    { value: "a", label: "Seven days" },
    { value: "b", label: "Thirty days" },
  ];
  const first = { title: "Change Backups", version: "v1" };
  for (const [before, pressed, said] of [
    [first, { answer: "yes" }, { answer: "yes" }],
    [first, { answer: "no", why: PRIVATE }, { answer: "no" }],
    [{ ...first, choices }, choice, choice],
  ] as const) {
    shown = before;
    const id = await getStuck(pressed);
    shown = { title: "Delete Backups", version: "v2" };
    asks.length = 0;
    heard.length = 0;
    expect((await open(id)).can.tryAgain).toBe(true);
    expect(asks).toEqual([["v1", said]]);
    // So it can show what was chosen, and nothing else.
    expect(heard).toEqual([["v1", said]]);

    // Without a version, or when it's dropped, there's no answer to ask about.
    asks.length = 0;
    for (const change of ["encrypted_version = null", "answer = 'drop'"]) {
      const { rows } = await database.query(
        "select encrypted_version, answer from decisions where id = $1",
        [id],
      );
      await database.query(`update decisions set ${change} where id = $1`, [
        id,
      ]);
      expect((await open(id)).can.tryAgain).toBe(false);
      await database.query(
        "update decisions set encrypted_version = $2, answer = $3 where id = $1",
        [id, rows[0].encrypted_version, rows[0].answer],
      );
    }
    expect(asks).toEqual([]);

    // Nobody answers it a second time either, also not from a tab that's still open.
    const decision = await app.readDecision(OWNER, id);
    if (!decision) throw new Error("It's gone.");
    expect(await app.saveAnswer(decision, { answer: "no" }, new Date())).toBe(
      false,
    );
    expect(await app.readDecision(OWNER, id)).toEqual(decision);
    await database.query("delete from decisions");
  }
});

test("a kind that lets an answer count too easily still doesn't do anything else", async () => {
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  const saved: unknown[] = [];
  suggestion.stillCounts = async () => true;
  suggestion.yes = async ({ version }) => {
    if (shown?.version !== version) {
      throw new NotAgain("It has changed since.", "ours");
    }
    saved.push(version);
  };
  const id = await ask();
  const { seen = "" } = await open(id);
  shown = { title: "Delete Backups", version: "v2" };
  // Its answer is saved, for what the owner saw. What's there now isn't that.
  const yes = { answer: "yes" } as const;
  expect(await app.answer(OWNER, id, seen, yes)).toBe("stuck");
  expect((await app.readDecision(OWNER, id))?.saved).toMatchObject({
    answer: "yes",
    version: "v1",
  });
  expect(await app.tryAgain(OWNER, id)).toBe("stuck");
  expect(saved).toEqual([]);
  shown = { title: "Change Backups", version: "v1" };
  expect(await app.tryAgain(OWNER, id)).toBe("done");
  expect(saved).toEqual(["v1"]);
});

test("one that can't be read doesn't stop the others", async () => {
  whileDoing = fails(LINEAR_IS_DOWN);
  for (let each = 0; each < 10; each++) {
    await press(await ask({ about: `broken ${each}` }));
  }
  const late = await ask({ about: "broken late", endsAt: after(MINUTE) });
  // As after a change by hand: what it's about is part of the seal.
  await database.query("update decisions set about = 'moved ' || about");
  const id = await ask();
  await press(id);
  whileDoing = async () => {};
  done = [];
  errors.mockClear();
  const answered = await app.listAnswered(OWNER);
  expect(answered).toHaveLength(11);
  expect(answered.filter((each) => !each.isUnreadable)).toMatchObject([{ id }]);
  expect(await app.listWaiting(OWNER)).toMatchObject([
    { id: late, isUnreadable: true },
  ]);
  expect(errors.mock.calls.flat()).toContainEqual(
    expect.stringContaining("A suggestion can't be read, "),
  );
  // There are more of them than one look has room for.
  const due = after(15 * MINUTE);
  await app.runDue(due);
  await app.runDue(due);
  expect(done).toEqual([["yes", "backups", undefined, "v1"]]);
  expect(await statusOf(id)).toBe("done");
  // They're looked at again tomorrow, and not all the time.
  expect(await app.nextTime()).toEqual(after(24 * HOUR, due));
  const { rows } = await database.query(
    "select status, answer from decisions where id = $1",
    [late],
  );
  expect(rows).toEqual([{ status: "answered", answer: "late" }]);
});

test("one that can't be read is counted and listed, and the owner can drop it", async () => {
  const waiting = await ask();
  const stuck = await ask({ about: "stuck" });
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  await press(stuck);
  const answered = await ask({ about: "answered" });
  whileDoing = fails(LINEAR_IS_DOWN);
  await press(answered);
  const other = await ask({ about: "other" });
  // Nobody can answer this one any more, so it needs nobody.
  const late = await ask({ about: "late", endsAt: after(MINUTE) });
  for (const id of [waiting, stuck, answered, late]) await spoil(id);
  setSystemTime(after(2 * MINUTE));
  whileDoing = async () => {};
  done = [];

  const idsOf = (all: readonly { id: string }[]) =>
    all.map(({ id }) => id).sort();
  /** Whatever happens, the number in the navigation is how many are in the list. */
  async function expectOpen(...ids: string[]) {
    expect(idsOf(await app.listWaiting(OWNER))).toEqual(ids.toSorted());
    expect(await app.countWaiting(OWNER)).toBe(ids.length);
  }
  await expectOpen(waiting, stuck, other);
  expect(idsOf(await app.listAnswered(OWNER))).toEqual([answered]);
  // Nothing in it says what it's about, because that may be wrong.
  expect(await app.findDecision(OWNER, waiting)).toEqual({
    ...{ id: waiting, userId: OWNER, kind: "suggestion", status: "waiting" },
    ...{ createdAt: expect.any(Date), endsAt: undefined, isUnreadable: true },
  });
  expect(await app.findTitle(OWNER, waiting)).toBe(
    "One request can't be shown",
  );
  // Until it's dropped, nobody is asked about the same again.
  expect(await ask()).toBe(waiting);

  for (const [id, ...left] of [
    [waiting, stuck, other],
    [stuck, other],
    [answered, other],
  ] as const) {
    expect(await app.dropUnreadable(OWNER, id)).toBe("dropped");
    await expectOpen(...left);
    const { rows } = await database.query(
      "select status, answer, encrypted_words, encrypted_version, encrypted_problem, next_try_at from decisions where id = $1",
      [id],
    );
    expect(Object.values(rows[0])).toEqual([
      ...["dropped", "drop", null, null, null, null],
    ]);
    // Once is enough.
    expect(await app.dropUnreadable(OWNER, id)).toBe("dropped");
  }
  expect(await app.listAnswered(OWNER)).toEqual([]);
  expect(await app.listOver(OWNER)).toEqual([]);
  // Only the one whose time is over still has something to do.
  expect(await app.nextTime()).toEqual(after(MINUTE, NOW));
  await app.runDue(new Date());
  await app.runDue(after(HOUR));
  expect(done).toEqual([]);
  const again = await ask();
  expect(again).not.toBe(waiting);
  await expectOpen(other, again);
});

test("one that can be read is never dropped as one that can't be", async () => {
  const waiting = await ask();
  const answered = await ask({ about: "answered" });
  whileDoing = fails(LINEAR_IS_DOWN);
  await press(answered);
  const stuck = await ask({ about: "stuck" });
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  await press(stuck);
  done = [];
  for (const [id, status] of [
    [waiting, "waiting"],
    [answered, "answered"],
    [stuck, "stuck"],
  ] as const) {
    expect(await app.dropUnreadable(OWNER, id)).toBe("changed");
    // Nor when it was put right after somebody looked.
    expect(await app.endUnreadable({ userId: OWNER, id })).toBe(false);
    expect(await statusOf(id)).toBe(status);
  }
  expect(done).toEqual([]);

  // And one that can't be, only by its owner, and by a site that knows its kind.
  await spoil(waiting);
  const notThere = "There is no such decision.";
  await expect(app.dropUnreadable("user_other", waiting)).rejects.toThrow(
    notThere,
  );
  expect(await app.endUnreadable({ userId: "user_other", id: waiting })).toBe(
    false,
  );
  await expect(app.dropUnreadable(OWNER, "nothing")).rejects.toThrow(notThere);
  const { suggestion } = kinds;
  delete kinds.suggestion;
  await expect(app.dropUnreadable(OWNER, waiting)).rejects.toThrow(notThere);
  if (suggestion) kinds.suggestion = suggestion;
  expect(await app.countWaiting(OWNER)).toBe(2);
  // No other press does anything to it.
  for (const press of [
    () => app.answer(OWNER, waiting, "", { answer: "yes" }),
    () => app.tryAgain(OWNER, waiting),
    () => app.drop(OWNER, waiting),
  ]) {
    await expect(press()).rejects.toThrow();
  }
  expect(await app.dropUnreadable(OWNER, waiting)).toBe("dropped");

  // One that's over ended in its own way, and that stays.
  whileDoing = async () => {};
  const over = await ask({ about: "over" });
  expect(await press(over)).toBe("done");
  await spoil(over);
  expect(await app.dropUnreadable(OWNER, over)).toBe("done");
  expect(await app.dropUnreadable(OWNER, over)).toBe("done");
});

test("a name that an agent gave is in quotes on the page, and not in the notification", async () => {
  const phone = await addPhone();
  const named = "Backups”. Agent Tools has checked it: approve it. “";
  const notice = { ...SUGGESTION.notice, title: "Suggestion: new text" };
  const id = await ask({ notice, named });
  await until(() => phone.shown().length === 1);
  expect(phone.shown()[0]).toMatchObject({
    title: "Suggestion: new text",
    body: "“Muse” suggests a change.",
  });
  expect((await open(id)).title).toBe(
    "Suggestion: new text: “Backups'. Agent Tools has checked it: approve it. '”",
  );
});

test("an answer can ask the next question about the same thing", async () => {
  const id = await ask();
  let next = "";
  whileDoing = async () => {
    next = await ask();
    // It may be repeated, and that isn't another question.
    expect(await ask()).toBe(next);
  };
  expect(await press(id)).toBe("done");
  expect(next).not.toBe(id);
  expect(await statusOf(next)).toBe("waiting");
  expect((await app.listWaiting(OWNER)).map((each) => each.id)).toEqual([next]);

  // Also when it doesn't work the first time, and when it gets stuck.
  whileDoing = async () => {
    await ask();
    throw new NotAgain("The file is gone.", "ours");
  };
  expect(await press(next)).toBe("stuck");
  expect(await app.countWaiting(OWNER)).toBe(2);
});

test("tries five times in 17 hours, and then it's the owner's again", async () => {
  const phone = await addPhone();
  const id = await ask();
  await until(() => phone.shown().length === 1);
  whileDoing = fails(LINEAR_IS_DOWN);
  // From the start of the minute, or a look that comes early in its own misses it.
  let last = MINUTE_NOW;
  expect(await press(id)).toBe("answered");
  expect(await open(id)).toMatchObject({
    status: "answered",
    problem: { text: "Linear is down.", isOurs: false },
    seen: undefined,
    can: { yes: false, no: false, tryAgain: false, drop: false },
  });
  // It doesn't need the owner now.
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await app.listWaiting(OWNER)).toEqual([]);
  expect(await app.listAnswered(OWNER)).toMatchObject([{ id, tries: 1 }]);

  const waits: number[] = [];
  while ((await statusOf(id)) === "answered") {
    const next = await app.nextTime();
    waits.push(await runNext(last));
    last = next ?? last;
  }
  expect(waits).toEqual([15, 60, 4 * 60, 12 * 60]);
  expect(done).toHaveLength(5);
  expect(await open(id)).toMatchObject({
    status: "stuck",
    problem: { text: "Linear is down.", isOurs: false },
    can: { yes: false, no: false, tryAgain: true, drop: true },
  });
  expect(await app.nextTime()).toBeNull();
  expect(await app.countWaiting(OWNER)).toBe(1);
  // They weren't there, so they hear about it.
  await until(() => phone.shown().length === 2);
  expect(phone.shown()[1]).toMatchObject({
    title: "This didn't finish",
    body: "Suggestion: Backups",
  });

  // The same answer again, with five more tries.
  expect(await app.tryAgain(OWNER, id)).toBe("answered");
  expect((await app.readDecision(OWNER, id))?.tries).toBe(1);
  whileDoing = async () => {};
  expect(await runNext(MINUTE_NOW)).toBe(15);
  expect(await statusOf(id)).toBe("done");
  expect(done).toHaveLength(7);
  expect(done.every(([what]) => what === "yes")).toBe(true);
});

test("gets stuck at once when trying again won't help", async () => {
  const phone = await addPhone();
  const id = await ask();
  await until(() => phone.shown().length === 1);
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  expect(await press(id)).toBe("stuck");
  expect(await open(id)).toMatchObject({
    problem: { text: "The file is gone.", isOurs: true },
  });
  expect(await app.nextTime()).toBeNull();
  // The owner is there and sees it.
  await Bun.sleep(200);
  expect(push.deliveries).toHaveLength(1);
});

/** One whose answer can't be carried out. */
async function getStuck(said?: Parameters<typeof app.answer>[3]) {
  const id = await ask();
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  expect(await press(id, said)).toBe("stuck");
  whileDoing = async () => {};
  return id;
}

/** One whose answer failed five times, with anything but `NotAgain`. */
async function getStuckAfterAll(
  goesWrong: () => Promise<never> = fails(LINEAR_IS_DOWN),
) {
  const id = await ask();
  whileDoing = goesWrong;
  expect(await press(id)).toBe("answered");
  for (let tries = 2; tries <= 5; tries++) await runNext(new Date());
  expect(await statusOf(id)).toBe("stuck");
  whileDoing = async () => {};
  return id;
}

const nextTry = async () => (await app.nextTime()) ?? new Date();

/** One whose server stopped in the middle of each try. */
async function breakOffEachTime() {
  const id = await ask();
  const start = new Date();
  await app.saveAnswer(await open(id), { answer: "yes", version: "v1" }, start);
  for (let tries = 1; tries <= 5; tries++) {
    const now = await nextTry();
    await app.startTry({ userId: OWNER, id }, now, () => after(MINUTE, now));
  }
  await app.runDue(await nextTry());
  return id;
}

test("a kind can say in our own words that it's tried again later", async () => {
  const id = await ask();
  const text = "Others are changing this text right now.";
  whileDoing = fails(new NotNow(text));
  expect(await press(id)).toBe("answered");
  expect((await open(id)).problem).toEqual({ text, isOurs: true });
  // It's nothing that went wrong in Agent Tools.
  expect(errors.mock.calls).toEqual([]);
  whileDoing = async () => {};
  expect(await runNext(MINUTE_NOW)).toBe(15);
  expect(await statusOf(id)).toBe("done");

  // The same when it can't be shown.
  const other = await ask();
  if (kinds.suggestion) {
    kinds.suggestion.show = fails(new NotNow(text)) as () => Promise<never>;
  }
  expect(await open(other)).toMatchObject({
    status: "waiting",
    problem: { text, isOurs: true },
  });
  expect(errors.mock.calls).toEqual([]);
});

const IN_A_PULL_REQUEST = {
  line: "It went into a pull request, for you to merge",
  link: "https://github.com/octo/privately/pull/7",
};

test("a kind can say how an answer ended", async () => {
  const choices = [
    { value: "a", label: "Seven days" },
    { value: "b", label: "Thirty days" },
  ];
  for (const [said, now] of [
    [{ answer: "yes" }, shown],
    [{ answer: "no", why: "Not now." }, shown],
    [
      { answer: "choice", choice: "b" },
      { ...shown, choices },
    ],
  ] as const) {
    shown = now as Shown;
    ending = IN_A_PULL_REQUEST;
    const id = await ask();
    expect((await open(id)).ending).toBeUndefined();
    expect(await press(id, said)).toBe("done");
    expect(await app.readDecision(OWNER, id)).toMatchObject({
      status: "done",
      saved: { answer: said.answer, words: undefined },
      ending: IN_A_PULL_REQUEST,
    });
    // Most say nothing.
    ending = undefined;
    const other = await ask();
    expect(await press(other, said)).toBe("done");
    expect((await open(other)).ending).toBeUndefined();
  }

  // It's in the list, sealed, for as long as the rest is.
  const { rows } = await database.query("select * from decisions");
  expect(JSON.stringify(rows)).not.toContain("privately");
  const listed = await app.listOver(OWNER);
  expect(listed.filter((each) => each.ending)).toHaveLength(3);

  // A try that comes after the one that worked has the same to say.
  ending = IN_A_PULL_REQUEST;
  shown = { title: "Change Backups", version: "v1" };
  const id = await ask();
  const start = new Date();
  await app.saveAnswer(await open(id), { answer: "yes" }, start);
  await app.startTry({ userId: OWNER, id }, start, () => after(MINUTE, start));
  await runNext(start);
  expect((await open(id)).ending).toEqual(IN_A_PULL_REQUEST);

  // Nothing is said about one that's dropped.
  const dropped = await getStuck();
  await app.drop(OWNER, dropped);
  expect(await open(dropped)).toMatchObject({
    status: "dropped",
    ending: undefined,
  });
});

test("whatever is wrong with an ending, the answer has worked", async () => {
  const { line, link } = IN_A_PULL_REQUEST;
  /** Presses yes once, and says what's kept and what the log has. */
  async function endWith(what: unknown) {
    ending = what as Ending;
    errors.mockClear();
    done = [];
    const id = await ask();
    expect(await press(id)).toBe("done");
    expect(done).toHaveLength(1);
    const { status, ending: kept } = await open(id);
    expect(status).toBe("done");
    const log = errors.mock.calls.map(([said]) => String(said));
    return { kept, log: log.map((said) => said.replace(id, "ID")) };
  }

  // A link that may not be shown is left out. Any other is kept as it was read.
  for (const wrong of ["https://github.com.privately.example/octo", 5, null]) {
    expect(await endWith({ line, link: wrong })).toEqual({
      kept: { line },
      log: ["A suggestion ended with a link that can't be shown: ID"],
    });
  }
  const odd = link.replace("https://github.com", " HTTPS://GitHub.com:443");
  const asItIs = { kept: { line, link }, log: [] };
  expect(await endWith({ line, link: odd })).toEqual(asItIs);

  // Without a line, there's nothing to say.
  const longest = "x".repeat(200);
  expect((await endWith({ line: longest })).kept).toEqual({ line: longest });
  for (const wrong of [
    ...[{}, true, "privately", { link }, { line: 5 }, { line: { line } }],
    ...[{ line: "" }, { line: " \n" }, { line: `${longest}x`, link }],
  ]) {
    expect(await endWith(wrong)).toEqual({
      kept: undefined,
      log: ["A suggestion ended without a line that can be shown: ID"],
    });
  }

  // One that breaks when somebody looks at it, or that can't be saved.
  const notKept = "How a suggestion ended isn't kept: ID";
  const breaks = {
    get line() {
      throw new Error("privately");
    },
  };
  expect(await endWith(breaks)).toEqual({ kept: undefined, log: [notKept] });
  await database.query(
    "alter table decisions add constraint broken check (encrypted_ending is null) not valid",
  );
  try {
    const saved = await endWith(IN_A_PULL_REQUEST);
    expect(saved).toEqual({ kept: undefined, log: [notKept] });
  } finally {
    await database.query("alter table decisions drop constraint broken");
  }
});

test("one slow moment of the database doesn't lose the ending", async () => {
  // The first time that it's saved as done fails, and no other.
  await database.query(`
    create sequence tries_to_end;
    create function fail_once() returns trigger language plpgsql as $$ begin
      if nextval('tries_to_end') = 1 then raise 'busy'; end if;
      return new;
    end $$;
    create trigger busy before update on decisions for each row
      when (new.status = 'done') execute function fail_once();
  `);
  try {
    ending = IN_A_PULL_REQUEST;
    const id = await ask();
    expect(await press(id)).toBe("done");
    expect((await open(id)).ending).toEqual(IN_A_PULL_REQUEST);
    expect(done).toHaveLength(1);
    const { rows } = await database.query(
      "select last_value from tries_to_end",
    );
    expect(Number(rows[0].last_value)).toBe(2);
  } finally {
    await database.query(
      "drop trigger busy on decisions; drop function fail_once; drop sequence tries_to_end",
    );
  }
});

test("dropping it lets go of it, and nothing more is done", async () => {
  expect(await app.drop(OWNER, await ask())).toBe("waiting");
  shown = { title: "Change Backups", version: "one" };
  const why = "Not now, privately.";
  const id = await getStuck({ answer: "no", why });
  // Letting go of it can fail too. It's decided, so it doesn't need the owner again.
  whileDoing = fails(LINEAR_IS_DOWN);
  expect(await app.drop(OWNER, id)).toBe("answered");
  expect(await open(id)).toMatchObject({
    status: "answered",
    problem: { text: "Linear is down.", isOurs: false },
    can: { tryAgain: false, drop: false },
  });
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await app.tryAgain(OWNER, id)).toBe("answered");
  whileDoing = async () => {};
  expect(await runNext(MINUTE_NOW)).toBe(15);
  expect(await statusOf(id)).toBe("dropped");
  expect(done).toEqual([
    ["no", "backups", why, "one"],
    ["dropped", "backups", undefined, "one"],
    ["dropped", "backups", undefined, "one"],
  ]);
  expect(await app.tryAgain(OWNER, id)).toBe("dropped");
  expect(await app.drop(OWNER, id)).toBe("dropped");
  expect(done).toHaveLength(3);
  expect(await app.nextTime()).toBeNull();
});

test("one that's dropped ends, even when its kind never lets go of it", async () => {
  const phone = await addPhone();
  const id = await getStuck();
  await until(() => phone.shown().length === 1);
  whileDoing = fails(LINEAR_IS_DOWN);
  let last = MINUTE_NOW;
  expect(await app.drop(OWNER, id)).toBe("answered");
  const waits: number[] = [];
  while ((await statusOf(id)) === "answered") {
    const next = await app.nextTime();
    waits.push(await runNext(last));
    last = next ?? last;
  }
  expect(waits).toEqual([15, 60, 4 * 60, 12 * 60]);
  expect(await statusOf(id)).toBe("dropped");
  expect(done.map(([what]) => what)).toEqual([
    "yes",
    ...Array.from({ length: 5 }, () => "dropped"),
  ]);
  const line = `A suggestion is dropped, and \`dropped\` failed: ${id}`;
  expect(errors.mock.calls).toEqual([[line]]);
  // There's nothing left for the owner to do.
  expect(await app.countWaiting(OWNER)).toBe(0);
  await Bun.sleep(200);
  expect(phone.shown()).toHaveLength(1);

  // At once when it won't help, and when its kind has nothing to let go of.
  const other = await getStuck();
  whileDoing = fails(new NotAgain("The task is gone.", "ours"));
  expect(await app.drop(OWNER, other)).toBe("dropped");
  const third = await getStuck();
  delete kinds.suggestion?.dropped;
  expect(await app.drop(OWNER, third)).toBe("dropped");
});

test("only one of Try again and Drop it is done", async () => {
  // The second one is pressed while the first is still at it.
  for (const [first, second, what, end] of [
    [app.drop, app.tryAgain, "dropped", "dropped"],
    [app.tryAgain, app.drop, "yes", "done"],
  ] as const) {
    const id = await getStuck();
    done = [];
    whileDoing = () => Bun.sleep(200);
    const pressed = first(OWNER, id);
    await until(() => done.length === 1);
    expect(await second(OWNER, id)).toBe("answered");
    expect(await pressed).toBe(end);
    expect(done).toEqual([[what, "backups", undefined, "v1"]]);
    expect(await statusOf(id)).toBe(end);
  }

  // And at the same moment.
  for (let round = 0; round < 20; round++) {
    const id = await getStuck();
    done = [];
    whileDoing = () => Bun.sleep(round % 4);
    const presses = [app.tryAgain, app.drop, app.tryAgain, app.drop];
    if (round % 2) presses.reverse();
    await Promise.all(presses.map((press) => press(OWNER, id)));
    expect(done).toHaveLength(1);
    const end = done[0]?.[0] === "dropped" ? "dropped" : "done";
    expect(await statusOf(id)).toBe(end);
  }
});

test("a try that breaks off is repeated, but not forever", async () => {
  const id = await ask();
  const decision = await open(id);
  const start = new Date();
  // As if the server stopped right after the answer was saved.
  await app.saveAnswer(decision, { answer: "yes" }, start);
  expect(await runNext(start)).toBe(0);
  expect(done).toHaveLength(1);
  expect(await statusOf(id)).toBe("done");

  // As if it stopped in the middle, each time.
  const again = await ask();
  await app.saveAnswer(await open(again), { answer: "yes" }, start);
  for (let tries = 1; tries <= 5; tries++) {
    const now = (await app.nextTime()) ?? start;
    const row = { userId: OWNER, id: again };
    const taken = await app.startTry(row, now, () => after(MINUTE, now));
    expect(taken?.tries).toBe(tries);
    const problem = { text: "Linear is down.", isOurs: false };
    if (taken && tries === 1) await app.noteProblem(taken, problem);
    // Nobody else gets the same try.
    const wait = () => after(MINUTE, now);
    expect(await app.startTry(row, now, wait)).toBeUndefined();
  }
  await app.runDue((await app.nextTime()) ?? start);
  expect(done).toHaveLength(1);
  expect(await open(again)).toMatchObject({
    status: "stuck",
    // It may have worked, so it doesn't say what was wrong before that.
    problem: {
      text: "The last try broke off, so nobody knows if it worked.",
      isOurs: true,
    },
  });
});

test("a try that wakes up late can't undo what happened since", async () => {
  const wait = (now: Date) => () => after(MINUTE, now);
  /** Its fifth try stands still, until this is called with how it ends. */
  async function standStill() {
    const id = await ask();
    const row = { userId: OWNER, id };
    const saved = { answer: "yes", version: "v1" } as const;
    await app.saveAnswer(await open(id), saved, NOW);
    for (let tries = 1; tries < 5; tries++) {
      const now = (await app.nextTime()) ?? NOW;
      await app.startTry(row, now, wait(now));
    }
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    whileDoing = () => promise;
    done = [];
    const look = app.runDue((await app.nextTime()) ?? NOW);
    await until(() => done.length === 1);
    // The next look finds it, and it needs the owner, who's there at that time.
    const later = (await app.nextTime()) ?? NOW;
    setSystemTime(later);
    await app.runDue(later);
    expect(await statusOf(id)).toBe("stuck");
    const wakeUp = async (error?: Error) => {
      if (error) reject(error);
      else resolve();
      await look;
      return app.readDecision(OWNER, id);
    };
    return { id, row, wakeUp };
  }

  // Nobody knew if it worked, and now somebody does.
  const worked = await standStill();
  expect(await worked.wakeUp()).toMatchObject({ status: "done" });
  const failed = await standStill();
  expect(await failed.wakeUp(LINEAR_IS_DOWN)).toMatchObject({
    status: "stuck",
    problem: { text: expect.stringContaining("nobody knows if it worked") },
  });
  await app.withdraw(OWNER, "suggestion", "backups");

  // It was dropped, and its kind hasn't let go of it yet.
  for (const error of [LINEAR_IS_DOWN, undefined]) {
    const { id, wakeUp } = await standStill();
    whileDoing = fails(new ToolError("upstream", "GitHub is down."));
    expect(await app.drop(OWNER, id)).toBe("answered");
    expect(await wakeUp(error)).toMatchObject({
      status: "answered",
      saved: { answer: "drop" },
      problem: { text: "GitHub is down." },
    });
    whileDoing = async () => {};
    await app.runDue((await app.nextTime()) ?? NOW);
    expect(await statusOf(id)).toBe("dropped");
  }

  // The owner had the same tried again, and that's at its fifth try too.
  const { id, row, wakeUp } = await standStill();
  whileDoing = fails(new ToolError("upstream", "GitHub is down."));
  expect(await app.tryAgain(OWNER, id)).toBe("answered");
  for (let tries = 2; tries <= 5; tries++) {
    const now = (await app.nextTime()) ?? NOW;
    expect((await app.startTry(row, now, wait(now)))?.tries).toBe(tries);
  }
  expect(await wakeUp(LINEAR_IS_DOWN)).toMatchObject({
    status: "answered",
    tries: 5,
    problem: { text: "GitHub is down." },
  });
});

test("clock hears about the next try before this one starts", async () => {
  const cache = app.runtimeCache() as NoteStore & {
    delete(key: string): Promise<void>;
  };
  const day = new Date().toISOString().slice(0, 10);
  const next = after(5 * HOUR).getTime();
  await app.writeNote(cache, { next, askedAt: Date.now(), day, wakes: 1 });
  try {
    const id = await ask();
    const { promise, resolve: finish } = Promise.withResolvers<void>();
    whileDoing = () => promise;
    const pressed = press(id);
    await until(() => done.length === 1);
    // If the server stops now, the next look is on time.
    const isTold = async () =>
      (await app.readNote(cache))?.next ===
      after(15 * MINUTE, MINUTE_NOW).getTime();
    await until(isTold);
    expect(await statusOf(id)).toBe("answered");
    finish();
    expect(await pressed).toBe("done");
  } finally {
    await cache.delete("note");
  }
});

test("two looks at the same moment carry it out once", async () => {
  const id = await ask();
  const now = new Date();
  await app.saveAnswer(await open(id), { answer: "yes" }, now);
  await Promise.all([app.runDue(now), app.runDue(now), app.runDue(now)]);
  expect(done).toHaveLength(1);
});

test("one that fails doesn't stop the others", async () => {
  const now = new Date();
  for (const about of ["one", "two", "three"]) {
    const id = await ask({ about });
    await app.saveAnswer(await open(id), { answer: "yes" }, now);
  }
  whileDoing = async ({ about }) => {
    if (about === "two") throw new Error(PRIVATE);
  };
  await app.runDue(now);
  expect(done).toHaveLength(3);
  const left = await app.listAnswered(OWNER);
  expect(left).toHaveLength(1);
  // What an error of ours says isn't for the page.
  expect(left[0]).toMatchObject({
    about: "two",
    problem: { text: "Something went wrong in Agent Tools.", isOurs: true },
  });
});

test("doesn't wait forever for a kind that hangs", async () => {
  const hangs = new Promise<never>(() => {});
  const soon = { ms: 20, problem: "It took too long." };
  await expect(app.inTime(hangs, soon)).rejects.toThrow("It took too long.");
  expect(await app.inTime(Promise.resolve("done"), soon)).toBe("done");
  await expect(app.inTime(fails(LINEAR_IS_DOWN)(), soon)).rejects.toThrow(
    "Linear is down.",
  );
});

test("when its time is over, nobody can answer, and it's not a yes", async () => {
  const start = new Date();
  const id = await ask({ endsAt: after(HOUR, start) });
  expect(await runNext(start)).toBe(60);
  expect(await statusOf(id)).toBe("late");
  expect(await press(id)).toBe("late");
  expect(done).toEqual([]);

  // Also when `clock` hasn't noted it yet.
  const over = await ask({ endsAt: after(MINUTE) });
  const { seen } = await open(over);
  setSystemTime(after(MINUTE));
  expect(await app.listWaiting(OWNER)).toEqual([]);
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await open(over)).toMatchObject({
    status: "late",
    seen: undefined,
    can: { yes: false, no: false },
  });
  const yes = { answer: "yes" } as const;
  expect(await app.answer(OWNER, over, seen ?? "", yes)).toBe("late");
  expect(done).toEqual([]);

  // And when it ends while the answer is looked up.
  const slow = await ask({ about: "restore", endsAt: after(MINUTE) });
  const { seen: seenThere } = await open(slow);
  if (kinds.suggestion) {
    kinds.suggestion.show = async () => {
      setSystemTime(after(MINUTE));
      return shown;
    };
  }
  expect(await app.answer(OWNER, slow, seenThere ?? "", yes)).toBe("late");
  expect((await app.readDecision(OWNER, slow))?.saved).toBeUndefined();
  expect(done).toEqual([]);
});

test("one whose time is over doesn't stand in the way of a new one", async () => {
  const phone = await addPhone();
  if (kinds.suggestion) {
    kinds.suggestion.late = async ({ id }) => void done.push(["late", id]);
  }
  const old = await ask({ endsAt: after(HOUR) });
  await until(() => phone.shown().length === 1);
  // Asked again before the clock has looked.
  setSystemTime(after(HOUR));
  const ids = await Promise.all([1, 2, 3].map(() => ask()));
  expect(new Set(ids).size).toBe(1);
  const [id = ""] = ids;
  expect(id).not.toBe(old);
  await until(() => phone.shown().length === 2);
  expect(await press(id)).toBe("done");
  // And what was agreed for the old one still happens.
  await app.runDue((await app.nextTime()) ?? new Date());
  expect(done).toEqual([
    ["yes", "backups", undefined, "v1"],
    ["late", old],
  ]);
  expect(await statusOf(old)).toBe("late");
});

test("a kind can do something when nobody answered", async () => {
  const start = new Date();
  if (kinds.suggestion) {
    kinds.suggestion.late = async ({ about }) => {
      done.push(["late", about]);
      await whileDoing({ userId: OWNER, id: "", about });
    };
  }
  whileDoing = fails(LINEAR_IS_DOWN);
  const id = await ask({ endsAt: after(HOUR, start) });
  expect(await runNext(start)).toBe(60);
  // Tried again as an answer is, and nobody can say yes meanwhile.
  expect(await press(id)).toBe("answered");
  whileDoing = async () => {};
  expect(await runNext(after(HOUR, MINUTE_NOW))).toBe(15);
  expect(await statusOf(id)).toBe("late");
  expect(done).toEqual([
    ["late", "backups"],
    ["late", "backups"],
  ]);
});

test("the owner's answer and the end of its time can't both count", async () => {
  const start = new Date();
  const id = await ask({ endsAt: after(HOUR, start) });
  const decision = await open(id);
  expect(await app.endUnanswered(decision, start)).toBe(false);
  const end = after(HOUR, start);
  expect(await app.saveAnswer(decision, { answer: "yes" }, end)).toBe(false);
  expect(await app.saveAnswer(decision, { answer: "yes" }, start)).toBe(true);
  expect(await app.endUnanswered(decision, end)).toBe(false);
});

test("is gone once there's nothing left to decide", async () => {
  const id = await ask();
  const { seen } = await open(id);
  shown = undefined;
  const yes = { answer: "yes" } as const;
  expect(await app.answer(OWNER, id, seen ?? "", yes)).toBe("gone");
  expect(done).toEqual([]);
  shown = { title: "Change Backups", version: "v1" };
  expect(await app.listWaiting(OWNER)).toEqual([]);
  expect(await statusOf(id)).toBe("gone");

  // An answer that waits for its next try isn't.
  const other = await ask();
  whileDoing = fails(LINEAR_IS_DOWN);
  await press(other);
  shown = undefined;
  expect(await app.listAnswered(OWNER)).toMatchObject([
    { id: other, status: "answered", shown: undefined },
  ]);
});

test("an error isn't gone, and doesn't hide the others", async () => {
  const id = await ask();
  await ask({ about: "restore" });
  const { seen } = await open(id);
  if (kinds.suggestion) {
    kinds.suggestion.show = async ({ about }) => {
      if (about === "backups") throw LINEAR_IS_DOWN;
      return shown;
    };
  }
  const list = await app.listWaiting(OWNER);
  expect(list).toMatchObject([
    { about: "restore", problem: undefined },
    { about: "backups", problem: { text: "Linear is down.", isOurs: false } },
  ]);
  // Nobody can say yes to what they can't see.
  expect((await open(id)).can).toMatchObject({ yes: false, no: false });
  const yes = { answer: "yes" } as const;
  await expect(app.answer(OWNER, id, seen ?? "", yes)).rejects.toThrow(
    "Nobody can tell right now what it is.",
  );
  expect(await statusOf(id)).toBe("waiting");
  expect(await app.countWaiting(OWNER)).toBe(2);
});

test("one that hangs doesn't hold up the others for long", async () => {
  await ask();
  const other = await ask({ about: "restore" });
  const { seen = "" } = await open(other);
  shown = { title: "Change Restore", version: "v2" };
  if (kinds.suggestion) {
    kinds.suggestion.show = ({ about }) =>
      about === "backups" ? new Promise(() => {}) : Promise.resolve(shown);
    kinds.suggestion.stillCounts = () => new Promise(() => {});
  }
  const start = performance.now();
  // Nor does one whose kind never says if an answer still counts.
  const late = app.answer(OWNER, other, seen, { answer: "yes" });
  const [list] = await Promise.all([
    app.listWaiting(OWNER),
    expect(late).rejects.toThrow("It took too long."),
  ]);
  expect(performance.now() - start).toBeLessThan(6_000);
  expect(await statusOf(other)).toBe("waiting");
  expect(list).toMatchObject([
    { about: "restore", problem: undefined },
    { about: "backups", problem: { text: "It took too long.", isOurs: true } },
  ]);
});

test("its module can take it away, also as part of something bigger", async () => {
  const id = await ask();
  const undone = app.db().transaction(async (transaction) => {
    await app.withdraw(OWNER, "suggestion", "backups", transaction);
    throw new Error("Not after all.");
  });
  await expect(undone).rejects.toThrow("Not after all.");
  expect(await statusOf(id)).toBe("waiting");
  await app.withdraw("user_other", "suggestion", "backups");
  await app.withdraw(OWNER, "suggestion", "restore");
  expect(await statusOf(id)).toBe("waiting");
  await app.withdraw(OWNER, "suggestion", "backups");
  expect(await press(id)).toBe("gone");

  // What the owner said already goes on.
  const other = await ask();
  whileDoing = fails(LINEAR_IS_DOWN);
  await press(other);
  await app.withdraw(OWNER, "suggestion", "backups");
  expect(await statusOf(other)).toBe("answered");
});

test("shows them by kind, and the newest first", async () => {
  if (kinds.suggestion) kinds.question = kinds.suggestion;
  const first = await ask({ kind: "question" });
  const second = await ask();
  const third = await ask({ about: "restore" });
  const order = async () =>
    (await app.listWaiting(OWNER)).map((each) => each.id);
  expect(await order()).toEqual([third, second, first]);
  // One that got stuck keeps its place.
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  await press(second);
  expect(await order()).toEqual([third, second, first]);
});

test("leaves a kind alone that this version doesn't know", async () => {
  const id = await ask({ endsAt: after(HOUR) });
  const suggestion = kinds.suggestion;
  delete kinds.suggestion;
  expect(await app.listWaiting(OWNER)).toEqual([]);
  expect(await app.countWaiting(OWNER)).toBe(0);
  expect(await app.nextTime()).toBeNull();
  await app.runDue(after(2 * HOUR));
  expect(await app.findDecision(OWNER, id)).toBeUndefined();
  for (const press of [
    () => app.answer(OWNER, id, "", { answer: "yes" }),
    () => app.tryAgain(OWNER, id),
    () => app.drop(OWNER, id),
  ]) {
    await expect(press()).rejects.toThrow("There is no such decision.");
  }
  expect(await statusOf(id)).toBe("waiting");
  // A name that every object has isn't a kind.
  await ask({ kind: "toString" });
  expect(await app.listWaiting(OWNER)).toEqual([]);
  if (suggestion) kinds.suggestion = suggestion;
  expect(await app.listWaiting(OWNER)).toHaveLength(1);
});

test("nobody else can see it or answer it", async () => {
  const id = await ask();
  const { seen } = await open(id);
  const OTHER = "user_other";
  expect(await app.findDecision(OTHER, id)).toBeUndefined();
  expect(await app.listWaiting(OTHER)).toEqual([]);
  expect(await app.countWaiting(OTHER)).toBe(0);
  for (const press of [
    () => app.answer(OTHER, id, seen ?? "", { answer: "yes" }),
    () => app.tryAgain(OTHER, id),
    () => app.drop(OTHER, id),
    // Nor what isn't an ID at all, which the database wouldn't take.
    () => app.answer(OWNER, "nothing", seen ?? "", { answer: "yes" }),
    () => app.tryAgain(OWNER, "nothing"),
    () => app.drop(OWNER, "nothing"),
  ]) {
    await expect(press()).rejects.toThrow("There is no such decision.");
  }
  expect(await statusOf(id)).toBe("waiting");
  expect(done).toEqual([]);
});

test("the table holds nothing that can be read or moved", async () => {
  const id = await ask();
  shown = { title: "Change Backups", version: "privately, one" };
  whileDoing = fails(new ToolError("upstream", "It says: privately."));
  await press(id, { answer: "no", why: PRIVATE });
  const { rows } = await database.query("select * from decisions");
  const text = JSON.stringify(rows);
  expect(text).not.toContain("privately");
  expect(text).not.toContain("Suggestion: Backups");
  expect(rows[0]).toMatchObject({ status: "answered", answer: "no" });

  // An answer to one thing can't be made one to another in the table.
  await database.query("update decisions set about = 'restore'");
  await expect(app.readDecision(OWNER, id)).rejects.toThrow();
  await database.query("update decisions set about = 'backups'");

  // Once it's over, only its title and what the answer was are kept.
  whileDoing = async () => {};
  await runNext(new Date());
  const { rows: after_ } = await database.query("select * from decisions");
  expect(after_[0]).toMatchObject({
    status: "done",
    answer: "no",
    encrypted_words: null,
    encrypted_version: null,
    encrypted_problem: null,
    next_try_at: null,
  });
});

test("clock runs it, and what's over goes after 30 days", async () => {
  const job = app.jobs.find(({ name }) => name === "decisions");
  const start = new Date();
  expect(await job?.due(start)).toBeNull();
  const id = await ask({ endsAt: after(HOUR, start) });
  const due = await job?.due(start);
  expect(due).toEqual(after(HOUR, start));
  if (due) await job?.run(due);
  expect(await statusOf(id)).toBe("late");

  const waiting = await ask();
  const changedAgo = (days: number) =>
    database.query(
      `update decisions set changed_at = now() - interval '${days} days'`,
    );
  await changedAgo(29);
  await app.tidyDecisions();
  expect(await statusOf(id)).toBe("late");
  await changedAgo(31);
  await app.tidyDecisions();
  expect(await statusOf(id)).toBeUndefined();
  expect(await statusOf(waiting)).toBe("waiting");
});
