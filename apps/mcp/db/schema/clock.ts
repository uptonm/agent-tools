import { pgTable, text } from "drizzle-orm/pg-core";
import { time } from "./time";

/**
 * What `clock` remembers about each job in `jobs.ts`. When a job is due is
 * never here: the job itself says that.
 */
export const jobs = pgTable("jobs", {
  name: text("name").primaryKey(),
  /** While this is in the future, a look is running it, and no other one does. */
  heldUntil: time("held_until"),
  /** When it last ran to its end. */
  ranAt: time("ran_at"),
  /** Set while its last run failed. Then it waits before it's tried again. */
  failedAt: time("failed_at"),
});
