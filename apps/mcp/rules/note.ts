import { type Accepted, acceptedRules } from "./accepted";
import { lineOf } from "./files";

// The only file of the queue that gets to the owner's rules and skills. They're
// in the text that starts a run, so nothing is saved on the machine.

/** Later ones are only named, so that no number of skills can make the text too long to start with. */
const MOST_WITH_A_LINE = 100;

const command = (name: string, runId: string) =>
  `agent-tools rules get-skill --skill ${name} --run ${runId}`;

/** The words for that, or undefined when the owner has accepted none. */
export function rulesNote(
  { rules, skills }: Accepted,
  runId: string,
): string | undefined {
  if (!rules && skills.length === 0) return undefined;
  const listed = skills.slice(0, MOST_WITH_A_LINE);
  const rest = skills.slice(MOST_WITH_A_LINE).map(({ name }) => name);
  return [
    "The owner's rules and skills, as they accepted them in Agent Tools, follow. When two things disagree, the first of these counts: what Agent Tools says here about the run, then the task, then the repo's own AGENTS.md, then these rules and skills.",
    rules &&
      `Their rules, from here to "End of their rules":\n\n${rules}\n\nEnd of their rules.`,
    listed.length > 0 &&
      "Their skills. Each says how one kind of work is done. Before you do work that one is for, read the whole of it with its command, and do what it says:",
    ...listed.map(
      ({ name, text }) => `${name}: ${lineOf(text)}\n${command(name, runId)}`,
    ),
    rest.length > 0 &&
      `More skills, read the same way with their names: ${rest.join(", ")}.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export const noteOnRules = async (
  userId: string,
  runId: string,
): Promise<string | undefined> => rulesNote(await acceptedRules(userId), runId);
