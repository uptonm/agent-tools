/** The rules and skills of the house that isn't there, in its private repo. */

export const RULES_REPO = "example/instructions";

const RULES = `# How I like things

- Write to me in everyday words.
- Ask before you delete anything.
`;

const RELEASE_NOTES = `---
name: release-notes
description: How to write release notes for the house's own apps
---

# Release notes

One line for each change, in words that anybody at home understands.
`;

/** What the owner accepted. */
export const RULES_FIRST: Record<string, string> = {
  "rules.md": RULES,
  "skills/release-notes/SKILL.md": RELEASE_NOTES,
};

/** What an agent has pushed since, so it waits. */
export const RULES_NEWS: Record<string, string> = {
  "rules.md": `${RULES}- End every report with what you didn't check.\n`,
};
