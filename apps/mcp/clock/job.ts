import { z } from "zod";

/**
 * Something the site does by itself once its time has come. Each one is an
 * entry in `jobs.ts`, so `clock` never knows which part of the site it's from.
 */
export interface Job {
  /** In lowercase with dashes, and the same for good: the database knows a job by it. */
  readonly name: string;
  /**
   * Set for our own work, such as a clean-up: nobody asked for it, and it can
   * wait until tomorrow. Only such jobs share the 40 wake-ups that `clock` has
   * a day. Without this it's the owner's, and runs whenever it's due.
   */
  readonly isOurs?: boolean;
  /**
   * When it next has something to do. A time that's past means now, and null
   * that nothing waits. It reads its own tables, and `clock` only asks while
   * the database is awake anyway.
   */
  readonly due: (now: Date) => Promise<Date | null>;
  /**
   * Does what's due at `now`, and nothing else: anybody can make `clock` look.
   * It may run again after a run that broke off, so twice has to be safe.
   * When it throws, `clock` tries it again an hour later. When it throws
   * again, it waits as long as the job hasn't worked, 6 hours at most, or
   * until another job wakes the database after that hour. So catch what goes
   * wrong with one thing among many, and give that thing a later time
   * yourself.
   *
   * It has 60 seconds. After that it counts as failed, and it isn't stopped:
   * what it still does then is nobody's. So a job with more to do does a part,
   * and stays due. `clock` then runs it again at the next look, 15 minutes
   * later.
   */
  readonly run: (now: Date) => Promise<void>;
  /** Only for a job that has to see when something outside changes. */
  readonly follows?: Follows;
}

/**
 * How `clock` sees that something outside has changed, such as a thread in T3
 * Code, without waking the database. The last state is kept in the note. A look
 * compares it every 15 minutes, and runs the job only when it's another one.
 */
export interface Follows {
  /**
   * What there is to follow, and how it was when the job last saw it. Null when
   * there's nothing. Asked while the database is awake, after the jobs have
   * run. It goes into Vercel's cache as it is, so nothing secret may be in it.
   */
  readonly state: (now: Date) => Promise<Followed>;
  /**
   * Whether that has changed. It must not use the database. When it can't tell
   * without it, it says yes. When the service doesn't answer it throws, and
   * then the next look asks again. It has 20 seconds.
   */
  readonly hasChanged: (state: Followed, now: Date) => Promise<boolean>;
}

/** Anything that JSON can hold. Another version may have written it, so check it before use. */
export type Followed = z.infer<typeof followedSchema>;
export const followedSchema = z.json();
