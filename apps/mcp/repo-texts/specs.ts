import { mayCallNow } from "../calls/may-call-now";
import { readPause } from "../db/pause";
import { type Shelf, SPECS } from "../db/repo-texts";
import type { Rules } from "../suggestions/in-line";
import { suggestionsFor } from "../suggestions/suggestions";
import { repoHome } from "./home";
import { type LookOptions, look } from "./look";
import { placeOf, readPlace } from "./place";
import { type PutBack, putBack } from "./save";
import { suggestToolOn } from "./tools";

/** Whether this agent has the tool that changes a spec on Allow. Only its own setting counts, and never what the agent may do at GitHub. */
const mayChange: Rules["mayChange"] = async (userId, by) => {
  // Nobody knows yet who's behind a machine, so it always asks.
  if ("machineId" in by) return "asks";
  // As in `toolboxes.ts`, which can't be imported here because it loads this file.
  const { ask: tool } = suggestToolOn;
  const toolbox = {
    ...{ service: "specs" as const, label: "Specs", access: "off" as const },
    tools: [tool],
  };
  const { agentId } = by;
  const verdict = await mayCallNow({ userId, agentId }, toolbox, tool);
  if (verdict === "gone") return "gone";
  return verdict === "run" ? "allowed" : "asks";
};

/** Suggested changes to the specs in every repo. */
export const specs = suggestionsFor(
  repoHome({
    ...SPECS,
    noun: "spec",
    refresh: async (userId, only) => {
      await lookAtSpecs(userId, { only });
    },
  }),
  {
    mayChange,
    isPaused: async (userId) => (await readPause(userId)) !== undefined,
  },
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
