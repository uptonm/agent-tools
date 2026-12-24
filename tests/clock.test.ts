import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import type { Pool } from "pg";
import type { Job } from "../apps/mcp/clock/job";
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
  const { somethingIsDue } = await import("../apps/mcp/clock/tell");
  const { daily } = await import("../apps/mcp/clock/daily");
  const { holdJob } = await import("../apps/mcp/db/clock");
  const { jobs } = await import("../apps/mcp/jobs");
  const route = await import("../apps/mcp/app/api/clock/route");
  return { look, somethingIsDue, daily, holdJob, jobs, route };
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
  expect(job.asked).toBe(1);
  // One before the jobs, that counts the wake-up, and one after them.
  expect(store.writes).toBe(2);

  const reads = store.reads;
  for (const minutes of [15, 30, 45, 60, 5 * 60 + 45]) {
    expect(await clock.look([job], after(minutes * MINUTE), store)).toBe(false);
  }
  // One read of the cache each, and the database wasn't asked.
  expect(store.reads - reads).toBe(5);
  expect(store.writes).toBe(2);
  expect(job.asked).toBe(1);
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
    // A cache that keeps nothing: only the first look of an hour asks at all.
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
  const job = inventJob("held", NOON);
  // A look that took it and never came back.
  await clock.holdJob("held", NOON);
  await clock.look([job], after(9 * MINUTE), cacheThatKeeps());
  expect(job.runs).toEqual([]);
  await clock.look([job], after(11 * MINUTE), cacheThatKeeps());
  expect(job.runs).toEqual([after(11 * MINUTE)]);
});

test("a cache that keeps nothing costs 24 wake-ups a day, and makes a job an hour late at most", async () => {
  const job = inventJob("in-70-minutes", after(70 * MINUTE));
  const woke = await lookFor(24, [job], cacheThatForgets);
  expect(woke).toHaveLength(24);
  expect(woke.every((at) => at.getUTCMinutes() === 0)).toBe(true);
  // Due at 13:10, and run by the first look of the next hour.
  expect(job.runs).toEqual([after(2 * HOUR)]);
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
  expect(store.writes).toBe(2);

  // It saved something for 12:20, and says so.
  job.dueAt = after(20 * MINUTE);
  await clock.somethingIsDue(job.dueAt, store);
  expect(await clock.look([job], after(15 * MINUTE), store)).toBe(false);
  expect(await clock.look([job], after(30 * MINUTE), store)).toBe(true);
  expect(job.runs).toEqual([after(30 * MINUTE)]);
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

test("the database is woken 40 times a day at most, and again the next day", async () => {
  const store = cacheThatKeeps();
  const always = inventJob("never-done", new Date(0));
  always.run = async (now) => {
    always.runs.push(now);
  };
  const midnight = new Date("2026-12-24T00:00:00Z");
  const woke = await lookFor(26, [always], store, midnight);
  const onDay = (day: string) =>
    woke.filter((at) => at.toISOString().startsWith(day)).length;
  expect(onDay("2026-12-24")).toBe(40);
  // 9:45 was the last one, and the next day starts over.
  expect(woke[39]).toEqual(after(9 * HOUR + 45 * MINUTE, midnight));
  expect(onDay("2026-12-25")).toBe(8);
});

test("a look that dies in a job has counted its wake-up, so those end at 40 a day too", async () => {
  const store = cacheThatKeeps();
  const job = inventJob("never-ends", new Date(0));
  let reachedTheJob = () => {};
  // As when Vercel stops the function: the look never comes back.
  job.whileRunning = () => {
    reachedTheJob();
    return new Promise(() => {});
  };
  const midnight = new Date("2026-12-24T00:00:00Z");
  let woke = 0;
  for (let look = 0; look < 96; look++) {
    const died = new Promise<"died">((resolve) => {
      reachedTheJob = () => resolve("died");
    });
    const at = after(look * 15 * MINUTE, midnight);
    const came = await Promise.race([clock.look([job], at, store), died]);
    if (came !== false) woke++;
  }
  expect(woke).toBe(40);
  expect(job.runs).toHaveLength(40);
});

test("each look that wakes the database says so in one line, and the others say nothing", async () => {
  const lines = spyOn(console, "log").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const job = inventJob("in-20-minutes", after(20 * MINUTE));
    await lookFor(7, [job], store);
    expect(lines.mock.calls.flat()).toEqual([
      "clock woke the database, because there is no note. Wake-up 1 of 2026-12-24.",
      "clock woke the database, because something is due. Wake-up 2 of 2026-12-24.",
      "clock woke the database, because the note is too old. Wake-up 3 of 2026-12-24.",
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

test("the site's own jobs are the daily ones and the decisions", async () => {
  expect(clock.jobs.map(({ name }) => name)).toEqual([
    "tidy-requests",
    "tidy-machine-requests",
    "renew-sign-ins",
    "tidy-decisions",
    "decisions",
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
  ]);
});

test("the address answers nothing, to anybody", async () => {
  const lines = spyOn(console, "log").mockImplementation(() => {});
  try {
    const answer = await clock.route.GET();
    expect([answer.status, await answer.text()]).toEqual([204, ""]);
  } finally {
    lines.mockRestore();
  }
});
