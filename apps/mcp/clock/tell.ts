import { type NoteStore, readNote, runtimeCache, writeNote } from "./note";

/**
 * Says that a job has something to do at this time. Call it after saving what
 * `due` of that job reads, so the next look that asks finds it.
 *
 * It never throws and never touches the database. It only makes a job run
 * sooner: nothing stops two of these, or one and a look, from writing the note
 * at the same time, and then the earlier time can get lost. That job still
 * runs, because a note only counts for 6 hours. So never rely on this for
 * more than that.
 */
export async function somethingIsDue(
  at: Date,
  store: NoteStore = runtimeCache(),
): Promise<void> {
  const note = await readNote(store);
  // Without a note, the next look that may ask the database finds it there.
  if (!note) return;
  if (note.next !== null && note.next <= at.getTime()) return;
  await writeNote(store, { ...note, next: at.getTime() });
}
