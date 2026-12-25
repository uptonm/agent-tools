import { setTimeout as sleep } from "node:timers/promises";
import { type HeldJob, holdJob, letGoOfJob } from "../db/clock";
import { codeOf } from "../server/trace";
import type { Job } from "./job";
import {
  dueIn,
  type NoteStore,
  readNote,
  runtimeCache,
  withJobs,
  writeNote,
} from "./note";

/** How often Vercel calls: see `vercel.json`. */
const MINUTES_BETWEEN_LOOKS = 15;
/** Vercel's look at the start of an hour comes within its first minute. */
const MINUTES_TO_ASK_WITHOUT_A_NOTE = 2;
/** How long a note counts. One that's wrong makes a job this late at most. */
const HOURS_A_NOTE_COUNTS = 6;
/** Each one keeps the database awake for 5 minutes. On Neon's free plan, 40 a day are a quarter of the month's hours. */
const MOST_WAKES_A_DAY = 40;
/** How long a job that failed waits, at least. */
const MINUTES_UNTIL_AGAIN = 60;
/** And at most. A note counts for as long, so a longer wait would end then anyway. */
const MOST_MINUTES_UNTIL_AGAIN = 60 * HOURS_A_NOTE_COUNTS;

/** How long a look waits. Tests set shorter ones. */
export interface Patience {
  /** For one job. After that it counts as failed, and the next one runs. */
  readonly jobMs: number;
  /** After this, a look starts no more jobs: Vercel ends it at 5 minutes. */
  readonly lookMs: number;
}

const PATIENCE: Patience = { jobMs: 60_000, lookMs: 240_000 };

const minutes = (count: number) => count * 60_000;

const dayOf = (now: Date) => now.toISOString().slice(0, 10);

/**
 * So many minutes later, counted from the start of this minute. Vercel's looks
 * come anywhere within their minute, and one that comes a few seconds earlier
 * in it than the last one must not find that it's too soon.
 */
const later = (than: Date, wait: number) =>
  new Date(Math.floor(than.getTime() / 60_000) * 60_000 + minutes(wait));

/**
 * How long a job waits after it failed at `now`. An hour after a run that
 * worked, because most failures are over by then. After that, as long as it
 * hasn't worked: a job that keeps failing must not wake the database every
 * hour for good. 6 hours at most, also for one that never worked.
 */
function minutesUntilAgain(now: Date, before: HeldJob | undefined): number {
  if (!before?.failedAt) return MINUTES_UNTIL_AGAIN;
  if (!before.ranAt) return MOST_MINUTES_UNTIL_AGAIN;
  const failing = (now.getTime() - before.ranAt.getTime()) / 60_000;
  return Math.min(
    Math.max(Math.ceil(failing), MINUTES_UNTIL_AGAIN),
    MOST_MINUTES_UNTIL_AGAIN,
  );
}

/**
 * The later one of a wait and the one that the note had for this job. A look
 * that another job brought would otherwise end a long wait: it finds the job
 * in the hour after it failed, and can only give it the rest of that hour.
 */
const longer = (wait: Date, had: number | undefined) =>
  had !== undefined && had > wait.getTime() ? new Date(had) : wait;

/** For the log, which gets the code and never the message. */
const failure = (code: string) => Object.assign(new Error(code), { code });

const failed = (job: Job, error: unknown) =>
  // Only what kind of error it is: its message can hold what the job works on.
  console.error(`clock: ${job.name} failed. Error: ${codeOf(error)}.`);

/** When a job says it's due. A date that isn't one would silence the note, so it's a failure. */
async function dueOf(job: Job, now: Date): Promise<Date | null> {
  const due = await job.due(now);
  if (due !== null && Number.isNaN(due.getTime())) {
    throw failure("INVALID_DATE");
  }
  return due;
}

/** A run can't be stopped from outside. So it's left alone, and counts as failed. */
async function within(ms: number, run: Promise<void>): Promise<void> {
  const stop = new AbortController();
  const tooLong = sleep(ms, undefined, { signal: stop.signal }).then(() => {
    throw failure("TOOK_TOO_LONG");
  });
  try {
    await Promise.race([run, tooLong]);
  } finally {
    stop.abort();
    run.catch(() => {});
    tooLong.catch(() => {});
  }
}

/**
 * Runs one job if it's due. Returns the time until which it has to wait, when
 * it failed or another look has it, and nothing otherwise. Never throws, so
 * one job that fails doesn't stop the others.
 *
 * `waitsUntil` is the wait that the note had for it, when it had one.
 */
async function runIfDue(
  job: Job,
  now: Date,
  jobMs: number,
  waitsUntil: number | undefined,
): Promise<Date | undefined> {
  const isDue = async () => {
    const due = await dueOf(job, now);
    return due !== null && due <= now;
  };
  let held: HeldJob | undefined;
  try {
    if (!(await isDue())) return undefined;
    held = await holdJob(job.name, now);
    // Another look is running it. This one comes back, in case that one dies.
    if (!held) return later(now, MINUTES_BETWEEN_LOOKS);
    // An hour at least, whoever looks. After it, a look that's here for
    // another job runs this one too: the database is awake anyway. The note
    // keeps a look away for the rest of a longer wait, so that one stays.
    const again = held.failedAt && later(held.failedAt, MINUTES_UNTIL_AGAIN);
    if (again && again > now) {
      await letGoOfJob(job.name, held.heldUntil);
      return longer(again, waitsUntil);
    }
    // The other look may have done it while this one waited for the job.
    if (!(await isDue())) {
      await letGoOfJob(job.name, held.heldUntil);
      return undefined;
    }
    await within(jobMs, job.run(now));
    await letGoOfJob(job.name, held.heldUntil, { ranAt: now });
    return undefined;
  } catch (error) {
    failed(job, error);
    if (held) {
      await letGoOfJob(job.name, held.heldUntil, { failedAt: now }).catch(
        () => {},
      );
    }
    return later(now, minutesUntilAgain(now, held));
  }
}

/** When a job is due next, asked after all of them have run. Never throws. */
async function nextOf(job: Job, now: Date): Promise<Date | null> {
  try {
    return await dueOf(job, now);
  } catch (error) {
    failed(job, error);
    return later(now, MINUTES_UNTIL_AGAIN);
  }
}

/**
 * What Vercel calls every 15 minutes, and anybody else whenever they like. It
 * reads the note, and that's all while nothing is due. Otherwise it wakes the
 * database, runs each job that's due once, and writes the next note.
 *
 * Returns whether it woke the database.
 */
export async function look(
  jobs: readonly Job[],
  now: Date = new Date(),
  store: NoteStore = runtimeCache(),
  patience: Patience = PATIENCE,
): Promise<boolean> {
  const started = performance.now();
  const note = await readNote(store);
  const today = dayOf(now);
  const wakes = note?.day === today ? note.wakes : 0;
  let why = "something is due";
  if (note) {
    // Enough for one day. Nothing runs by itself until midnight UTC.
    if (wakes >= MOST_WAKES_A_DAY) return false;
    const age = now.getTime() - note.askedAt;
    const counts = age >= 0 && age < minutes(60 * HOURS_A_NOTE_COUNTS);
    const due = dueIn(note);
    if (counts && (due === null || due > now.getTime())) return false;
    if (!counts) why = "the note is too old";
  } else {
    // A cache that keeps nothing would wake the database at every look. So
    // without a note, only a look in the first 2 minutes of an hour asks.
    // From Vercel that's one, so 24 a day. Nothing can count the looks of
    // anybody else here: who calls all the time keeps the database awake for
    // 7 minutes of each hour, the 2 and the 5 that it stays awake.
    if (now.getUTCMinutes() >= MINUTES_TO_ASK_WITHOUT_A_NOTE) return false;
    why = "there is no note";
  }
  // The only line a look writes. Counting them for a day says how often the
  // database was woken, without asking it.
  console.log(
    `clock woke the database, because ${why}. Wake-up ${wakes + 1} of ${today}.`,
  );
  const counted = { askedAt: now.getTime(), day: today, wakes: wakes + 1 };
  // The next look, and never sooner: otherwise a job that's still due after
  // its run would let anybody use up the day's 40 within a minute.
  const nextLook = later(now, MINUTES_BETWEEN_LOOKS);
  // Counted before the jobs run. A look that dies in one of them leaves a note
  // that brings the next look back, and that one counts too.
  await writeNote(store, { ...counted, next: nextLook.getTime() });
  const had = note?.notBefore ?? {};
  const waits: (Date | undefined)[] = [];
  for (const job of jobs) {
    const waitsUntil = Object.hasOwn(had, job.name) ? had[job.name] : undefined;
    const hasTime = performance.now() - started < patience.lookMs;
    waits.push(
      hasTime
        ? await runIfDue(job, now, patience.jobMs, waitsUntil)
        : // The next look runs it, unless it waits for longer than that.
          longer(nextLook, waitsUntil),
    );
  }
  // Asked only now, after all have run: a job can make another one due, and
  // what a module told the clock during this look would be lost otherwise.
  const times: (Date | null)[] = [];
  for (const [at, job] of jobs.entries()) {
    times.push(waits[at] ?? (await nextOf(job, now)));
  }
  // A time for each job, so that one of them can move its own later, too.
  const next = (time: Date) => Math.max(time.getTime(), nextLook.getTime());
  const due = Object.fromEntries(
    jobs.map(({ name }, at) => {
      const time = times[at];
      return [name, time ? next(time) : null];
    }),
  );
  await writeNote(store, {
    ...withJobs({ ...counted, next: null }, due),
    // And none of them can call a look back for a run that it wouldn't get.
    notBefore: Object.fromEntries(
      jobs.flatMap(({ name }, at) => {
        const wait = waits[at];
        return wait ? [[name, next(wait)]] : [];
      }),
    ),
  });
  return true;
}
