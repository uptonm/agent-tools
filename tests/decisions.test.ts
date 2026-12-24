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
  type NewDecision,
  NotAgain,
  type Shown,
} from "../apps/mcp/decisions/kind";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { reroutePush } from "./fake-push";
import { makePushKeys, startFakePush } from "./fake-push-server";
import { filesIn, importsOf, nameOf, readFrom } from "./imports";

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
  shown = { title: "Change Backups", words: PRIVATE };
  whileDoing = async () => {};
  for (const name of Object.keys(kinds)) delete kinds[name];
  const does =
    (what: string) =>
    async (asked: Asked, words?: string): Promise<void> => {
      done.push([what, asked.about, words, asked.version]);
      await whileDoing(asked);
    };
  kinds.suggestion = {
    show: async () => shown,
    yes: does("yes"),
    no: does("no"),
    choose: does("choose"),
    dropped: does("dropped"),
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
  return decision;
}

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
    navigate: `https://tools.example.com/approvals/${id}`,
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
  expect(done).toEqual([["yes", "backups", undefined, undefined]]);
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
    ["no", "backups", why, undefined],
    ["no", "backups", undefined, undefined],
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
  expect(done).toEqual([["choose", "backups", "b", undefined]]);

  // A kind can leave an answer out.
  shown = { title: "Read this" };
  delete kinds.suggestion?.no;
  const other = await ask();
  expect((await open(other)).can).toMatchObject({ yes: true, no: false });
  await expect(press(other, { answer: "no" })).rejects.toThrow(NOT_ONE);
});

test("an answer only counts for exactly what the owner saw", async () => {
  const id = await ask();
  const before = (await open(id)).seen ?? "";
  shown = { title: "Change Backups", words: "Delete all backups, privately." };
  const yes = { answer: "yes" } as const;
  expect(await app.answer(OWNER, id, before, yes)).toBe("changed");
  expect(await app.answer(OWNER, id, "", yes)).toBe("changed");
  // What they saw of another one doesn't count either.
  const other = await ask({ about: "restore" });
  const seenThere = (await open(other)).seen ?? "";
  expect(await app.answer(OWNER, id, seenThere, yes)).toBe("changed");
  expect(done).toEqual([]);
  expect(await statusOf(id)).toBe("waiting");
  expect(await press(id)).toBe("done");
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
    throw new NotAgain("The file is gone.");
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
    problem: "Linear is down.",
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
    problem: "Linear is down.",
    can: { yes: false, no: false, tryAgain: true, drop: true },
  });
  expect(await app.nextTime()).toBeNull();
  expect(await app.countWaiting(OWNER)).toBe(1);
  // They weren't there, so they hear about it.
  await until(() => phone.shown().length === 2);
  expect(phone.shown()[1]).toMatchObject({
    title: "Suggestion: Backups",
    body: "This didn't finish. Try again, or drop it.",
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
  whileDoing = fails(new NotAgain("The file is gone."));
  expect(await press(id)).toBe("stuck");
  expect(await open(id)).toMatchObject({ problem: "The file is gone." });
  expect(await app.nextTime()).toBeNull();
  // The owner is there and sees it.
  await Bun.sleep(200);
  expect(push.deliveries).toHaveLength(1);
});

/** One whose answer can't be carried out. */
async function getStuck(said?: Parameters<typeof app.answer>[3]) {
  const id = await ask();
  whileDoing = fails(new NotAgain("The file is gone."));
  expect(await press(id, said)).toBe("stuck");
  whileDoing = async () => {};
  return id;
}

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
    problem: "Linear is down.",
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
  whileDoing = fails(new NotAgain("The task is gone."));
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
    expect(done).toEqual([[what, "backups", undefined, undefined]]);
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
    if (taken && tries === 1) await app.noteProblem(taken, "Linear is down.");
    // Nobody else gets the same try.
    const wait = () => after(MINUTE, now);
    expect(await app.startTry(row, now, wait)).toBeUndefined();
  }
  await app.runDue((await app.nextTime()) ?? start);
  expect(done).toHaveLength(1);
  expect(await open(again)).toMatchObject({
    status: "stuck",
    // It may have worked, so it doesn't say what was wrong before that.
    problem:
      "The last try broke off, so nobody knows if it worked. You can safely try again.",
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
    problem: "Something went wrong in Agent Tools.",
  });
});

test("doesn't wait forever for a kind that hangs", async () => {
  const hangs = new Promise<never>(() => {});
  await expect(app.inTime(hangs, 20)).rejects.toThrow("It took too long.");
  expect(await app.inTime(Promise.resolve("done"), 20)).toBe("done");
  await expect(app.inTime(fails(LINEAR_IS_DOWN)(), 20)).rejects.toThrow(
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
    ["yes", "backups", undefined, undefined],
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
  shown = { title: "Change Backups" };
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
  expect(list.map(({ about, problem }) => [about, problem])).toEqual([
    ["restore", undefined],
    ["backups", "Linear is down."],
  ]);
  // Nobody can say yes to what they can't see.
  expect((await open(id)).can).toMatchObject({ yes: false, no: false });
  const yes = { answer: "yes" } as const;
  expect(await app.answer(OWNER, id, seen ?? "", yes)).toBe("changed");
  expect(await statusOf(id)).toBe("waiting");
  expect(await app.countWaiting(OWNER)).toBe(2);
});

test("one that hangs doesn't hold up the others for long", async () => {
  await ask();
  await ask({ about: "restore" });
  if (kinds.suggestion) {
    kinds.suggestion.show = ({ about }) =>
      about === "backups" ? new Promise(() => {}) : Promise.resolve(shown);
  }
  const start = performance.now();
  const list = await app.listWaiting(OWNER);
  expect(performance.now() - start).toBeLessThan(6_000);
  expect(list.map(({ about, problem }) => [about, problem])).toEqual([
    ["restore", undefined],
    ["backups", "It took too long."],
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
  whileDoing = fails(new NotAgain("The file is gone."));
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

const DECIDE = "decisions/decide";
const PAGES = "app/(modules)/";

/**
 * Every way to an answer that isn't through a page. A page is what the owner
 * opens, or an action that one of its buttons calls, and each of these asks for
 * them. Its other files are parts of it. A route next to it isn't a page.
 */
function waysIn(code: Record<string, string>): string[] {
  const files = new Map(
    Object.entries(code).map(([file, text]) => [
      nameOf(file),
      importsOf(file, text).map(({ to }) => to),
    ]),
  );
  const isPage = ([file, text]: [string, string]) =>
    file.startsWith(PAGES) &&
    !nameOf(file).endsWith("/route") &&
    (/\/(page|layout)\.tsx$/.test(file) || text.startsWith('"use server";'));
  const pages = new Set(
    Object.entries(code)
      .filter(isPage)
      .map(([file]) => nameOf(file)),
  );
  const imported = new Set([...files.values()].flat());
  // What nobody imports is where a request comes in.
  const isPart = (name: string) =>
    name.startsWith(PAGES) && imported.has(name) && !name.endsWith("/route");
  const ways: string[] = [];
  for (const [start, to] of files) {
    if (pages.has(start) || start === DECIDE) continue;
    if (to.includes(DECIDE)) ways.push(`${start} imports it`);
    if (isPart(start)) continue;
    const reached = new Set([start]);
    for (const name of reached) {
      for (const next of files.get(name) ?? []) reached.add(next);
    }
    const page = [...reached].find((name) => pages.has(name));
    if (page) ways.push(`${start} gets to ${page}`);
  }
  return ways;
}

test("no tool can get to an answer, only a page", async () => {
  const site: Record<string, string> = {};
  for (const file of filesIn("apps/mcp")) {
    site[file] = await readFrom("apps/mcp", file);
  }
  expect(Object.keys(site)).toContain(`${DECIDE}.ts`);
  expect(waysIn(site)).toEqual([]);
  // And nobody hands on what saves one. tests/may-import.test.ts says who else gets to the table.
  const saves = Object.keys(site).filter((file) =>
    /\b(saveAnswer|resumeStuck)\b/.test(site[file] ?? ""),
  );
  expect(saves.sort()).toEqual(["db/decisions.ts", `${DECIDE}.ts`]);

  // It does see the ones that there could be.
  const at = (path: string) => `import { answer } from "${path}";`;
  const route = `${PAGES}approvals/export/route.ts`;
  const actions = `${PAGES}approvals/decisions/actions`;
  const added: [file: string, text: string, way: string][] = [
    ["calls/x.ts", at("../decisions/decide"), "calls/x imports it"],
    ["calls/x.ts", at("../decisions/decide.ts"), "calls/x imports it"],
    ["decisions/x.ts", 'export * from "./decide";', "decisions/x imports it"],
    [route, at("../../../../decisions/decide"), `${nameOf(route)} imports it`],
    [
      route,
      `"use server";\n${at("../../../../decisions/decide")}`,
      `${nameOf(route)} imports it`,
    ],
    [
      route,
      'import { sayYes } from "../decisions/actions";',
      `${nameOf(route)} gets to ${actions}`,
    ],
    [
      route,
      'import { OneDecision } from "../decisions/one";',
      `${nameOf(route)} gets to ${actions}`,
    ],
    [
      `${PAGES}approvals/x.tsx`,
      at("../../../decisions/decide"),
      `${PAGES}approvals/x imports it`,
    ],
    [
      "app/api/x/route.ts",
      at("../../../decisions/decide"),
      "app/api/x/route imports it",
    ],
  ];
  for (const [file, text, way] of added) {
    expect(waysIn({ ...site, [file]: text })).toEqual([way]);
  }
});
