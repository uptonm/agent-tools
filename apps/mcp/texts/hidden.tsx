import type { ReactNode } from "react";
import { HIDDEN, STRIKING } from "../server/tricky-characters";

/**
 * What can fool a reader: characters that nobody can see or that turn the text
 * around, marks stacked on one letter or striking it out, and gaps wide enough to hide what
 * follows. Emoji come first, because some hold such characters.
 */
const PARTS = new RegExp(
  String.raw`(?<emoji>\p{RGI_Emoji})|(?<hidden>[${HIDDEN}--[\n\t]]+)|(?<stacked>\p{M}{5,}|${STRIKING}+)|(?<spaces>[\p{Zs}\t]{20,})|(?<lines>\n(?:[\p{Zs}\t]*\n){4,})`,
  "gv",
);

/** Such as "1,234 spaces". */
export const count = (many: number, one: string) =>
  `${many.toLocaleString("en")} ${one}${many === 1 ? "" : "s"}`;

const allCodesOf = (text: string): string[] =>
  Array.from(
    text,
    (character) =>
      `U+${character.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}`,
  );

/** Such as "U+202E", for the first few. */
export function codesOf(text: string): string {
  const codes = allCodesOf(text);
  return codes.slice(0, 4).join(" ") + (codes.length > 4 ? " ..." : "");
}

type Groups = Record<string, string | undefined>;

function explain(found: Groups) {
  const { hidden, stacked, spaces, lines } = found;
  if (hidden) {
    const many = Array.from(hidden).length;
    return `${count(many, "hidden character")}: ${codesOf(hidden)}`;
  }
  if (stacked) return count(Array.from(stacked).length, "stacked mark");
  if (spaces) return count(spaces.length, "space");
  if (lines) return count(lines.split("\n").length - 2, "empty line");
}

/** Whether some of it can't be seen, or strikes out the rest. Wide gaps don't count: many tables have them. */
export const hasHidden = (text: string): boolean =>
  Array.from(text.matchAll(PARTS)).some(
    ({ groups }) => !!groups?.hidden || !!groups?.stacked,
  );

/**
 * The text so that nothing in it is out of sight: what can't be seen as its
 * codes, such as "[U+200B U+200B]", and of all of it, because a whole message
 * fits into such characters. One also fits into gaps, so each is made of plain
 * spaces, and is only told by its size where it's told so on a page. For what
 * somebody has to see in full before an agent gets it: both get this one.
 */
export const spelledOut = (text: string): string =>
  text
    .replaceAll("\r\n", "\n")
    .replaceAll("\t", "    ")
    .replaceAll(/\p{Zs}/gu, " ")
    .replaceAll(/ +$/gm, "")
    .replaceAll(PARTS, (found, ...rest) => {
      const { hidden, stacked, lines, ...others } = rest.at(-1) as Groups;
      const unseen = hidden || stacked;
      if (unseen) return `[${allCodesOf(unseen).join(" ")}]`;
      const explanation = explain({ lines, ...others });
      if (!explanation) return found;
      return lines ? `\n[${explanation}]\n` : `[${explanation}]`;
    });

/** The text, with a mark in place of everything that could fool a reader. */
export function markUp(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const { 0: found, index, groups = {} } of text.matchAll(PARTS)) {
    const explanation = explain(groups);
    if (!explanation) continue;
    nodes.push(text.slice(end, index));
    nodes.push(<mark key={index}>[{explanation}]</mark>);
    if (groups.lines) nodes.push("\n");
    end = index + found.length;
  }
  return [...nodes, text.slice(end)];
}
