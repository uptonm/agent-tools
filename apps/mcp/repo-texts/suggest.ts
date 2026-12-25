import { ToolError } from "@agent-tools/internal";
import type { Outcome, Who } from "../suggestions/suggestions";
import { sectionNamed } from "../texts/link-names";
import { lookFor, NO_SUCH_SPEC } from "./for-agents";
import { placeOf, readPlace } from "./place";
import { open } from "./read";
import { specs, specsOf } from "./specs";

// What an agent or a machine does with a suggestion. `suggestions` has the
// rules: who decides, what waits, and what's saved at once.

interface Wanted {
  /** From one of the other tools, or for a new one its repo as owner/name and then its path. */
  readonly spec: string;
  readonly before?: string | undefined;
  readonly after: string;
  /** As a link to it ends on GitHub. */
  readonly section?: string | undefined;
  readonly why: string;
}

/** The place of a spec that somebody names by its repo and path. Undefined when that isn't how it's written. */
async function readName(userId: string, spec: string) {
  const [, name, path] = spec.match(/^([\w.-]+\/[\w.-]+)\/(.+)$/s) ?? [];
  if (name === undefined || path === undefined) return undefined;
  const { repos } = await lookFor(userId, name);
  const [repo] = repos;
  return repo && placeOf({ repoId: repo.repoId, path });
}

/** Why a paragraph that the owner approved can't be found, though the agent has read it here a moment ago. */
const NOT_THERE_NOW = {
  changed:
    "This paragraph isn't in the repo any more: somebody changed it there, and the owner hasn't approved that. Nothing was suggested. Wait until they have accepted it or put it back, and then read the spec again.",
  deleted:
    "The file is gone from the repo, and the owner hasn't accepted that. Nothing was suggested. Wait until they have accepted it or put it back.",
} as const;

export async function suggestChange(
  who: Who,
  setting: "ask" | "allow",
  { spec, section, ...rest }: Wanted,
) {
  const { userId } = who;
  const change = {
    ...rest,
    ...(section !== undefined && { section: sectionNamed(section) }),
  };
  const { folder } = specsOf(userId);
  const isPlace = readPlace(spec, folder) !== undefined;
  // Either way, the copy is up to date after this, if GitHub answers.
  if (isPlace) await lookFor(userId);
  const place = isPlace ? spec : await readName(userId, spec);
  const known = place ? await open(specsOf(userId), "agent", place) : undefined;
  // Nobody hears here what's in one that the owner hasn't approved.
  if (!place || (change.before !== undefined && !known)) {
    throw new ToolError("not_found", `${NO_SUCH_SPEC} Nothing was suggested.`);
  }
  try {
    return heard(await specs.suggest(who, place, change, setting));
  } catch (error) {
    const mark = known?.mark;
    const isMissing = error instanceof ToolError && error.code === "not_found";
    if (!isMissing || (mark !== "changed" && mark !== "deleted")) throw error;
    throw new ToolError("not_found", NOT_THERE_NOW[mark]);
  }
}

export const readSuggestion = async ({ userId: _, ...by }: Who, id: string) =>
  heard(await specs.outcome(by, id));

/** Its ID under the name that the tool asks for. */
const heard = ({ id, ...outcome }: Outcome) => ({ suggestion: id, ...outcome });
