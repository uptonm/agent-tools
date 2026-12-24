import { ToolError } from "@agent-tools/internal";

/** What somebody can still read on a phone before they decide. The page shows all of this, and cuts what's longer. */
const MOST_CHARACTERS = 20_000;

/** Refuses what the owner couldn't read, because nobody should approve that. */
export function refuseUnreadable({ length }: string): void {
  if (length <= MOST_CHARACTERS) return;
  throw new ToolError(
    "invalid_input",
    `The owner has to read this before they approve it, and ${length} characters are too many. The limit is ${MOST_CHARACTERS}. It didn't run.`,
  );
}
