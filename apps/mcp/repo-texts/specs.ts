import { SPECS } from "../db/repo-texts";
import type { Proposed } from "../suggestions/home";
import { suggestionsFor } from "../suggestions/suggestions";
import { repoHome } from "./home";
import { type LookOptions, look } from "./look";
import { placeOf, readPlace } from "./place";
import { putBack } from "./save";

/** Suggested changes to the specs in every repo. */
export const specs = suggestionsFor(
  repoHome({
    ...SPECS,
    noun: "spec",
    refresh: (userId, only) => lookAtSpecs(userId, { only }),
  }),
);

/** Brings the copy up to date, and takes what no longer fits out of Approvals. */
export async function lookAtSpecs(
  userId: string,
  options?: LookOptions,
): Promise<void> {
  const { folder } = SPECS;
  const { changed, closed } = await look({ userId, folder }, options);
  if (changed.length + closed.length === 0) return;
  const places = new Set(changed.map(placeOf));
  const repos = new Set(closed);
  await specs.textsChanged(
    userId,
    (place) => places.has(place),
    (place) => repos.has(readPlace(place, folder)?.repoId ?? 0),
  );
}

/**
 * Makes a spec in its repo what the owner last approved, by what they saw: the
 * ID of what's in it, or null when it was deleted. Only for the owner's own
 * page. False when that isn't how it is any more, and a link when it waits in a
 * pull request.
 */
export async function putSpecBack(
  userId: string,
  place: string,
  blob: string | null,
): Promise<boolean | Proposed> {
  const at = readPlace(place, SPECS.folder);
  if (!at) return false;
  const shelf = { userId, folder: SPECS.folder };
  const isBack = await putBack(shelf, at, blob, () =>
    lookAtSpecs(userId, { only: at.repoId }),
  );
  if (isBack === true) {
    await specs.textsChanged(userId, (each) => each === place);
  }
  return isBack;
}
