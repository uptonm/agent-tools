import { waitUntil } from "@vercel/functions";
import {
  leaveForLater,
  listClosed,
  noteSwitched,
  type Shelf,
  SPECS,
  takeLeftovers,
} from "../db/repo-texts";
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
 * So does one after `lookOnly` left something, because nobody noted what that was.
 */
export async function lookAtSpecs(
  userId: string,
  options: LookOptions = {},
): Promise<boolean> {
  return (await checkSpecs(userId, options)).hasNews;
}

export async function checkSpecs(userId: string, options: LookOptions = {}) {
  const { folder } = SPECS;
  const { isThorough = false } = options;
  const { changed, closed, hasNews, checkedAt } = await look(
    specsOf(userId),
    options,
  );
  const hadLeftovers = await takeLeftovers(specsOf(userId));
  const isAll = isThorough || hadLeftovers;
  if (!isAll && changed.length + closed.length === 0)
    return { hasNews, checkedAt };
  const places = new Set(changed.map(placeOf));
  try {
    // This look may have asked nobody, and the one that left something knew.
    const repos = new Set([
      ...closed,
      ...(isAll ? await listClosed(specsOf(userId)) : []),
    ]);
    await specs.textsChanged(
      userId,
      (place) => isAll || places.has(place),
      (place) => repos.has(readPlace(place, folder)?.repoId ?? 0),
    );
  } catch (error) {
    // The copy is up to date by now, so no later look would find this again.
    await leaveForLater(specsOf(userId));
    throw error;
  }
  return { hasNews: hasNews || hadLeftovers, checkedAt };
}

/**
 * Brings only the copy up to date, for an agent that reads Approvals: nothing
 * that waits there changes because an agent looked. Whoever looks next takes
 * out what no longer fits, and `leftovers.ts` does it when nobody does. Says
 * whether something is left to do.
 */
export async function lookOnly(
  userId: string,
  options?: LookOptions,
): Promise<boolean> {
  const { changed, hasNews } = await look(specsOf(userId), options);
  const isLeft = hasNews || changed.length > 0;
  if (isLeft) await leaveForLater(specsOf(userId));
  return isLeft;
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
