import { setTimeout as sleep } from "node:timers/promises";
import { getCache } from "@vercel/functions";
import { z } from "zod";
import { note as save } from "../server/note";
import { codeOf } from "../server/trace";
import { type Followed, followedSchema } from "./job";

/**
 * What a look reads instead of asking the database: when the next job is due.
 * It's kept outside the database, in Vercel's Runtime Cache, which may forget
 * it at any time. So nothing depends on it but how soon a job runs.
 */
export interface Note {
  /**
   * The earliest time that anything is due, in milliseconds. Null when nothing
   * waits. With `jobs`, it's the earliest of those and says nothing more: it's
   * there for an older version, which knows no `jobs`, so that a rollback
   * loses no time. This version reads `jobs` then.
   */
  readonly next: number | null;
  /**
   * When each job is next due, by its name: as the last look found it, or as
   * somebody said since. Null when nothing waits for it. Only a note from an
   * older version has none. Then `next` is for all of them.
   */
  readonly jobs?: Readonly<Record<string, number | null>> | undefined;
  /**
   * For a job that failed, or that another look had: the time before which no
   * look comes back for it. Nobody can say that it's due sooner. It stays from
   * one note to the next while the job still waits. A look that another job
   * brings runs it sooner, once an hour has passed since it failed.
   */
  readonly notBefore?: Readonly<Record<string, number>> | undefined;
  /**
   * What each job follows outside, by its name, as the last look found it in
   * the database. Null when there's nothing. A job that isn't here hasn't been
   * asked, so the next look that wakes the database runs it.
   */
  readonly follows?: Readonly<Record<string, Followed>> | undefined;
  /** When the database was last asked. A note counts for 6 hours from then. */
  readonly askedAt: number;
  /** The UTC day that the two counts are for, such as "2026-12-24". */
  readonly day: string;
  /**
   * How often `clock` woke the database on that day for our own work. The
   * version before this one stops everything at 40 of these, and counted every
   * wake-up here. So after a rollback, a day on which the owner had a lot to
   * do doesn't hold their work back.
   */
  readonly wakes: number;
  /** And how often for something of the owner's. Nothing is held back by it. */
  readonly ownersWakes?: number | undefined;
}

/** As much of Vercel's Runtime Cache as the note needs. Tests give a stand-in. */
export interface NoteStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, options: { ttl: number }): Promise<void>;
}

const KEY = "note";
/** When a look last asked outside. It's apart from the note, so that writing it can't undo what somebody just said there. */
const LOOKED_OUTSIDE = "looked-outside";
/** A look must not hang on a cache that doesn't answer. */
const PATIENCE_MS = 2_000;
/** A day, so the count of wake-ups outlasts the 6 hours that `next` counts for. */
const SECONDS_KEPT = 24 * 60 * 60;

const noteSchema = z.object({
  next: z.number().nullable(),
  jobs: z.record(z.string(), z.number().nullable()).optional(),
  notBefore: z.record(z.string(), z.number()).optional(),
  follows: z.record(z.string(), followedSchema).optional(),
  askedAt: z.number(),
  day: z.string(),
  wakes: z.number().int().min(0),
  ownersWakes: z.number().int().min(0).optional(),
});

/** Vercel's cache for this project. Outside of Vercel, it's kept in memory. */
export const runtimeCache = (): NoteStore => getCache({ namespace: "clock" });

/** Undefined when there's none, when the cache fails, and when it takes too long. */
async function read(store: NoteStore, key: string): Promise<unknown> {
  const stop = new AbortController();
  const tooSlow = sleep(PATIENCE_MS, undefined, { signal: stop.signal }).then(
    () => undefined,
    () => undefined,
  );
  try {
    return await Promise.race([store.get(key), tooSlow]);
  } catch (error) {
    console.error(`clock couldn't read its note. Error: ${codeOf(error)}.`);
    return undefined;
  } finally {
    stop.abort();
  }
}

/** Undefined as well when it isn't a note. */
export const readNote = async (store: NoteStore): Promise<Note | undefined> =>
  noteSchema.safeParse(await read(store, KEY)).data;

export const readLookedOutside = async (
  store: NoteStore,
): Promise<number | undefined> =>
  z.number().safeParse(await read(store, LOOKED_OUTSIDE)).data;

export const writeLookedOutside = (
  store: NoteStore,
  at: number,
): Promise<void> =>
  save(
    "when clock last looked outside",
    () => store.set(LOOKED_OUTSIDE, at, { ttl: SECONDS_KEPT }),
    { patienceMs: PATIENCE_MS },
  );

/** Never throws, and gives up after 2 seconds. A note that isn't saved only costs a look that asks the database. */
export const writeNote = (store: NoteStore, note: Note): Promise<void> =>
  save("the note of clock", () => store.set(KEY, note, { ttl: SECONDS_KEPT }), {
    patienceMs: PATIENCE_MS,
  });

/** The earliest of some times. Null when none of them is one. */
export function earliest(times: readonly (number | null)[]): number | null {
  const set = times.filter((time) => time !== null);
  return set.length > 0 ? Math.min(...set) : null;
}

/**
 * The earliest time in a note that one of these jobs is due. Null when nothing
 * waits. A note that has one time for all jobs doesn't say whose it is, so
 * it's for any of them.
 */
export const dueIn = (
  { next, jobs }: Note,
  isMeant: (name: string) => boolean,
): number | null =>
  jobs === undefined
    ? next
    : earliest(
        Object.entries(jobs).flatMap(([name, time]) =>
          isMeant(name) ? [time] : [],
        ),
      );

/** A note with these times for its jobs, and `next` in step with them. */
export const withJobs = (
  note: Note,
  jobs: Readonly<Record<string, number | null>>,
): Note => ({ ...note, jobs, next: earliest(Object.values(jobs)) });
