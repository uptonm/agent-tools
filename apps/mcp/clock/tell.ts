import type { Followed } from "./job";
import {
  type Note,
  type NoteStore,
  readNote,
  runtimeCache,
  withJobs,
  writeNote,
} from "./note";

/** No look comes back for a job before this, so nobody can say that it's due sooner. */
function notBefore({ notBefore: least = {} }: Note, name: string, at: number) {
  return Object.hasOwn(least, name) ? Math.max(at, least[name] ?? at) : at;
}

/**
 * Says that a job has something to do at this time. Call it after saving what
 * `due` of that job reads, so the next look that asks finds it.
 *
 * It never throws and never touches the database. It doesn't say which job,
 * so each of them counts as due by then. It only makes a job run
 * sooner: nothing stops two of these, or one and a look, from writing the note
 * at the same time, and then the earlier time can get lost. That job still
 * runs, because a note only counts for 6 hours. So never rely on this for
 * more than that.
 *
 * With a slow cache it takes up to 4 seconds, 2 to read the note and 2 to
 * write it. So a request calls it in Next's `after()`, not before it answers.
 */
export async function somethingIsDue(
  at: Date,
  store: NoteStore = runtimeCache(),
): Promise<void> {
  if (Number.isNaN(at.getTime())) {
    // As a time, it would silence the note for 6 hours.
    console.error("clock was told a time that isn't one, and left it out.");
    return;
  }
  const note = await readNote(store);
  // Without a note, the next look that may ask the database finds it there.
  if (!note) return;
  const { jobs } = note;
  if (jobs === undefined) {
    if (note.next !== null && note.next <= at.getTime()) return;
    await writeNote(store, { ...note, next: at.getTime() });
    return;
  }
  // It may be any job's, so each of them is due by then. One that knows better
  // says so with `jobIsDue`.
  const sooner = Object.fromEntries(
    Object.entries(jobs).map(([name, time]) => {
      const told = notBefore(note, name, at.getTime());
      return [name, time !== null && time <= told ? time : told];
    }),
  );
  if (Object.entries(sooner).every(([name, time]) => jobs[name] === time)) {
    return;
  }
  await writeNote(store, withJobs(note, sooner));
}

/**
 * Says when one job next has something to do, as its `due` would answer now:
 * sooner or later than the note has it, and null when nothing waits. It's for
 * a job whose time moves away again, such as a claim that an agent keeps by
 * speaking up. With `somethingIsDue` alone, a look at the old time would wake
 * the database and find nothing.
 *
 * So the time has to be that of the whole job, and not of one thing in it: the
 * earliest of everything that it has. Like `somethingIsDue`, it never throws,
 * never touches the database, and a time can get lost when two write at once.
 *
 * After a job failed, no look runs it for an hour or longer, and until then
 * this can't bring one back for it: that would wake the database for nothing,
 * each time.
 *
 * A note without a time for each job only takes a sooner one: such a note is
 * from an older version.
 */
export async function jobIsDue(
  name: string,
  at: Date | null,
  store: NoteStore = runtimeCache(),
): Promise<void> {
  const told = at === null ? null : at.getTime();
  if (Number.isNaN(told)) {
    console.error("clock was told a time that isn't one, and left it out.");
    return;
  }
  const note = await readNote(store);
  // Without a note, the next look that may ask the database finds it there.
  if (!note) return;
  const { jobs } = note;
  if (jobs === undefined) {
    // A note that has one time for all jobs can only take a sooner one.
    if (told === null || (note.next !== null && note.next <= told)) return;
    await writeNote(store, { ...note, next: told });
    return;
  }
  const time = told === null ? null : notBefore(note, name, told);
  if (Object.hasOwn(jobs, name) && jobs[name] === time) return;
  await writeNote(store, withJobs(note, { ...jobs, [name]: time }));
}

/**
 * Says what one job follows outside from now on, as its `state` would answer:
 * after something new was started, and saved. The next look then compares it.
 * Null when there's nothing left.
 *
 * It never throws and never touches the database. It can get lost like a time
 * can, and then the job runs when the note is too old, 6 hours later at most.
 */
export async function jobFollows(
  name: string,
  state: Followed,
  store: NoteStore = runtimeCache(),
): Promise<void> {
  const note = await readNote(store);
  // Without a note, the next look that may ask the database finds it there.
  if (!note) return;
  await writeNote(store, {
    ...note,
    follows: { ...note.follows, [name]: state },
  });
}
