import { waitUntil } from "@vercel/functions";
import { noteSwitched, type Shelf, SPECS } from "../db/repo-texts";
import { note } from "../server/note";
import { suggestionsFor } from "../suggestions/suggestions";
import { repoHome } from "./home";
import { type LookOptions, look } from "./look";
import { placeOf, readPlace } from "./place";
import { type PutBack, putBack } from "./save";

/** Suggested changes to the specs in every repo. */
export const specs = suggestionsFor(
  repoHome({
    ...SPECS,
    noun: "spec",
    refresh: async (userId, only) => {
      await lookAtSpecs(userId, { only });
    },
  }),
);

export const specsOf = (userId: string): Shelf => ({
  userId,
  folder: SPECS.folder,
});

/**
 * Brings the copy up to date, and takes what no longer fits out of Approvals.
 * Says whether a page that was made before this shows something old. A thorough
 * one also finds a pull request that the owner closed, which changes no file.
 */
export async function lookAtSpecs(
  userId: string,
  options: LookOptions = {},
): Promise<boolean> {
  const { folder } = SPECS;
  const { isThorough = false } = options;
  const looked = await look(specsOf(userId), options);
  const { changed, closed, hasNews } = looked;
  if (!isThorough && changed.length + closed.length === 0) return hasNews;
  const places = new Set(changed.map(placeOf));
  const repos = new Set(closed);
  await specs.textsChanged(
    userId,
    (place) => isThorough || places.has(place),
    (place) => repos.has(readPlace(place, folder)?.repoId ?? 0),
  );
  return hasNews;
}

/** Longer than a look may take. */
const PATIENCE_MS = 25_000;

/**
 * After the owner switched a repo on or off. What the page shows goes by that
 * at once. Then a look brings a repo that's on again up to date, and takes
 * what agents suggested for one that's off out of Approvals. Nobody waits for
 * it, and the next look does the same.
 */
export async function repoSwitched(
  userId: string,
  repoId: number,
  isOn: boolean,
): Promise<void> {
  const what = "the look after a repo was switched on or off";
  await note(what, () => noteSwitched(specsOf(userId), repoId, isOn));
  waitUntil(
    note(
      what,
      async () => {
        await lookAtSpecs(userId);
      },
      { patienceMs: PATIENCE_MS },
    ),
  );
}

/**
 * Makes a spec in its repo what the owner last approved, by what they saw: the
 * ID of what's in it, or null when it was deleted. Only for the owner's own
 * page. False when that isn't how it is any more, "already" when there was
 * nothing to do, and a link when it waits in a pull request.
 */
export async function putSpecBack(
  userId: string,
  place: string,
  blob: string | null,
): Promise<PutBack> {
  const at = readPlace(place, SPECS.folder);
  if (!at) return false;
  const isBack = await putBack(specsOf(userId), at, blob, async () => {
    await lookAtSpecs(userId, { only: at.repoId });
  });
  if (isBack === true || isBack === "already") {
    await specs.textsChanged(userId, (each) => each === place);
  }
  return isBack;
}
