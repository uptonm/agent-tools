import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import type { Pool } from "pg";
import type { Followed, Job } from "../apps/mcp/clock/job";
import type { NoteStore } from "../apps/mcp/clock/note";
import { startInProcess } from "./app-in-process";

// What the site does by itself: `clock` looks every 15 minutes, and has to
// leave the database asleep while nothing is due. On a real Postgres, with a
// stand-in for Vercel's cache and a time that the test sets.

let database: Pool;
let stop: () => Promise<void>;
let clock: Awaited<ReturnType<typeof loadClock>>;

/** After the settings are in place. */
async function loadClock() {
  const { look } = await import("../apps/mcp/clock/look");
  const { jobFollows, jobIsDue, somethingIsDue } = await import(
    "../apps/mcp/clock/tell"
  );
  const { daily } = await import("../apps/mcp/clock/daily");
  const { holdJob } = await import("../apps/mcp/db/clock");
  const { jobs } = await import("../apps/mcp/jobs");
  const { runtimeCache } = await import("../apps/mcp/clock/note");
  const route = await import("../apps/mcp/app/api/clock/route");
  const oldRoute = await import("../apps/mcp/app/api/clean-up/route");
  return {
    look,
    jobFollows,
    jobIsDue,
    somethingIsDue,
    daily,
    holdJob,
    jobs,
    runtimeCache,
    route,
    oldRoute,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  clock = await loadClock();
}, 60_000);

afterAll(() => stop?.());

beforeEach(async () => {
  await database.query("delete from jobs");
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** A look that Vercel makes at the start of an hour. */
const NOON = new Date("2026-12-24T12:00:00Z");
/** The start of that day, when both counts start over. */
const MIDNIGHT = new Date("2026-12-24T00:00:00Z");
const after = (ms: number, from = NOON) => new Date(from.getTime() + ms);

/** A cache that keeps what it's given, and counts what's asked of it. */
function cacheThatKeeps() {
  const kept = new Map<string, unknown>();
  const store = {
    reads: 0,
    writes: 0,
    async get(key: string) {
      store.reads++;
      return kept.get(key) ?? null;
    },
    async set(key: string, value: unknown) {
      store.writes++;
      kept.set(key, value);
    },
    forget: () => kept.clear(),
  };
  return store;
}

const cacheThatForgets: NoteStore = {
  get: async () => null,
  set: async () => {},
};

const cacheThatThrows: NoteStore = {
  get: async () => {
    throw new Error("The cache is down.");
  },
  set: async () => {
    throw new Error("The cache is down.");
  },
};

const cacheThatHangs: NoteStore = {
  get: () => new Promise(() => {}),
  set: () => new Promise(() => {}),
};

/** A job that's due at a time the test sets, and counts what `clock` does with it. */
function inventJob(name: string, dueAt: Date | null = null) {
  const job = {
    name,
    dueAt,
    /** Without it, a job is the owner's. */
    isOurs: undefined as boolean | undefined,
    asked: 0,
    runs: [] as Date[],
    failsWith: undefined as Error | undefined,
    /** Held open by a test that wants two looks at once. */
    whileRunning: undefined as (() => Promise<void>) | undefined,
    async due() {
      job.asked++;
      return job.dueAt;
    },
    async run(now: Date) {
      job.runs.push(now);
      await job.whileRunning?.();
      if (job.failsWith) throw job.failsWith;
      // Done, so it's no longer due.
      job.dueAt = null;
    },
  };
  return job satisfies Job;
}

/** One of our own, such as a clean-up. */
function inventOurJob(name: string, dueAt: Date | null = null) {
  const job = inventJob(name, dueAt);
  job.isOurs = true;
  return job;
}

/** A job that's still due after each run, as when there's always more to do. */
function neverDone(job: ReturnType<typeof inventJob>) {
  job.dueAt = new Date(0);
  job.run = async (now) => {
    job.runs.push(now);
  };
  return job;
}

/**
 * A job that follows threads outside, as the one for T3 Code will. `outside` is
 * how they are there, and `saved` what the database knows of them.
 */
function inventFollower(saved: Record<string, string> = {}) {
  const job = {
    ...inventJob("follower"),
    saved,
    outside: { ...saved },
    looks: 0,
    runs: [] as Date[],
    async run(now: Date) {
      job.runs.push(now);
      job.saved = { ...job.outside };
    },
    follows: {
      state: async (): Promise<Followed> =>
        Object.keys(job.saved).length > 0 ? job.saved : null,
      async hasChanged(state: Followed) {
        job.looks++;
        return JSON.stringify(state) !== JSON.stringify(job.outside);
      },
    },
  };
  return job satisfies Job;
}

/** The two counts of the note, as somebody who reads the cache finds them. */
const countsOf = async (store: NoteStore) => {
  const { wakes, ownersWakes } = (await store.get("note")) as {
    wakes: number;
    ownersWakes?: number;
  };
  return { ours: wakes, owners: ownersWakes };
};

/** Looks for a day, where each one that wakes the database dies in this job. */
async function dieAllDay(
  dying: ReturnType<typeof inventJob>,
  jobs: readonly Job[],
  store: NoteStore,
): Promise<number> {
  let reachedTheJob = () => {};
  // As when Vercel stops the function: the look never comes back.
  dying.whileRunning = () => {
    reachedTheJob();
    return new Promise(() => {});
  };
  let woke = 0;
  for (let at = 0; at < 24 * HOUR; at += 15 * MINUTE) {
    const died = new Promise<"died">((resolve) => {
      reachedTheJob = () => resolve("died");
    });
    const now = after(at, MIDNIGHT);
    const came = await Promise.race([clock.look(jobs, now, store), died]);
    if (came !== false) woke++;
  }
  return woke;
}

/** One look every 15 minutes, as Vercel makes them. Says at which ones the database was woken. */
async function lookFor(
  hours: number,
  jobs: readonly Job[],
  store: NoteStore,
  from = NOON,
): Promise<Date[]> {
  const woke: Date[] = [];
  for (let at = 0; at < hours * HOUR; at += 15 * MINUTE) {
    const now = after(at, from);
    if (await clock.look(jobs, now, store)) woke.push(now);
  }
  return woke;
}

test("while nothing is due, a look reads the note and nothing else", async () => {
  const store = cacheThatKeeps();
  const job = inventJob("nothing-to-do");
  expect(await clock.look([job], NOON, store)).toBe(true);
  // Once to see whether it's due, and once for the note, after all have run.
  expect(job.asked).toBe(2);
  // One before the jobs, that counts the wake-up, and one after them.
  expect(store.writes).toBe(2);

  const reads = store.reads;
  for (const minutes of [15, 30, 45, 60, 5 * 60 + 45]) {
    expect(await clock.look([job], after(minutes * MINUTE), store)).toBe(false);
  }
  // One read of the cache each, and the database wasn't asked.
  expect(store.reads - reads).toBe(5);
  expect(store.writes).toBe(2);
  expect(job.asked).toBe(2);
  expect(job.runs).toEqual([]);
});

test("a note counts for 6 hours, so a day with nothing due wakes the database 4 times", async () => {
  const job = inventJob("nothing-to-do");
  const woke = await lookFor(24, [job], cacheThatKeeps());
  expect(woke).toEqual([0, 6, 12, 18].map((hours) => after(hours * HOUR)));
  expect(job.runs).toEqual([]);
});

test("a job runs once when it's due, and not before", async () => {
  const store = cacheThatKeeps();
  const dueAt = after(40 * MINUTE);
  const job = inventJob("in-40-minutes", dueAt);
  const woke = await lookFor(3, [job], store);
  // The first look asks, and the next one after it's due runs it.
  expect(woke).toEqual([NOON, after(45 * MINUTE)]);
  expect(job.runs).toEqual([after(45 * MINUTE)]);
});

test("a job that fails doesn't stop the others, and is tried again an hour later", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const first = inventJob("first", NOON);
    const broken = inventJob("broken", NOON);
    broken.failsWith = Object.assign(new Error("The key is sk-123."), {
      code: "ECONNREFUSED",
    });
    const last = inventJob("last", NOON);
    const jobs = [first, broken, last];

    expect(await lookFor(1, jobs, store)).toEqual([NOON]);
    expect(first.runs).toEqual([NOON]);
    expect(last.runs).toEqual([NOON]);
    expect(broken.runs).toEqual([NOON]);
    // The log says which job and what kind of error, and never the error's own words.
    expect(errors.mock.calls.flat().join("\n")).toBe(
      "clock: broken failed. Error: ECONNREFUSED.",
    );

    // Also when the note is gone, and a look asks the database before the hour is over.
    store.forget();
    broken.failsWith = undefined;
    const again = await lookFor(1, jobs, store, after(HOUR));
    expect(again).toEqual([after(HOUR)]);
    expect(broken.runs).toEqual([NOON, after(HOUR)]);
    expect(first.runs).toEqual([NOON]);
  } finally {
    errors.mockRestore();
  }
});

test("a job that failed waits an hour, whoever asks", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const job = inventJob("broken", NOON);
    job.failsWith = new Error("No.");
    // A cache that keeps nothing: only a look at the start of an hour asks at all.
    await clock.look([job], NOON, cacheThatForgets);
    // And one that has a note which says that it's due.
    const store = cacheThatKeeps();
    await clock.look([job], after(5 * MINUTE), store);
    expect(job.runs).toEqual([NOON]);
    await clock.look([job], after(HOUR), cacheThatForgets);
    expect(job.runs).toEqual([NOON, after(HOUR)]);
  } finally {
    errors.mockRestore();
  }
});

test("two looks at the same time run a job once", async () => {
  const job = inventJob("slow", NOON);
  let finish = () => {};
  const started = new Promise<void>((isRunning) => {
    job.whileRunning = () =>
      new Promise<void>((done) => {
        finish = done;
        isRunning();
      });
  });
  // Neither has a note, as after a deploy.
  const one = clock.look([job], NOON, cacheThatKeeps());
  await started;
  const other = await clock.look([job], after(1_000), cacheThatKeeps());
  expect(other).toBe(true);
  finish();
  await one;
  expect(job.runs).toEqual([NOON]);

  // The one that came second looks again at the next look, and finds it done.
  expect(job.dueAt).toBeNull();
});

test("a job that a dead look still holds is free again after 10 minutes", async () => {
  const job = inventJob("held", after(-9 * MINUTE));
  // A look at 11:51 that took it and never came back.
  await clock.holdJob("held", after(-9 * MINUTE));
  await clock.look([job], NOON, cacheThatKeeps());
  expect(job.runs).toEqual([]);
  await clock.look([job], after(90_000), cacheThatKeeps());
  expect(job.runs).toEqual([after(90_000)]);
});

test("a cache that keeps nothing costs 24 wake-ups a day, and makes a job an hour late at most", async () => {
  const job = inventJob("in-70-minutes", after(70 * MINUTE));
  const woke = await lookFor(24, [job], cacheThatForgets);
  expect(woke).toHaveLength(24);
  expect(woke.every((at) => at.getUTCMinutes() === 0)).toBe(true);
  // Due at 13:10, and run by the first look of the next hour.
  expect(job.runs).toEqual([after(2 * HOUR)]);
});

test("without a note, somebody who calls every minute wakes the database twice an hour", async () => {
  const job = inventJob("nothing-to-do");
  let woke = 0;
  for (let minute = 0; minute < 24 * 60; minute++) {
    const now = after(minute * MINUTE);
    if (await clock.look([job], now, cacheThatForgets)) woke++;
  }
  // Only in the first 2 minutes of an hour. Nothing counts them, because
  // there's nowhere to keep a count.
  expect(woke).toBe(48);
});

test("a cache that throws is like one that keeps nothing", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const job = inventJob("due", NOON);
    expect(await clock.look([job], after(15 * MINUTE), cacheThatThrows)).toBe(
      false,
    );
    expect(await clock.look([job], NOON, cacheThatThrows)).toBe(true);
    expect(job.runs).toEqual([NOON]);
    await clock.somethingIsDue(NOON, cacheThatThrows);
    expect(errors.mock.calls.flat().join("\n")).not.toContain("is down");
  } finally {
    errors.mockRestore();
  }
});

test("a cache that doesn't answer doesn't hang a look", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const job = inventJob("due", NOON);
    let start = performance.now();
    const took = () => {
      const ms = performance.now() - start;
      start = performance.now();
      return ms;
    };
    // Without the database: 2 seconds for the note, and that's all.
    expect(await clock.look([job], after(15 * MINUTE), cacheThatHangs)).toBe(
      false,
    );
    expect(took()).toBeLessThan(3_000);
    // With it: the job runs, and each of the two notes that can't be written
    // is given up after 2 seconds.
    expect(await clock.look([job], NOON, cacheThatHangs)).toBe(true);
    expect(job.runs).toEqual([NOON]);
    expect(took()).toBeLessThan(7_000);
    await clock.somethingIsDue(NOON, cacheThatHangs);
    expect(took()).toBeLessThan(3_000);
  } finally {
    errors.mockRestore();
  }
}, 20_000);

test("a module that says something is due gets it run at the next look", async () => {
  const store = cacheThatKeeps();
  const job = inventJob("later", after(5 * HOUR));
  await clock.look([job], NOON, store);
  // A later time than the note has changes nothing.
  await clock.somethingIsDue(after(9 * HOUR), store);
  await clock.somethingIsDue(after(10 * HOUR), store);
  expect(store.writes).toBe(2);

  // It saved something for 12:20, and says so.
  job.dueAt = after(20 * MINUTE);
  await clock.somethingIsDue(job.dueAt, store);
  expect(await clock.look([job], after(15 * MINUTE), store)).toBe(false);
  expect(await clock.look([job], after(30 * MINUTE), store)).toBe(true);
  expect(job.runs).toEqual([after(30 * MINUTE)]);
});

test("a job can move its own time later, and then no look wakes the database for nothing", async () => {
  const store = cacheThatKeeps();
  // Such as a claim that runs out at 12:30, unless its agent speaks up.
  const claims = inventJob("claims", after(30 * MINUTE));
  const other = inventJob("other", after(2 * HOUR));
  const jobs = [claims, other];
  expect(await clock.look(jobs, NOON, store)).toBe(true);
  // It spoke up at 12:20, and again at 12:50.
  for (const spokeAt of [20, 50, 80]) {
    claims.dueAt = after((spokeAt + 30) * MINUTE);
    await clock.jobIsDue("claims", claims.dueAt, store);
  }
  expect(await lookFor(1.75, jobs, store)).toEqual([]);
  expect(claims.asked).toBe(2);
  // Then it went quiet. Its time has come at 13:50, and the look after that runs it.
  expect(await lookFor(1, jobs, store, after(105 * MINUTE))).toEqual([
    after(2 * HOUR),
  ]);
  expect(claims.runs).toEqual([after(2 * HOUR)]);
  // The other job was never hidden by that.
  expect(other.runs).toEqual([after(2 * HOUR)]);
});

test("a job that says its time doesn't hide what another one has, or what somebody said without a name", async () => {
  const store = cacheThatKeeps();
  const claims = inventJob("claims", after(30 * MINUTE));
  const other = inventJob("other", after(45 * MINUTE));
  expect(await clock.look([claims, other], NOON, store)).toBe(true);
  claims.dueAt = after(5 * HOUR);
  await clock.jobIsDue("claims", claims.dueAt, store);
  expect(await lookFor(1, [claims, other], store, after(15 * MINUTE))).toEqual([
    after(45 * MINUTE),
  ]);
  expect(other.runs).toEqual([after(45 * MINUTE)]);
  expect(claims.runs).toEqual([]);

  // Somebody says 14:00 without a name, and then the job moves its own time away.
  other.dueAt = after(2 * HOUR);
  await clock.somethingIsDue(other.dueAt, store);
  claims.dueAt = after(8 * HOUR);
  await clock.jobIsDue("claims", claims.dueAt, store);
  expect(await lookFor(1.5, [claims, other], store, after(HOUR))).toEqual([
    after(2 * HOUR),
  ]);
  expect(other.runs).toHaveLength(2);
});

test("a job can say that its time is sooner, or that nothing waits for it", async () => {
  const store = cacheThatKeeps();
  const claims = inventJob("claims", after(3 * HOUR));
  expect(await clock.look([claims], NOON, store)).toBe(true);
  claims.dueAt = after(20 * MINUTE);
  await clock.jobIsDue("claims", claims.dueAt, store);
  expect(await lookFor(1, [claims], store, after(15 * MINUTE))).toEqual([
    after(30 * MINUTE),
  ]);
  expect(claims.runs).toEqual([after(30 * MINUTE)]);

  // Due at 14:00, and then given back: nothing waits.
  claims.dueAt = after(2 * HOUR);
  await clock.jobIsDue("claims", claims.dueAt, store);
  claims.dueAt = null;
  await clock.jobIsDue("claims", null, store);
  const writes = store.writes;
  // The same again writes nothing.
  await clock.jobIsDue("claims", null, store);
  expect(store.writes).toBe(writes);
  // Only the note's 6 hours bring a look back.
  expect(await lookFor(6, [claims], store, after(45 * MINUTE))).toEqual([
    after(6.5 * HOUR),
  ]);
});

test("a job that failed can't call a look back before it may run again", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const claims = inventJob("claims", NOON);
    claims.failsWith = new Error("Linear is down");
    const other = inventJob("other");
    const jobs = [claims, other];
    expect(await clock.look(jobs, NOON, store)).toBe(true);
    // Whoever speaks up says that it's still due, before each look.
    const woke: Date[] = [];
    for (let minute = 15; minute < 120; minute += 15) {
      await clock.jobIsDue("claims", after((minute - 5) * MINUTE), store);
      const now = after(minute * MINUTE);
      if (await clock.look(jobs, now, store)) woke.push(now);
    }
    // Once an hour, and not at each of the 7 looks.
    expect(woke).toEqual([after(HOUR)]);
    expect(claims.runs).toEqual([NOON, after(HOUR)]);

    // Another job comes back whenever it says so. The one that failed twice
    // waits longer than an hour now, and runs when the database is awake anyway.
    other.dueAt = after(125 * MINUTE);
    await clock.jobIsDue("other", other.dueAt, store);
    claims.failsWith = undefined;
    expect(await lookFor(0.5, jobs, store, after(2 * HOUR))).toEqual([
      after(135 * MINUTE),
    ]);
    expect(claims.runs).toEqual([NOON, after(HOUR), after(135 * MINUTE)]);
    expect(other.runs).toEqual([after(135 * MINUTE)]);
    // It worked, so it can say a time again.
    claims.dueAt = after(140 * MINUTE);
    await clock.jobIsDue("claims", claims.dueAt, store);
    expect(await lookFor(0.5, jobs, store, after(150 * MINUTE))).toEqual([
      after(150 * MINUTE),
    ]);
  } finally {
    errors.mockRestore();
  }
});

test("a job that keeps failing waits as long as it hasn't worked, and 6 hours at most", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventJob("claims", NOON);
    expect(await clock.look([job], NOON, store)).toBe(true);
    // From 12:15 on, whatever it works with refuses.
    job.dueAt = after(15 * MINUTE);
    await clock.jobIsDue("claims", job.dueAt, store);
    job.failsWith = new Error("Linear refuses the key");
    const woke = await lookFor(47.5, [job], store, after(15 * MINUTE));
    const hours = (count: number) => after(count * HOUR + 15 * MINUTE);
    expect(woke).toEqual([
      // An hour after the first time, because most failures are over by then.
      ...[hours(0), hours(1)],
      // Then as long as it has been since it worked: 1:15, 2:30 and 5 hours.
      ...[hours(2.25), hours(4.75), hours(9.75)],
      // And every 6 hours from then on, which is 4 times a day.
      ...[hours(15.75), hours(21.75), hours(27.75), hours(33.75)],
      ...[hours(39.75), hours(45.75)],
    ]);
    expect(job.runs.slice(1)).toEqual(woke);
    // Once it works, it's as before: the next failure waits an hour.
    job.failsWith = undefined;
    expect(await lookFor(6, [job], store, hours(47.5))).toEqual([hours(51.75)]);
    job.dueAt = hours(52);
    await clock.jobIsDue("claims", job.dueAt, store);
    job.failsWith = new Error("Again");
    expect(await lookFor(1.5, [job], store, hours(52))).toEqual([
      hours(52),
      hours(53),
    ]);
  } finally {
    errors.mockRestore();
  }
});

test("a job that never worked waits an hour after its first failure, and 6 after that", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventJob("claims", NOON);
    job.failsWith = new Error("Linear isn't connected");
    expect(await lookFor(24, [job], store)).toEqual(
      [0, 1, 7, 13, 19].map((hours) => after(hours * HOUR)),
    );
  } finally {
    errors.mockRestore();
  }
});

test("a look that another job brings doesn't end the longer wait of a job that keeps failing", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const claims = inventJob("claims", NOON);
    claims.failsWith = new Error("Linear isn't connected");
    const other = inventJob("other");
    const jobs = [claims, other];
    // It never worked, so after 12:00 and 13:00 it waits until 19:00.
    expect(await lookFor(1.25, jobs, store)).toEqual([NOON, after(HOUR)]);
    other.dueAt = after(90 * MINUTE);
    await clock.jobIsDue("other", other.dueAt, store);
    // The other one wakes the database at 13:30, in the hour after the failure.
    // That look leaves the failing one alone, and leaves it its 19:00 too.
    expect(await lookFor(6, jobs, store, after(75 * MINUTE))).toEqual([
      after(90 * MINUTE),
      after(7 * HOUR),
    ]);
    expect(other.runs).toEqual([after(90 * MINUTE)]);
    expect(claims.runs).toEqual([NOON, after(HOUR), after(7 * HOUR)]);
  } finally {
    errors.mockRestore();
  }
});

test("next to a job that's due every hour, one that keeps failing costs no wake-ups of its own", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const claims = inventJob("claims", NOON);
    claims.failsWith = new Error("Linear isn't connected");
    // Due at half past, every hour.
    const hourly = inventJob("hourly", after(30 * MINUTE));
    hourly.run = async (now) => {
      hourly.runs.push(now);
      hourly.dueAt = after(HOUR, now);
    };
    const woke = await lookFor(24, [claims, hourly], store);
    const halfPast = Array.from({ length: 24 }, (_, hour) =>
      after(hour * HOUR + 30 * MINUTE),
    );
    expect(hourly.runs).toEqual(halfPast);
    // Its first two tries are its own. After those it runs when the database
    // is awake anyway and its hour has passed, which 13:30 is too soon for.
    expect(claims.runs).toEqual([NOON, after(HOUR), ...halfPast.slice(2)]);
    // So 26 wake-ups and not 48.
    expect(woke).toEqual(
      [NOON, after(HOUR), ...halfPast].sort(
        (one, other) => one.getTime() - other.getTime(),
      ),
    );
  } finally {
    errors.mockRestore();
  }
});

test("a look that has no time left for a job that keeps failing leaves it its longer wait", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const slow = inventJob("slow");
    const claims = inventJob("claims", NOON);
    claims.failsWith = new Error("Linear isn't connected");
    const jobs = [slow, claims];
    expect(await lookFor(1.25, jobs, store)).toEqual([NOON, after(HOUR)]);
    // At 13:30 the job before it takes all the time that a look has.
    slow.dueAt = after(90 * MINUTE);
    await clock.jobIsDue("slow", slow.dueAt, store);
    slow.whileRunning = () => new Promise(() => {});
    const patience = { jobMs: 50, lookMs: 30, outsideMs: 50 };
    expect(await clock.look(jobs, after(90 * MINUTE), store, patience)).toBe(
      true,
    );
    slow.whileRunning = undefined;
    // No look comes back for the failing one at 13:45. The slow one failed
    // too, and is tried again after its hour.
    expect(await lookFor(1, jobs, store, after(105 * MINUTE))).toEqual([
      after(150 * MINUTE),
    ]);
    expect(slow.runs).toEqual([after(90 * MINUTE), after(150 * MINUTE)]);
  } finally {
    errors.mockRestore();
  }
});

test("a note with a shorter wait than the hour doesn't shorten that hour", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const claims = inventJob("claims", NOON);
    claims.failsWith = new Error("Linear is down");
    const other = inventJob("other", after(30 * MINUTE));
    const jobs = [claims, other];
    expect(await clock.look(jobs, NOON, store)).toBe(true);
    // The note of that look got lost, and an older one has 12:20 for the job.
    const note = (await store.get("note")) as object;
    const notBefore = { claims: after(20 * MINUTE).getTime() };
    await store.set("note", { ...note, notBefore });
    // The look for the other job at 12:30 still makes it wait until 13:00.
    expect(await lookFor(1, jobs, store, after(15 * MINUTE))).toEqual([
      after(30 * MINUTE),
      after(HOUR),
    ]);
    expect(claims.runs).toEqual([NOON, after(HOUR)]);
  } finally {
    errors.mockRestore();
  }
});

/** As the version before this one reads a note: it knows `next`, and no time of a single job. */
const dueForVersionBefore = async (store: NoteStore, now: Date) => {
  const { next } = (await store.get("note")) as { next: number | null };
  return next !== null && next <= now.getTime();
};

test("the note also has the earliest time of all jobs as the version before knows it, so a rollback loses none", async () => {
  const store = cacheThatKeeps();
  const claims = inventJob("claims", after(20 * MINUTE));
  const other = inventJob("other", after(3 * HOUR));
  const idle = inventJob("idle");
  const jobs = [claims, other, idle];
  expect(await clock.look(jobs, NOON, store)).toBe(true);
  const note = async () =>
    (await store.get("note")) as {
      next: number | null;
      jobs: Record<string, number | null>;
    };
  expect(await note()).toMatchObject({
    next: after(20 * MINUTE).getTime(),
    jobs: {
      claims: after(20 * MINUTE).getTime(),
      other: after(3 * HOUR).getTime(),
      idle: null,
    },
  });
  // The version before finds the job due at the first look after 12:20.
  expect(await dueForVersionBefore(store, after(15 * MINUTE))).toBe(false);
  expect(await dueForVersionBefore(store, after(30 * MINUTE))).toBe(true);

  // A job that moves its time takes that one along, later and sooner.
  await clock.jobIsDue("claims", after(5 * HOUR), store);
  expect((await note()).next).toBe(after(3 * HOUR).getTime());
  await clock.jobIsDue("claims", after(HOUR), store);
  expect((await note()).next).toBe(after(HOUR).getTime());
  await clock.jobIsDue("claims", null, store);
  await clock.jobIsDue("other", null, store);
  expect((await note()).next).toBeNull();
  // What somebody says without a name is for every job, and for the version before.
  await clock.somethingIsDue(after(40 * MINUTE), store);
  expect(await note()).toMatchObject({
    next: after(40 * MINUTE).getTime(),
    jobs: {
      claims: after(40 * MINUTE).getTime(),
      other: after(40 * MINUTE).getTime(),
      idle: after(40 * MINUTE).getTime(),
    },
  });
  // This version reads the jobs' own times, so `next` alone wakes nothing.
  await store.set("note", { ...(await note()), next: NOON.getTime() });
  expect(await clock.look(jobs, after(30 * MINUTE), store)).toBe(false);
  expect(await clock.look(jobs, after(45 * MINUTE), store)).toBe(true);
});

test("a job that says its time changes nothing without a note, and never throws", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    await clock.jobIsDue("claims", NOON, store);
    expect(store.writes).toBe(0);
    await clock.jobIsDue("claims", NOON, cacheThatThrows);
    await clock.jobIsDue("claims", NOON, cacheThatForgets);
    expect(errors.mock.calls.flat().join("\n")).not.toContain("is down");
    errors.mockClear();
    await clock.look([inventJob("claims")], NOON, store);
    const writes = store.writes;
    await clock.jobIsDue("claims", new Date("soon"), store);
    expect(store.writes).toBe(writes);
    expect(errors.mock.calls.flat()).toEqual([
      "clock was told a time that isn't one, and left it out.",
    ]);
  } finally {
    errors.mockRestore();
  }
});

test("a note from before the jobs had their own times still counts", async () => {
  const store = cacheThatKeeps();
  const job = inventJob("later", after(40 * MINUTE));
  const day = NOON.toISOString().slice(0, 10);
  await store.set("note", {
    next: job.dueAt?.getTime(),
    askedAt: NOON.getTime(),
    day,
    wakes: 1,
  });
  // A job that says its time keeps what the note had for everything.
  await clock.jobIsDue("other", after(5 * HOUR), store);
  expect(await lookFor(1, [job], store, after(15 * MINUTE))).toEqual([
    after(45 * MINUTE),
  ]);
  expect(job.runs).toEqual([after(45 * MINUTE)]);
});

test("what a module says during a look isn't lost when that look writes its note", async () => {
  const store = cacheThatKeeps();
  const first = inventJob("first");
  const second = inventJob("second", NOON);
  // The look has asked `first` already, and found nothing.
  second.whileRunning = async () => {
    first.dueAt = after(20 * MINUTE);
    await clock.somethingIsDue(first.dueAt, store);
  };
  expect(await lookFor(1, [first, second], store)).toEqual([
    NOON,
    after(30 * MINUTE),
  ]);
  expect(first.runs).toEqual([after(30 * MINUTE)]);
});

test("a time that isn't one fails that job alone, and is left out when a module says it", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const broken = inventJob("broken", new Date(Number.NaN));
    const other = inventJob("other", after(30 * MINUTE));
    // The note still has the time of the other one.
    expect(await lookFor(1, [broken, other], store)).toEqual([
      NOON,
      after(30 * MINUTE),
    ]);
    expect(other.runs).toEqual([after(30 * MINUTE)]);
    expect(broken.runs).toEqual([]);
    expect(errors.mock.calls.flat()).toEqual([
      "clock: broken failed. Error: INVALID_DATE.",
      "clock: broken failed. Error: INVALID_DATE.",
    ]);

    errors.mockClear();
    const writes = store.writes;
    await clock.somethingIsDue(new Date("the day after tomorrow"), store);
    expect(store.writes).toBe(writes);
    expect(errors.mock.calls.flat()).toEqual([
      "clock was told a time that isn't one, and left it out.",
    ]);
  } finally {
    errors.mockRestore();
  }
});

test("what nobody told the clock about still runs, at most 6 hours late", async () => {
  const store = cacheThatKeeps();
  const job = inventJob("untold");
  await clock.look([job], NOON, store);
  job.dueAt = after(20 * MINUTE);
  const woke = await lookFor(8, [job], store, after(15 * MINUTE));
  expect(woke).toEqual([after(6 * HOUR)]);
  expect(job.runs).toEqual([after(6 * HOUR)]);
});

test("our own work wakes the database 40 times a day at most, and again the next day", async () => {
  const store = cacheThatKeeps();
  const tidy = neverDone(inventOurJob("tidy"));
  const woke = await lookFor(26, [tidy], store, MIDNIGHT);
  const onDay = (day: string) =>
    woke.filter((at) => at.toISOString().startsWith(day)).length;
  expect(onDay("2026-12-24")).toBe(40);
  // 9:45 was the last one, and the next day starts over.
  expect(woke[39]).toEqual(after(9 * HOUR + 45 * MINUTE, MIDNIGHT));
  expect(onDay("2026-12-25")).toBe(8);
});

test("with our 40 used up, a start in line and the end of a run still run, on time", async () => {
  const store = cacheThatKeeps();
  const tidy = neverDone(inventOurJob("tidy"));
  const start = inventJob("starts-in-line", after(11 * HOUR, MIDNIGHT));
  const end = inventJob("ends-of-runs", after(13 * HOUR, MIDNIGHT));
  const jobs = [tidy, start, end];
  expect(await lookFor(10, jobs, store, MIDNIGHT)).toHaveLength(40);
  expect(await countsOf(store)).toEqual({ ours: 40, owners: 0 });

  expect(await lookFor(14, jobs, store, after(10 * HOUR, MIDNIGHT))).toEqual([
    after(11 * HOUR, MIDNIGHT),
    after(13 * HOUR, MIDNIGHT),
  ]);
  expect(start.runs).toEqual([after(11 * HOUR, MIDNIGHT)]);
  expect(end.runs).toEqual([after(13 * HOUR, MIDNIGHT)]);
  // Ours ran along with each, and that cost none of its own wake-ups.
  expect(tidy.runs).toHaveLength(42);
  expect(await countsOf(store)).toEqual({ ours: 40, owners: 2 });
});

test("96 looks a day that all have something of the owner's all run, and none is one of our 40", async () => {
  const store = cacheThatKeeps();
  const theirs = neverDone(inventJob("theirs"));
  const tidy = neverDone(inventOurJob("tidy"));
  const jobs = [tidy, theirs];
  // The hour before, so that the day starts with a note.
  await clock.look(jobs, after(-HOUR, MIDNIGHT), store);
  theirs.runs = [];
  expect(await lookFor(24, jobs, store, MIDNIGHT)).toHaveLength(96);
  expect(theirs.runs).toHaveLength(96);
  // The version before stops everything at 40 of these, so a rollback now holds nothing back.
  expect(await countsOf(store)).toEqual({ ours: 0, owners: 96 });
});

test("somebody who calls every second brings neither count beyond what's due", async () => {
  const callAllTheTime = async (jobs: readonly Job[], store: NoteStore) => {
    for (let second = 0; second < 60 * 60; second++) {
      await clock.look(jobs, after(second * 1_000), store);
    }
    return countsOf(store);
  };
  const tidy = neverDone(inventOurJob("tidy"));
  const theirs = neverDone(inventJob("theirs"));
  const idle = inventJob("idle");
  // Vercel alone looks 4 times an hour, and each of them counts the same.
  const ours = cacheThatKeeps();
  expect(await callAllTheTime([tidy, idle], ours)).toEqual({
    ours: 4,
    owners: 0,
  });
  expect(tidy.runs).toHaveLength(4);
  // The first look has no note, so it's one of ours.
  const both = cacheThatKeeps();
  expect(await callAllTheTime([tidy, theirs], both)).toEqual({
    ours: 1,
    owners: 3,
  });
  expect(theirs.runs).toHaveLength(4);
  // Without anything due, only the missing note.
  expect(await callAllTheTime([idle], cacheThatKeeps())).toEqual({
    ours: 1,
    owners: 0,
  });
});

test("with our 40 used up, a note that's too old wakes nothing until midnight, unless something of the owner's was due", async () => {
  const day = "2026-12-24";
  const asked = { askedAt: NOON.getTime(), day, wakes: 40, ownersWakes: 3 };
  const evening = after(7 * HOUR);
  const theirs = inventJob("theirs");
  const tidy = inventOurJob("tidy", NOON);
  const jobs = [theirs, tidy];
  const noteWith = async (due: Date | null) => {
    const store = cacheThatKeeps();
    const time = due?.getTime() ?? null;
    const tidyAt = NOON.getTime();
    await store.set("note", {
      ...asked,
      next: Math.min(time ?? tidyAt, tidyAt),
      jobs: { theirs: time, tidy: tidyAt },
    });
    return store;
  };
  const nothing = await noteWith(null);
  expect(await lookFor(6, jobs, nothing, evening)).toEqual([after(12 * HOUR)]);
  expect(await countsOf(nothing)).toEqual({ ours: 1, owners: 0 });

  // The clock was told a time, and then no look came for hours.
  theirs.dueAt = after(HOUR);
  tidy.dueAt = null;
  const something = await noteWith(theirs.dueAt);
  expect(await clock.look(jobs, evening, something)).toBe(true);
  expect(theirs.runs).toEqual([evening]);
  expect(await countsOf(something)).toEqual({ ours: 40, owners: 4 });
});

test("a job that the note names and nobody knows is the owner's, and so is a note without names", async () => {
  const asked = { askedAt: NOON.getTime(), day: "2026-12-24", wakes: 40 };
  const tidy = inventOurJob("tidy", NOON);
  for (const note of [
    // From the version before, which counted everything in one number.
    { ...asked, next: NOON.getTime() },
    // From another version, which has a job more.
    {
      ...asked,
      next: NOON.getTime(),
      jobs: { "from-tomorrow": NOON.getTime(), tidy: null },
    },
  ]) {
    const store = cacheThatKeeps();
    await store.set("note", note);
    expect(await clock.look([tidy], after(15 * MINUTE), store)).toBe(true);
    expect(await countsOf(store)).toEqual({ ours: 40, owners: 1 });
  }
});

test("a job that's still due after its run waits for the next look, whoever calls", async () => {
  const store = cacheThatKeeps();
  const backlog = neverDone(inventJob("backlog"));
  const atFive = inventJob("at-five", after(5 * HOUR, MIDNIGHT));
  const jobs = [backlog, atFive];
  // Somebody calls 40 times in the first minute of the day.
  for (let second = 0; second < 40; second++) {
    await clock.look(jobs, after(second * 1_000, MIDNIGHT), store);
  }
  expect(backlog.runs).toEqual([MIDNIGHT]);
  // And the other job runs on time.
  await lookFor(6, jobs, store, after(15 * MINUTE, MIDNIGHT));
  expect(atFive.runs).toEqual([after(5 * HOUR, MIDNIGHT)]);
  // Once at midnight, and once at each of Vercel's 24 looks.
  expect(backlog.runs).toHaveLength(25);
});

test("Vercel's next look counts as 15 minutes later, wherever in its minute it comes", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const backlog = neverDone(inventJob("backlog"));
    const broken = inventJob("broken", NOON);
    broken.failsWith = new Error("No.");
    const jobs = [backlog, broken];
    // The first one late in its minute, and the next ones early in theirs.
    const first = after(40_000);
    const next = after(15 * MINUTE + 5_000);
    const anHourLater = after(HOUR + 5_000);
    for (const now of [first, next, anHourLater]) {
      await clock.look(jobs, now, store);
    }
    expect(backlog.runs).toEqual([first, next, anHourLater]);
    expect(broken.runs).toEqual([first, anHourLater]);
  } finally {
    errors.mockRestore();
  }
});

test("a job has a time limit, and the ones after it still run", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const slow = inventJob("slow", NOON);
    slow.whileRunning = () => new Promise(() => {});
    const last = inventJob("last", NOON);
    const patience = { jobMs: 50, lookMs: 10_000, outsideMs: 50 };
    await clock.look([slow, last], NOON, cacheThatKeeps(), patience);
    expect(last.runs).toEqual([NOON]);
    expect(errors.mock.calls.flat()).toEqual([
      "clock: slow failed. Error: TOOK_TOO_LONG.",
    ]);
    // It counts as failed, and nobody holds it any more.
    const { rows } = await database.query(
      "select name from jobs where failed_at is not null and held_until is null",
    );
    expect(rows).toEqual([{ name: "slow" }]);
  } finally {
    errors.mockRestore();
  }
});

test("a look that has run for too long starts no more jobs, and the next look runs them", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const slow = inventJob("slow", NOON);
    slow.whileRunning = () => new Promise(() => {});
    const second = inventJob("second", NOON);
    const third = inventJob("third", NOON);
    const jobs = [slow, second, third];
    await clock.look(jobs, NOON, store, {
      jobMs: 50,
      lookMs: 30,
      outsideMs: 50,
    });
    expect([second.runs, third.runs]).toEqual([[], []]);

    slow.whileRunning = undefined;
    await clock.look(jobs, after(15 * MINUTE), store);
    expect([second.runs, third.runs]).toEqual([
      [after(15 * MINUTE)],
      [after(15 * MINUTE)],
    ]);
    // The one that failed waits its hour.
    expect(slow.runs).toEqual([NOON]);
  } finally {
    errors.mockRestore();
  }
});

test("a job whose next time can't be read after a good run didn't fail", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventJob("ran-well", NOON);
    const due = job.due;
    // Asked before the job is taken, after that, and once all have run.
    job.due = async () => {
      if (job.asked === 2) {
        job.asked++;
        throw new Error("The database is gone.");
      }
      return due();
    };
    // The look comes back an hour later to ask again.
    expect(await lookFor(2, [job], store)).toEqual([NOON, after(HOUR)]);
    expect(job.runs).toEqual([NOON]);
    const { rows } = await database.query(
      "select failed_at, held_until from jobs where name = 'ran-well' and ran_at is not null",
    );
    expect(rows).toEqual([{ failed_at: null, held_until: null }]);
  } finally {
    errors.mockRestore();
  }
});

test("a look only gives back a job that it holds itself", async () => {
  const job = inventJob("slow", NOON);
  let finish = () => {};
  const started = new Promise<void>((isRunning) => {
    job.whileRunning = () =>
      new Promise<void>((done) => {
        finish = done;
        isRunning();
      });
  });
  const look = clock.look([job], NOON, cacheThatKeeps());
  await started;
  // Its 10 minutes are over, and another look has taken the job.
  const other = await clock.holdJob("slow", after(11 * MINUTE));
  expect(other?.heldUntil).toEqual(after(21 * MINUTE));
  finish();
  await look;
  const { rows } = await database.query(
    "select held_until, ran_at from jobs where name = 'slow'",
  );
  expect(rows).toEqual([{ held_until: after(21 * MINUTE), ran_at: null }]);
});

test("a look that dies in our own job has counted its wake-up, so those end at 40 a day too", async () => {
  const tidy = inventOurJob("never-ends", new Date(0));
  expect(await dieAllDay(tidy, [tidy], cacheThatKeeps())).toBe(40);
  expect(tidy.runs).toHaveLength(40);
});

test("looks that die in our own job hold nothing of the owner's back, and don't pass for theirs", async () => {
  const store = cacheThatKeeps();
  const tidy = inventOurJob("never-ends", new Date(0));
  const early = inventJob("early", after(HOUR, MIDNIGHT));
  const late = inventJob("late", after(20 * HOUR, MIDNIGHT));
  // Ours comes first in the list, and still runs after theirs.
  expect(await dieAllDay(tidy, [tidy, early, late], store)).toBe(42);
  expect(early.runs).toEqual([after(HOUR, MIDNIGHT)]);
  expect(late.runs).toEqual([after(20 * HOUR, MIDNIGHT)]);
  expect(await countsOf(store)).toEqual({ ours: 40, owners: 2 });
});

test("a look that dies in a job of the owner's brings the next one back, however often", async () => {
  const theirs = inventJob("never-ends", new Date(0));
  const tidy = inventOurJob("tidy");
  expect(await dieAllDay(theirs, [theirs, tidy], cacheThatKeeps())).toBe(96);
  expect(theirs.runs).toHaveLength(96);
});

test("a look that dies before it asked every job forgets none, also when the note was too old", async () => {
  const dying = inventJob("dies", after(7 * HOUR));
  const other = inventJob("other");
  const jobs = [dying, other];
  const store = cacheThatKeeps();
  await clock.look(jobs, NOON, store);
  // Nobody told the clock about this one, and the look that would find it dies.
  other.dueAt = after(2 * HOUR);
  dying.dueAt = after(5 * HOUR);
  const died = new Promise<"died">((resolve) => {
    dying.whileRunning = () => {
      resolve("died");
      return new Promise(() => {});
    };
  });
  const looks = clock.look(jobs, after(6 * HOUR), store);
  expect(await Promise.race([looks, died])).toBe("died");
  dying.whileRunning = undefined;
  await clock.look(jobs, after(6 * HOUR + 15 * MINUTE), store);
  expect(other.runs).toEqual([after(6 * HOUR + 15 * MINUTE)]);
});

test("something outside is looked at every 15 minutes, and wakes the database only when it changed", async () => {
  const store = cacheThatKeeps();
  const job = inventFollower({ a: "works", b: "works" });
  // The first look has no note, so it doesn't know yet, and runs the job.
  expect(await lookFor(3, [job], store)).toEqual([NOON]);
  expect(job.runs).toEqual([NOON]);
  expect(job.looks).toBe(11);
  expect(await store.get("note")).toHaveProperty("follows", {
    follower: { a: "works", b: "works" },
  });

  job.outside.a = "done";
  expect(await lookFor(2, [job], store, after(3 * HOUR))).toEqual([
    after(3 * HOUR),
  ]);
  expect(job.runs).toEqual([NOON, after(3 * HOUR)]);
  // Now that the job has seen it, it's no news any more.
  expect(job.saved).toEqual({ a: "done", b: "works" });
  expect(job.looks).toBe(19);
});

test("somebody who calls every second has nobody asked outside more often", async () => {
  const store = cacheThatKeeps();
  const job = inventFollower({ a: "works" });
  for (let second = 0; second < 60 * 60; second++) {
    await clock.look([job], after(second * 1_000), store);
  }
  expect(job.looks).toBe(4);
  expect(job.runs).toEqual([NOON]);
  expect(await countsOf(store)).toEqual({ ours: 1, owners: 0 });
});

test("while there's nothing to follow, nobody is asked, and the cache only once", async () => {
  const store = cacheThatKeeps();
  const job = inventFollower();
  await clock.look([job], NOON, store);
  store.reads = 0;
  expect(await lookFor(5, [job], store, after(15 * MINUTE))).toEqual([]);
  expect([store.reads, job.looks]).toEqual([20, 0]);
});

test("a change outside is seen however much else is due, and with our 40 used up", async () => {
  const store = cacheThatKeeps();
  const busy = neverDone(inventJob("busy"));
  const tidy = neverDone(inventOurJob("tidy"));
  const job = inventFollower({ a: "works" });
  await clock.look([busy, tidy, job], NOON, store);
  job.outside.a = "done";
  await clock.look([busy, tidy, job], after(15 * MINUTE), store);
  expect(job.runs).toEqual([NOON, after(15 * MINUTE)]);

  const note = (await store.get("note")) as object;
  await store.set("note", { ...note, wakes: 40 });
  job.outside.a = "works";
  expect(await clock.look([tidy, job], after(30 * MINUTE), store)).toBe(true);
  expect(job.runs).toHaveLength(3);
  expect(await countsOf(store)).toMatchObject({ ours: 40 });
});

test("when nobody answers outside, the database sleeps on, and the next look asks again", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventFollower({ a: "works" });
    await clock.look([job], NOON, store);
    job.outside.a = "done";
    const { hasChanged } = job.follows;
    job.follows.hasChanged = async () => {
      throw new Error("Nobody knows the thread Taxes.");
    };
    const looks = (at: number) =>
      clock.look([job], after(at * MINUTE), store, {
        ...{ jobMs: 1_000, lookMs: 10_000, outsideMs: 50 },
      });
    expect(await looks(15)).toBe(false);
    job.follows.hasChanged = () => new Promise(() => {});
    expect(await looks(30)).toBe(false);
    expect(errors.mock.calls.flat()).toEqual([
      "clock couldn't look at what follower follows. Error: no code.",
      "clock couldn't look at what follower follows. Error: TOOK_TOO_LONG.",
    ]);
    job.follows.hasChanged = hasChanged;
    expect(await looks(45)).toBe(true);
    expect(job.saved).toEqual({ a: "done" });
  } finally {
    errors.mockRestore();
  }
});

test("a cache that forgets what is followed costs a look at the database, and never a run", async () => {
  const job = inventFollower({ a: "works" });
  // Nothing is ever kept: each look that may ask the database runs it.
  expect(await lookFor(3, [job], cacheThatForgets)).toHaveLength(3);
  expect(job.runs).toEqual([NOON, after(HOUR), after(2 * HOUR)]);

  // The version before writes a note without it.
  const store = cacheThatKeeps();
  await clock.look([job], NOON, store);
  const { follows: _, ...old } = (await store.get("note")) as {
    follows: unknown;
  };
  await store.set("note", old);
  job.runs = [];
  job.outside.a = "done";
  expect(await lookFor(7, [job], store, after(15 * MINUTE))).toEqual([
    after(6 * HOUR),
  ]);
  expect(job.saved).toEqual({ a: "done" });
});

test("what was just started is followed from the next look on, and until nothing is left", async () => {
  const store = cacheThatKeeps();
  const other = inventJob("other", after(5 * HOUR));
  const job = inventFollower();
  await clock.look([other, job], NOON, store);
  job.saved = { a: "works" };
  await clock.jobFollows("follower", job.saved, store);
  job.outside = { a: "done" };
  // Somebody else who says something doesn't undo it.
  await clock.jobIsDue("other", after(4 * HOUR), store);
  expect(await clock.look([other, job], after(15 * MINUTE), store)).toBe(true);
  expect(job.runs).toEqual([NOON, after(15 * MINUTE)]);

  await clock.jobFollows("follower", null, store);
  job.outside = { a: "stopped" };
  expect(await clock.look([other, job], after(30 * MINUTE), store)).toBe(false);
  expect(job.looks).toBe(1);

  // Without a note there's nothing to add it to, and nobody has to be told.
  const empty = cacheThatKeeps();
  await clock.jobFollows("follower", { a: "works" }, empty);
  expect(empty.writes).toBe(0);
});

test("a job that failed isn't asked for news before it may run again", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventFollower({ a: "works" });
    await clock.look([job], NOON, store);
    job.outside.a = "done";
    const { run } = job;
    job.run = async (now) => {
      job.runs.push(now);
      throw new Error("No.");
    };
    expect(await lookFor(1.25, [job], store, after(15 * MINUTE))).toEqual([
      after(15 * MINUTE),
      after(HOUR + 15 * MINUTE),
    ]);
    expect(job.runs).toHaveLength(3);
    // The hour in between asked nobody.
    expect(job.looks).toBe(2);
    job.run = run;
  } finally {
    errors.mockRestore();
  }
});

test("a look that can't read what is followed keeps what it was, and so does one that dies", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventFollower({ a: "works" });
    await clock.look([job], NOON, store);
    const { state } = job.follows;
    job.follows.state = async () => {
      throw new Error("The database is gone.");
    };
    const followed = async () =>
      ((await store.get("note")) as { follows: unknown }).follows;
    const due = inventJob("due", after(15 * MINUTE));
    await clock.jobIsDue("due", due.dueAt, store);
    expect(await clock.look([job, due], after(15 * MINUTE), store)).toBe(true);
    expect(await followed()).toEqual({ follower: { a: "works" } });

    job.follows.state = state;
    due.dueAt = after(30 * MINUTE);
    await clock.jobIsDue("due", due.dueAt, store);
    const died = new Promise<void>((resolve) => {
      due.whileRunning = () => {
        resolve();
        return new Promise(() => {});
      };
    });
    clock.look([job, due], after(30 * MINUTE), store);
    await died;
    expect(await followed()).toEqual({ follower: { a: "works" } });
  } finally {
    errors.mockRestore();
  }
});

test("each look that wakes the database says so in one line, and the others say nothing", async () => {
  const lines = spyOn(console, "log").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventJob("in-20-minutes", after(20 * MINUTE));
    const tidy = inventOurJob("in-40-minutes", after(40 * MINUTE));
    await lookFor(7, [job, tidy], store);
    expect(lines.mock.calls.flat()).toEqual([
      "clock woke the database, because there is no note. Wake-up 1 of 2026-12-24, 1 of them for our own work.",
      "clock woke the database, because something is due. Wake-up 2 of 2026-12-24, 1 of them for our own work.",
      "clock woke the database, because a clean-up is due. Wake-up 3 of 2026-12-24, 2 of them for our own work.",
      "clock woke the database, because the note is too old. Wake-up 4 of 2026-12-24, 3 of them for our own work.",
    ]);
  } finally {
    lines.mockRestore();
  }
});

test("daily jobs run together at 5:00 UTC, and one that was missed runs as soon as it can", async () => {
  const ran: string[] = [];
  const jobs = ["one", "two", "three"].map((name) =>
    clock.daily(name, async () => {
      ran.push(name);
    }),
  );
  const store = cacheThatKeeps();
  // Never ran, so they're due at the first look.
  const firstDay = await lookFor(17, jobs, store);
  expect(ran).toEqual(["one", "two", "three"]);
  expect(firstDay).toEqual([NOON, after(6 * HOUR), after(12 * HOUR)]);

  // 5:00 the next morning: one wake-up for all three.
  const five = new Date("2026-12-25T05:00:00Z");
  expect(await lookFor(1, jobs, store, five)).toEqual([five]);
  expect(ran).toEqual(["one", "two", "three", "one", "two", "three"]);

  // Vercel skipped the looks of a whole day. They run once, not twice.
  const late = new Date("2026-12-27T09:30:00Z");
  await clock.look(jobs, late, store);
  expect(ran).toHaveLength(9);
  await clock.look(jobs, after(15 * MINUTE, late), store);
  expect(ran).toHaveLength(9);
});

test("no two jobs have the same name, because the database knows a job by it", () => {
  const names = clock.jobs.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
  expect(names.every((name) => /^[a-z]+(-[a-z]+)*$/.test(name))).toBe(true);
});

test("the site's own jobs are the daily ones, the decisions and the quiet tasks", async () => {
  expect(clock.jobs.map(({ name }) => name)).toEqual([
    "tidy-requests",
    "tidy-machine-requests",
    "renew-sign-ins",
    "tidy-decisions",
    "tidy-suggestions",
    "decisions",
    "quiet-tasks",
  ]);
  // Whatever is in this list can wait until tomorrow. A sign-in that ends can't.
  expect(
    clock.jobs.filter(({ isOurs }) => isOurs).map(({ name }) => name),
  ).toEqual([
    "tidy-requests",
    "tidy-machine-requests",
    "tidy-decisions",
    "tidy-suggestions",
  ]);
  const lines = spyOn(console, "log").mockImplementation(() => {});
  try {
    expect(await clock.look(clock.jobs, NOON, cacheThatKeeps())).toBe(true);
  } finally {
    lines.mockRestore();
  }
  const { rows } = await database.query(
    "select name from jobs where ran_at is not null and failed_at is null and held_until is null order by name",
  );
  expect(rows.map(({ name }) => name)).toEqual([
    "renew-sign-ins",
    "tidy-decisions",
    "tidy-machine-requests",
    "tidy-requests",
    "tidy-suggestions",
  ]);
});

test("both addresses answer nothing, to anybody, and do the same", async () => {
  const lines = spyOn(console, "log").mockImplementation(() => {});
  // Outside of Vercel, the site's own cache is in this process.
  const cache = clock.runtimeCache() as NoteStore & {
    delete(key: string): Promise<void>;
  };
  const ran = async () => {
    const { rows } = await database.query(
      "select name from jobs where ran_at is not null",
    );
    return rows.length;
  };
  const day = new Date().toISOString().slice(0, 10);
  const due = { next: 0, askedAt: Date.now(), day, wakes: 0 };
  try {
    for (const route of [clock.route, clock.oldRoute]) {
      await database.query("delete from jobs");
      // A clean-up is due, and our 40 are used up: nothing runs.
      const usedUp = { ...due, jobs: { "tidy-requests": 0 }, wakes: 40 };
      await cache.set("note", usedUp, { ttl: 60 });
      const refused = await route.GET();
      expect([refused.status, await refused.text()]).toEqual([204, ""]);
      expect(await ran()).toBe(0);

      // Something is due: the daily ones run, once. No decision waits, and nobody holds a task.
      await cache.set("note", due, { ttl: 60 });
      const answer = await route.GET();
      expect([answer.status, await answer.text()]).toEqual([204, ""]);
      const others = clock.jobs.filter(
        ({ name }) => !["decisions", "quiet-tasks"].includes(name),
      );
      expect(await ran()).toBe(others.length);
      await database.query("delete from jobs");
      await route.GET();
      expect(await ran()).toBe(0);
    }
  } finally {
    await cache.delete("note");
    lines.mockRestore();
  }
});
