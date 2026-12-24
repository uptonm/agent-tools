/**
 * Says that a job has something to do at this time. Call it after saving what
 * `due` of that job reads, so the next look that asks finds it.
 *
 * It never throws and never touches the database. Without it, the job still
 * runs, at most 6 hours late.
 */
export async function somethingIsDue(at: Date): Promise<void> {
  // The note that this lowers comes with `clock` itself, in the next commit.
  void at;
}
