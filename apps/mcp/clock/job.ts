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
}
