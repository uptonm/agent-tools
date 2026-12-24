import { holdJob, letGoOfJob } from "../db/clock";
import { codeOf } from "../server/trace";
import type { Job } from "./job";
import { type NoteStore, readNote, runtimeCache, writeNote } from "./note";

/** How often Vercel calls: see `vercel.json`. */
const MINUTES_BETWEEN_LOOKS = 15;
/** How long a note counts. One that's wrong makes a job this late at most. */
const HOURS_A_NOTE_COUNTS = 6;
/** Each one keeps the database awake for 5 minutes. On Neon's free plan, 40 a day are a quarter of the month's hours. */
const MOST_WAKES_A_DAY = 40;
/** How long a job that failed waits. */
const MINUTES_UNTIL_AGAIN = 60;

const minutes = (count: number) => count * 60_000;

const dayOf = (now: Date) => now.toISOString().slice(0, 10);

const earliest = (times: readonly (Date | null)[]): Date | null =>
  times.reduce<Date | null>(
    (first, time) => (time && (!first || time < first) ? time : first),
    null,
  );

/**
 * Runs one job if it's due, and says when it's due next. Never throws, so one
 * job that fails doesn't stop the others.
 */
async function runIfDue(job: Job, now: Date): Promise<Date | null> {
  const isDue = (due: Date | null): due is Date => due !== null && due <= now;
  const later = (wait: number) => new Date(now.getTime() + minutes(wait));
  let isHeld = false;
  try {
    const due = await job.due(now);
    if (!isDue(due)) return due;
    const held = await holdJob(job.name, now);
    // Another look is running it. This one comes back, in case that one dies.
    if (!held) return later(MINUTES_BETWEEN_LOOKS);
    isHeld = true;
    const again =
      held.failedAt &&
      new Date(held.failedAt.getTime() + minutes(MINUTES_UNTIL_AGAIN));
    // The other look may have done it while this one waited for the job.
    const stillDue = again && again > now ? again : await job.due(now);
    if (!isDue(stillDue)) {
      await letGoOfJob(job.name);
      return stillDue;
    }
    await job.run(now);
    await letGoOfJob(job.name, { ranAt: now });
    return await job.due(now);
  } catch (error) {
    // Only what kind of error it is: its message can hold what the job works on.
    console.error(`clock: ${job.name} failed. Error: ${codeOf(error)}.`);
    if (isHeld) {
      await letGoOfJob(job.name, { failedAt: now }).catch(() => {});
    }
    return later(MINUTES_UNTIL_AGAIN);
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
): Promise<boolean> {
  const note = await readNote(store);
  const today = dayOf(now);
  const wakes = note?.day === today ? note.wakes : 0;
  let why = "something is due";
  if (note) {
    // Enough for one day. Until tomorrow, jobs only run when somebody else wakes it.
    if (wakes >= MOST_WAKES_A_DAY) return false;
    const age = now.getTime() - note.askedAt;
    const counts = age >= 0 && age < minutes(60 * HOURS_A_NOTE_COUNTS);
    if (counts && (note.next === null || note.next > now.getTime())) {
      return false;
    }
    if (!counts) why = "the note is too old";
  } else {
    // A cache that keeps nothing would wake the database at every look. So
    // without a note, only the first look of an hour asks: 24 a day at most.
    if (now.getUTCMinutes() >= MINUTES_BETWEEN_LOOKS) return false;
    why = "there is no note";
  }
  // The only line a look writes. Counting them for a day says how often the
  // database was woken, without asking it.
  console.log(
    `clock woke the database, because ${why}. Wake-up ${wakes + 1} of ${today}.`,
  );
  const counted = { askedAt: now.getTime(), day: today, wakes: wakes + 1 };
  // Counted before the jobs run. A look that dies in one of them leaves a note
  // that brings the next look back, and that one counts too.
  await writeNote(store, {
    ...counted,
    next: now.getTime() + minutes(MINUTES_BETWEEN_LOOKS),
  });
  const times: (Date | null)[] = [];
  for (const job of jobs) times.push(await runIfDue(job, now));
  await writeNote(store, {
    ...counted,
    next: earliest(times)?.getTime() ?? null,
  });
  return true;
}
