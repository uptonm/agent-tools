import { cut } from "../../text";

/** How a change reads in a refusal, for the person who has to say yes to it. */

/** More than this of a text doesn't help anyone decide. */
const MAX_TEXT = 600;
const MAX_LINES = 60;

export const count = (number: number, noun: string) =>
  `${number} ${noun}${number === 1 ? "" : "s"}`;

/** A text on lines of its own, cut when it's long. */
export function quote(text: string | null): string {
  if (!text?.trim()) return "(empty)";
  const { text: start, isTruncated } = cut(text, MAX_TEXT);
  const rest = isTruncated
    ? `\n[and ${text.length - start.length} more characters]`
    : "";
  return `${start}${rest}`;
}

const listed = (names: readonly string[]) => names.join(", ") || "none";

/** `labels from none to bug, urgent`, or nothing when they're the same. */
export function compareNames(
  what: string,
  before: readonly string[],
  after: readonly string[],
): string[] {
  const [from, to] = [listed(before), listed(after)];
  return from === to ? [] : [`${what} from ${from} to ${to}`];
}

const linesOf = (text: string) => (text === "" ? [] : text.split("\n"));

function shown(lines: readonly string[], sign: string): string[] {
  const rest = lines.length - MAX_LINES;
  return [
    ...lines.slice(0, MAX_LINES).map((line) => `${sign} ${line}`),
    ...(rest > 0 ? [`${sign} [and ${count(rest, "more line")}]`] : []),
  ];
}

/** The lines between the first and the last that differ, as they are now and as they would be. */
export function compareLines(before: string, after: string): string {
  const [old, next] = [linesOf(before), linesOf(after)];
  let start = 0;
  while (
    start < Math.min(old.length, next.length) &&
    old[start] === next[start]
  )
    start++;
  let end = 0;
  while (
    end < Math.min(old.length, next.length) - start &&
    old.at(-1 - end) === next.at(-1 - end)
  )
    end++;
  const removed = old.slice(start, old.length - end);
  const added = next.slice(start, next.length - end);
  return [
    `From line ${start + 1}, ${count(removed.length, "line")} would become ${added.length}:`,
    ...shown(removed, "-"),
    ...shown(added, "+"),
  ].join("\n");
}
