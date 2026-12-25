import {
  DOUBLE_QUOTES,
  HIDDEN,
  SINGLE_QUOTES,
  STRIKING,
} from "../server/tricky-characters";

const UNSEEN = new RegExp(`${HIDDEN}+`, "gv");
const COVERING = new RegExp(String.raw`\p{M}{3,}|${STRIKING}+`, "gv");
const ENDING = new RegExp(DOUBLE_QUOTES, "gv");
const ENDING_TOGETHER = new RegExp(`${SINGLE_QUOTES}{2,}`, "gv");

/**
 * An agent's own words for a notification or a page's title: on one line, not
 * longer than there's room for, and in quotes that they can't end themselves.
 * Marks stacked on a letter go, because they'd cover the line above.
 */
export function quoted(words: string, most: number): string {
  const line = words
    .replace(UNSEEN, " ")
    .replace(COVERING, "")
    .replace(ENDING, "'")
    .replace(ENDING_TOGETHER, "'")
    .replace(/\s+/gu, " ")
    .trim();
  const characters = Array.from(line);
  return characters.length > most
    ? `“${characters.slice(0, most).join("").trimEnd()}…”`
    : `“${line}”`;
}
