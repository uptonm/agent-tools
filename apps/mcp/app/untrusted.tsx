import { Fragment, type ReactNode } from "react";
import { HIDDEN, STRIKING } from "../server/tricky-characters";
import "./untrusted.css";

/** Longer than this is folded, so what comes after stays in reach. */
const SHOWN_CHARACTERS = 600;
const SHOWN_LINES = 12;
/** Longer than this isn't sent at all, so nobody can make a page too large to open. */
const MOST_CHARACTERS = 20_000;

/**
 * What can fool a reader: characters that nobody can see or that turn the text
 * around, marks stacked on one letter or striking it out, and gaps wide enough to hide what
 * follows. Emoji come first, because some hold such characters.
 */
const PARTS = new RegExp(
  String.raw`(?<emoji>\p{RGI_Emoji})|(?<hidden>[${HIDDEN}--[\n\t]]+)|(?<stacked>\p{M}{5,}|${STRIKING}+)|(?<spaces>[\p{Zs}\t]{20,})|(?<lines>\n(?:[\p{Zs}\t]*\n){4,})`,
  "gv",
);

const count = (many: number, one: string) =>
  `${many.toLocaleString("en")} ${one}${many === 1 ? "" : "s"}`;

/** Such as "U+202E", for the first few. */
function codesOf(text: string): string {
  const codes = Array.from(
    text,
    (character) =>
      `U+${character.codePointAt(0)?.toString(16).toUpperCase().padStart(4, "0")}`,
  );
  return codes.slice(0, 4).join(" ") + (codes.length > 4 ? " ..." : "");
}

function explain(found: Record<string, string | undefined>) {
  const { hidden, stacked, spaces, lines } = found;
  if (hidden) {
    const many = Array.from(hidden).length;
    return `${count(many, "hidden character")}: ${codesOf(hidden)}`;
  }
  if (stacked) return count(Array.from(stacked).length, "stacked mark");
  if (spaces) return count(spaces.length, "space");
  if (lines) return count(lines.split("\n").length - 2, "empty line");
}

/** The text, with a mark in place of everything that could fool a reader. */
function markUp(text: string): ReactNode[] {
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

const INLINE = String.raw`\\(?<escaped>[!-\/:-@\[-\`\{-~])|\*\*(?=\S)(?<bold>(?:\\.|[^*\\\n])+)(?<=\S)\*\*|(?<!!)\[(?<words>(?:\\.|[^\[\]\\\n])+)\]\((?<address>[^\(\)\s]+)\)`;
const INSIDE = new RegExp(INLINE, "g");
const MARKDOWN = new RegExp(
  String.raw`^#{1,6} +(?=\S)(?<heading>.+)$|^(?<indent> *)[*+\-] +(?=\S)|${INLINE}`,
  "gm",
);

/**
 * Markdown in plain text: headings and bold words are bold, a list has points,
 * and a link is its words and its address. All else stays as it was written,
 * so nothing is out of sight.
 */
function markUpMarkdown(text: string, signs = MARKDOWN): ReactNode[] {
  const inside = (words = "") => markUpMarkdown(words, INSIDE);
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const { 0: found, index, groups = {} } of text.matchAll(signs)) {
    const { escaped, bold, heading, indent, words, address } = groups;
    const strong = heading ?? bold;
    nodes.push(
      <Fragment key={end}>{markUp(text.slice(end, index))}</Fragment>,
      <Fragment key={`${index} sign`}>
        {escaped}
        {strong !== undefined && <strong>{inside(strong)}</strong>}
        {indent !== undefined && `${indent}• `}
        {address !== undefined && (
          <>
            {inside(words)} ({markUp(address)})
          </>
        )}
      </Fragment>,
    );
    end = index + found.length;
  }
  return [...nodes, <Fragment key="end">{markUp(text.slice(end))}</Fragment>];
}

/** Where long text is folded: after so many characters or lines, and never inside a character. */
function foldAt(text: string, shown = SHOWN_CHARACTERS): number {
  const start = Array.from(text.slice(0, shown * 2))
    .slice(0, shown)
    .join("");
  return start.split("\n").slice(0, SHOWN_LINES).join("\n").length;
}

/** Whether some of the text is out of sight at first. */
export const isFolded = (text: string) => foldAt(text) < text.length;

/** The same for Markdown, after a whole line if there is one. */
function foldMarkdownAt(text: string): number {
  const end = foldAt(text);
  const line = text.lastIndexOf("\n", end);
  return end < text.length && line > 0 ? line : end;
}

/** More than any line has room for. */
const LINE_CHARACTERS = 300;

/** As much as a line has room for, with "…" when that isn't all. */
function lineOf(text: string): ReactNode {
  const end = foldAt(text, LINE_CHARACTERS);
  return (
    <>
      {text === "" ? <mark>[empty]</mark> : markUp(text.slice(0, end))}
      {end < text.length && "…"}
    </>
  );
}

/** The same box in one line, cut with "…" where the room ends. For a row that leads to all of it. */
export const UntrustedLine = ({ text }: { text: string }) => (
  <span className="untrusted line" dir="auto">
    {lineOf(text)}
  </span>
);

/** The words that a service has for a button, on as many lines as they take. */
export const ButtonWords = ({ text }: { text: string }) => (
  <span className="own-words" dir="auto">
    {lineOf(text)}
  </span>
);

/**
 * What an agent or a machine calls itself, as plain text on one line. It can
 * be anything, "Approved by you" as well. So its weight shows where it starts and
 * ends, and an agent's Address always goes next to it.
 */
export const Name = ({ text }: { text: string }) => (
  <span className="own-name" dir="auto">
    {lineOf(text)}
  </span>
);

/** Where the approval of an agent went, or another address that's only there to read. */
export const Address = ({
  text,
  isWhole,
}: {
  text: string;
  /**
   * For where the owner decides about it: on as many lines as it takes. Its end
   * says whose it is, and an agent can have a second one after the first.
   */
  isWhole?: boolean;
}) => (
  <span className={isWhole ? "own-address whole" : "own-address"} dir="ltr">
    {isWhole ? markUp(text) : lineOf(text)}
  </span>
);

/**
 * Text that somebody else wrote, such as an agent, in a box of its own. It
 * can't leave the box, hide a part of itself or become a link. Long text is
 * folded, and says how much more there is. Very long text is cut, and says so.
 */
export function Untrusted({
  text,
  shown,
  isMarkdown,
}: {
  text: string;
  /** How many characters to show before the rest is folded. For lists, where the usual is a lot. */
  shown?: number;
  isMarkdown?: boolean;
}) {
  const lines = text.replaceAll("\r\n", "\n");
  const show = isMarkdown ? markUpMarkdown : markUp;
  const fold = isMarkdown ? foldMarkdownAt(lines) : foldAt(lines, shown);
  const rest = lines.slice(fold);
  const missing = rest.length - MOST_CHARACTERS;
  return (
    <div className="untrusted" dir="auto">
      {text === "" ? <mark>[empty]</mark> : show(lines.slice(0, fold))}
      {rest !== "" && (
        <details>
          <summary>
            Not all of it: {count(rest.length, "more character")}
          </summary>
          {show(rest.slice(0, MOST_CHARACTERS))}
          {missing > 0 && (
            <mark>[{count(missing, "more character")}, too long to show]</mark>
          )}
        </details>
      )}
    </div>
  );
}
