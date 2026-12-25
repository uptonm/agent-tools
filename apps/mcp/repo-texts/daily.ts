import { listLookers, SPECS, tidyRepoTexts } from "../db/repo-texts";
import { note } from "../server/note";
import { lookAtSpecs } from "./specs";

/** Longer than a look may take. */
const PATIENCE_MS = 25_000;

/**
 * Once a day, for when nobody opens the page: the copy is up to date for the
 * search, and what's gone for long enough is deleted. It also finds a change
 * that GitHub's list of repos didn't show.
 */
export async function lookAtAll(): Promise<void> {
  await tidyRepoTexts();
  for (const userId of await listLookers(SPECS.folder)) {
    await note(
      "the daily look at the repos",
      async () => {
        await lookAtSpecs(userId, { isThorough: true });
      },
      { patienceMs: PATIENCE_MS },
    );
  }
}
