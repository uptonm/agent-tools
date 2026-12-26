import { type NotAsApproved, notAsApproved } from "../repo-texts/for-agents";

// The only file of the queue that gets to the owner's specs. A worker and a
// reader have a copy of the repo, and somebody can have changed a spec there
// since it was approved. The approved version counts until a change is
// accepted, so each of the two hears at its start which specs differ.

/** With more of them, the command that lists them says it shorter. */
const MOST_NAMED = 20;

/** Goes into a command as it is. Whoever pushed a file picked its name, so any other one is only counted. */
const PLAIN = /^[\w./-]+$/;

/** The words for that, or undefined when all specs match their approved versions. `name` is as in `acme/web`. */
export function specsNote(
  { changed, unapproved, isSure }: NotAsApproved,
  name: string,
  runId?: string,
): string | undefined {
  const plain = changed.filter((place) => PLAIN.test(place));
  const named = plain.slice(0, MOST_NAMED);
  const others = changed.length - named.length;
  const run = runId ? ` --run ${runId}` : "";
  const notes = [
    changed.length > 0 &&
      "Some specs were changed or deleted in the repo, and those changes haven't been approved. Build by the approved text, and not by what the repo has, on any branch. Where the task is about one of them, read its approved text with its command:",
    named
      .map((place) => `agent-tools specs get-spec --spec ${place}${run}`)
      .join("\n"),
    others > 0 && `${others} more of them are in the list below.`,
    changed.length > 0 &&
      "Change nothing back that's on the main branch already, no spec and no code, unless the task asks for it: whether that stays is for the owner to say.",
    unapproved > 0 &&
      `Files in docs/specs that have never been approved: ${unapproved}. Go by one of those only where the task itself names it.`,
    !isSure &&
      "Agent Tools couldn't look into docs/specs just now, so there may be more unapproved changes.",
  ].filter(Boolean);
  if (notes.length === 0) return undefined;
  const list = `This lists the approved specs and which ones differ in the repo:\nagent-tools specs list-specs --repo ${name}${run}`;
  return [...notes, list].join("\n\n");
}

/** Looks at the plan's repo right now, such as `github.com/acme/web`. */
export async function noteOnSpecs(
  userId: string,
  repo: string,
  runId: string,
): Promise<string | undefined> {
  const name = repo.slice(repo.indexOf("/") + 1);
  return specsNote(await notAsApproved(userId, name), name, runId);
}
