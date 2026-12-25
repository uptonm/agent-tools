import { setTimeout as sleep } from "node:timers/promises";
import { type HeldJob, holdJob, letGoOfJob } from "../db/clock";
import { codeOf } from "../server/trace";
import type { Job } from "./job";
import {
  dueIn,
  type Note,
  type NoteStore,
  readLookedOutside,
  readNote,
  runtimeCache,
  withJobs,
  writeLookedOutside,
  writeNote,
} from "./note";

/** How often Vercel calls: see `vercel.json`. */
const MINUTES_BETWEEN_LOOKS = 15;
/** Vercel's look at the start of an hour comes within its first minute. */
const MINUTES_TO_ASK_WITHOUT_A_NOTE = 2;
/** How long a note counts. One that's wrong makes a job this late at most. */
const HOURS_A_NOTE_COUNTS = 6;
/**
 * For our own work: a clean-up, and a note that's missing or too old. Each one
 * keeps the database awake for 5 minutes, and on Neon's free plan, 40 a day are
 * a quarter of the month's hours. What the owner asked for has no such limit.
 */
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
  /** For what one job follows outside. After that, the next look asks again. */
  readonly outsideMs: number;
}

const PATIENCE: Patience = {
  jobMs: 60_000,
  lookMs: 240_000,
  outsideMs: 20_000,
};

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
async function within<Result>(
  ms: number,
  run: Promise<Result>,
): Promise<Result> {
  const stop = new AbortController();
  const tooLong = sleep(ms, undefined, { signal: stop.signal }).then(() => {
    throw failure("TOOK_TOO_LONG");
  });
  try {
    return await Promise.race([run, tooLong]);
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
 * `waitsUntil` is the wait that the note had for it, when it had one. And
 * `hasNews` says that what it follows has changed, so it's due whatever it says
 * itself.
 */
async function runIfDue(
  job: Job,
  now: Date,
  jobMs: number,
  { waitsUntil, hasNews }: { waitsUntil: number | undefined; hasNews: boolean },
): Promise<Date | undefined> {
  const isDue = async () => {
    if (hasNews) return true;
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

/** What a record from the cache has under this name, and never what every object has. */
const own = <Value>(
  record: Readonly<Record<string, Value>> | undefined,
  name: string,
): Value | undefined =>
  record && Object.hasOwn(record, name) ? record[name] : undefined;

/** Whether a note still says what's due. After 6 hours, or from a clock that ran ahead, it doesn't. */
function stillCounts(note: Note, now: Date): boolean {
  const age = now.getTime() - note.askedAt;
  return age >= 0 && age < minutes(60 * HOURS_A_NOTE_COUNTS);
}

/**
 * The jobs for which something outside has changed. It never wakes the
 * database, and asks once in 15 minutes at most, whoever calls: a stranger must
 * not have T3 Code asked again and again with the owner's sign-in.
 */
async function newsFor(
  jobs: readonly Job[],
  note: Note | undefined,
  now: Date,
  store: NoteStore,
  patience: Patience,
): Promise<ReadonlySet<string>> {
  const news = new Set<string>();
  const following = jobs.flatMap(({ name, follows }) => {
    const state = own(note?.follows, name) ?? null;
    // A job that failed waits, whatever is new.
    const waits = (own(note?.notBefore, name) ?? 0) > now.getTime();
    return follows && state !== null && !waits
      ? [{ name, follows, state }]
      : [];
  });
  if (following.length === 0) return news;
  const last = await readLookedOutside(store);
  const isTooSoon =
    last !== undefined &&
    last <= now.getTime() &&
    later(new Date(last), MINUTES_BETWEEN_LOOKS) > now;
  if (isTooSoon) return news;
  await writeLookedOutside(store, now.getTime());
  await Promise.all(
    following.map(async ({ name, follows, state }) => {
      try {
        const asked = follows.hasChanged(state, now);
        if (await within(patience.outsideMs, asked)) news.add(name);
      } catch (error) {
        console.error(
          `clock couldn't look at what ${name} follows. Error: ${codeOf(error)}.`,
        );
      }
    }),
  );
  return news;
}

interface Reason {
  /** For the log. */
  readonly why: string;
  /** Whether it's only for our own work, and so one of our 40. */
  readonly isOurs: boolean;
}

/**
 * Why this look has to wake the database. Undefined when it doesn't.
 *
 * What's the owner's comes first, so that no count of ours can hold it back.
 * Our own work then runs along with it, and costs no wake-up.
 */
function reasonToWake(
  note: Note | undefined,
  isOurs: (name: string) => boolean,
  now: Date,
): Reason | undefined {
  if (!note) {
    // A cache that keeps nothing would wake the database at every look. So
    // without a note, only a look in the first 2 minutes of an hour asks.
    // From Vercel that's one, so 24 a day. Nothing can count the looks of
    // anybody else here: who calls all the time keeps the database awake for
    // 7 minutes of each hour, the 2 and the 5 that it stays awake.
    return now.getUTCMinutes() < MINUTES_TO_ASK_WITHOUT_A_NOTE
      ? { why: "there is no note", isOurs: true }
      : undefined;
  }
  const isPast = (due: number | null) => due !== null && due <= now.getTime();
  if (isPast(dueIn(note, (name) => !isOurs(name)))) {
    return { why: "something is due", isOurs: false };
  }
  // Enough of our own for one day. The rest waits for a look that something of
  // the owner's brings, or for midnight UTC.
  if (note.day === dayOf(now) && note.wakes >= MOST_WAKES_A_DAY) {
    return undefined;
  }
  if (!stillCounts(note, now)) {
    return { why: "the note is too old", isOurs: true };
  }
  return isPast(dueIn(note, isOurs))
    ? { why: "a clean-up is due", isOurs: true }
    : undefined;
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
  const ours = jobs.filter((job) => job.isOurs);
  const owners = jobs.filter((job) => !job.isOurs);
  const note = await readNote(store);
  const news = await newsFor(jobs, note, now, store, patience);
  const reason: Reason | undefined =
    news.size > 0
      ? { why: "something changed outside", isOurs: false }
      : reasonToWake(
          note,
          (name) => ours.some((job) => job.name === name),
          now,
        );
  if (!reason) return false;
  const today = dayOf(now);
  const before = note?.day === today ? note : undefined;
  const counted = {
    askedAt: now.getTime(),
    day: today,
    wakes: (before?.wakes ?? 0) + (reason.isOurs ? 1 : 0),
    ownersWakes: (before?.ownersWakes ?? 0) + (reason.isOurs ? 0 : 1),
  };
  // The only line a look writes. Counting them for a day says how often the
  // database was woken, without asking it.
  console.log(
    `clock woke the database, because ${reason.why}. Wake-up ${counted.wakes + counted.ownersWakes} of ${today}, ${counted.wakes} of them for our own work.`,
  );
  // The next look, and never sooner: otherwise anybody could have a job that's
  // still due after its run done again and again, within a minute.
  const nextLook = later(now, MINUTES_BETWEEN_LOOKS);
  const notSooner = (time: number) => Math.max(time, nextLook.getTime());

  // What the next note says. Until this look has asked a job, it's what the
  // last note knew: a job that was due then, or that nobody knows about, comes
  // back at the next look.
  const known = note && stillCounts(note, now) ? note : undefined;
  const had = new Map(Object.entries(known?.jobs ?? {}));
  const due = new Map(
    jobs.map(({ name }) => {
      const time = had.get(name);
      return [name, time === null ? null : notSooner(time ?? 0)];
    }),
  );
  const waits = new Map(Object.entries(note?.notBefore ?? {}));
  const follows = new Map(Object.entries(note?.follows ?? {}));
  const save = () =>
    writeNote(store, {
      ...withJobs({ ...counted, next: null }, Object.fromEntries(due)),
      // Nobody can call a look back for a run that it wouldn't get.
      notBefore: Object.fromEntries(
        [...waits].filter(([name]) => due.has(name)),
      ),
      follows: Object.fromEntries(
        [...follows].filter(([name]) => due.has(name)),
      ),
    });

  const run = async (some: readonly Job[]) => {
    for (const job of some) {
      const waitsUntil = waits.get(job.name);
      const hasTime = performance.now() - started < patience.lookMs;
      // Without a note that counts, nobody knows whether what it follows has changed.
      const isUnknown =
        job.follows !== undefined &&
        own(known?.follows, job.name) === undefined;
      const wait = hasTime
        ? await runIfDue(job, now, patience.jobMs, {
            waitsUntil,
            hasNews: news.has(job.name) || isUnknown,
          })
        : // The next look runs it, unless it waits for longer than that.
          longer(nextLook, waitsUntil);
      if (wait) waits.set(job.name, notSooner(wait.getTime()));
      else waits.delete(job.name);
    }
  };
  // A time for each job, so that one of them can move its own later, too.
  const ask = async (some: readonly Job[]) => {
    for (const job of some) {
      const time = waits.get(job.name) ?? (await nextOf(job, now))?.getTime();
      due.set(job.name, time === undefined ? null : notSooner(time));
      if (!job.follows) continue;
      try {
        follows.set(job.name, await job.follows.state(now));
      } catch (error) {
        // What it followed until now is still the best that anybody knows.
        failed(job, error);
      }
    }
  };

  // Counted before the jobs run. A look that dies in one of them leaves a note
  // that brings the next look back, and that one counts too.
  await save();
  // The owner's first: one of ours that takes all the time, or ends the look,
  // can't keep them from running.
  await run(owners);
  if (owners.length > 0 && ours.length > 0) {
    // Then the note is right about the owner's before ours run. Otherwise a
    // look that dies in a clean-up would bring the next one back as theirs,
    // and that has no end.
    await ask(owners);
    await save();
  }
  await run(ours);
  // Asked only now, after all have run: a job can make another one due, and
  // what a module told the clock during this look would be lost otherwise.
  await ask(jobs);
  await save();
  return true;
}
