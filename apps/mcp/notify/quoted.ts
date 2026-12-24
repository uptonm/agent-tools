/** What nobody can see, or what turns the text around. */
const UNSEEN = /[\p{C}\p{Default_Ignorable_Code_Point}\u2800]+/gu;
const DOUBLE_QUOTES = /["\u201C-\u201F\u00AB\u00BB\u275D\u275E\uFF02]/gu;

/**
 * An agent's own words for a notification: on one line, not longer than there's
 * room for, and in quotes that they can't end themselves. Marks stacked on a
 * letter go, because they'd cover the line above.
 */
export function quoted(words: string, most: number): string {
  const line = words
    .replace(UNSEEN, " ")
    .replace(/\p{M}{3,}/gu, "")
    .replace(DOUBLE_QUOTES, "'")
    .replace(/\s+/gu, " ")
    .trim();
  const characters = Array.from(line);
  return characters.length > most
    ? `“${characters.slice(0, most).join("").trimEnd()}…”`
    : `“${line}”`;
}
