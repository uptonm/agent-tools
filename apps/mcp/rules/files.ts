/**
 * The owner's rules and skills are in one private repo of theirs: `rules.md` at
 * the top, and one `skills/<name>/SKILL.md` for each skill. Nothing else there
 * is read.
 */

/** Under which name the copy of that repo is kept, next to the one of the specs. */
export const RULES_FOLDER = "rules";
export const RULES_FILE = "rules.md";
export const SKILLS_FOLDER = "skills";

/** About one page. Every worker reads the rules every time. */
export const MOST_RULES = 4_000;

/** Longer than a line about when to use a skill should be. */
const MOST_IN_LINE = 200;

/** A skill's name goes into a command as it is, and whoever pushed the file picked it. */
const SKILL = /^skills\/([A-Za-z0-9][\w.-]{0,63})\/SKILL\.md$/;

/** Undefined for a file that's no skill. */
export const skillOf = (path: string): string | undefined =>
  SKILL.exec(path)?.[1];

export const isRulesPath = (path: string): boolean =>
  path === RULES_FILE || skillOf(path) !== undefined;

/** As the owner counts them: an emoji is one. */
export const lengthOf = (text: string): number => [...text.trim()].length;

const FRONT = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** What the front matter says as `description`, also when that goes over several lines. */
function described(front: string): string {
  const lines = front.split(/\r?\n/);
  const at = lines.findIndex((line) => line.startsWith("description:"));
  if (at < 0) return "";
  const first = (lines[at] ?? "").slice("description:".length).trim();
  const more: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (!/^\s/.test(line)) break;
    more.push(line.trim());
  }
  // `>` and `|` only say that the text starts on the next line.
  const value = [/^[>|][+-]?$/.test(first) ? "" : first, ...more].join(" ");
  return value.trim().replace(/^(["'])(.*)\1$/, "$2");
}

/**
 * The one line about when to use a skill: its `description`, as Claude Code and
 * Codex have it in a `SKILL.md`, or else its first line.
 */
export function lineOf(text: string): string {
  const [all = "", front = ""] = FRONT.exec(text) ?? [];
  const firstLine = text
    .slice(all.length)
    .split("\n")
    .map((line) => line.replace(/^\s*#+\s*/, "").trim())
    .find(Boolean);
  const line = (described(front) || firstLine || "")
    .replace(/\s+/g, " ")
    .trim();
  const letters = [...line];
  return letters.length > MOST_IN_LINE
    ? `${letters.slice(0, MOST_IN_LINE - 1).join("")}…`
    : line;
}
