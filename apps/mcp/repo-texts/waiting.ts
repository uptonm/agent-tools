import type { Shelf } from "../db/repo-texts";
import { compare, type Difference, isSame } from "../texts/compare";
import { hasHidden } from "../texts/hidden";
import { eachOf } from "./each-of";
import { openTexts } from "./opened";
import { accept, type Listed, list, type Opened } from "./read";

/** The database has a few connections for everybody. */
const AT_ONCE = 5;

type Texts = Pick<Opened, "mark" | "text" | "approved">;

/** What's different in one that changed. Undefined when one of its two texts can't be shown. */
export const differenceIn = ({
  mark,
  text,
  approved,
}: Texts): Difference | undefined =>
  mark === "changed" && text !== undefined && approved !== undefined
    ? compare(approved, text, { isWhole: true })
    : undefined;

/** Nobody accepts what they can't read all of. Without the text before, its page shows the whole new one. */
export const canBeAccepted = (
  { mark, text }: Texts,
  difference: Difference | undefined,
): boolean =>
  mark === "deleted" ||
  (mark !== undefined &&
    (difference ? difference.missing === 0 : text !== undefined));

/** In how many places a text is different. What goes and what comes instead are next to each other, and look like one. */
export const placesIn = ({ steps }: Difference): number =>
  steps.filter(
    (step, index) =>
      !isSame(step) && (index === 0 || isSame(steps[index - 1] ?? step)),
  ).length;

/** One that isn't as the owner last approved it. */
export interface Waiting {
  readonly spec: Listed;
  /** In how many places it's different, when there's something to compare it with. */
  readonly places: number | undefined;
  /** Why it isn't accepted together with others. The owner has to open it. */
  readonly problem: string | undefined;
}

/** Those of these specs that wait for the owner. Nothing does in a repo that's gone. */
export async function listWaiting(
  shelf: Shelf,
  specs: readonly Listed[],
): Promise<Waiting[]> {
  const waiting = specs
    .filter(({ mark, repo }) => mark !== undefined && repo.goneSince === null)
    .map((spec) => ({ spec, before: { ...spec, blob: spec.approvedBlob } }));
  const [texts, approved] = await Promise.all([
    openTexts(
      shelf,
      waiting.map(({ spec }) => spec),
      "repo",
    ),
    openTexts(
      shelf,
      waiting.map(({ before }) => before),
      "approved",
    ),
  ]);
  return waiting.map(({ spec, before }) => {
    const both = {
      mark: spec.mark,
      text: texts.get(spec),
      approved: approved.get(before),
    };
    const difference = differenceIn(both);
    return {
      spec,
      places: difference && placesIn(difference),
      problem: problemWith(both, difference, spec.path),
    };
  });
}

function problemWith(
  { mark, text, approved }: Texts,
  difference: Difference | undefined,
  path: string,
): string | undefined {
  const shown = mark === "deleted" ? approved : text;
  if (shown === undefined || difference?.missing) {
    return "can't be shown in full";
  }
  if (mark === "changed" && !difference) return "can't be compared";
  return hasHidden(`${path}\n${shown}`) ? "has hidden characters" : undefined;
}

/** What the owner saw of one spec: where it is, and the ID of what's in it, or null when it was deleted. */
export interface Seen {
  readonly place: string;
  readonly blob: string | null;
}

/** Only the starting copy can be accepted together. Later changes need their diff. */
export const isStartingSpec = ({ mark, blob, firstBlob }: Listed) =>
  mark === "new" && blob !== null && firstBlob === blob;

/**
 * Accepts all of these that are still as the owner saw them, and that they
 * didn't have to open for it. Returns how many still wait.
 */
export async function acceptSeen(
  shelf: Shelf,
  seen: readonly Seen[],
): Promise<number> {
  const waiting = await listWaiting(shelf, await list(shelf, "owner"));
  const ready = new Map(
    waiting
      .filter(({ problem, spec }) => !problem && isStartingSpec(spec))
      .map(({ spec }) => [spec.place, spec.blob]),
  );
  const asked = seen.filter(({ place, blob }) => ready.get(place) === blob);
  // Only this knows what's there at that moment. Whatever comes in between stays.
  await eachOf(asked, AT_ONCE, async ({ place, blob }) => {
    await accept(shelf, place, blob);
  });
  const left = await list(shelf, "owner");
  const still = new Set(
    left.filter(({ mark }) => mark).map(({ place }) => place),
  );
  return seen.filter(({ place }) => still.has(place)).length;
}
