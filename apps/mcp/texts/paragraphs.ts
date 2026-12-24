import MarkdownIt, { type Token } from "markdown-it";
import { namesForLinks } from "./link-names";

/** A longer text isn't read as Markdown, so nobody can make a page too slow to open. */
export const MOST_CHARACTERS = 200_000;
/** A short table can ask for this many empty cells, and so can other tricks. */
const MOST_TOKENS = 60_000;

/** HTML stays text. What's nested deeper than this is left out, so `Markdown` shows it as it's written. */
const markdown = new MarkdownIt({ html: false, maxNesting: 20 });

/** A part of the text, such as a list, with the parts in it. */
export interface Part {
  readonly token: Token;
  readonly parts: readonly Part[];
  /** For a heading: what its link ends with. */
  id?: string;
}

/**
 * The smallest piece of a text that a change is about: a paragraph, a heading,
 * a block of code, one point of a list or one row of a table.
 */
export interface Paragraph {
  /** As it's written, without the empty lines around it. */
  readonly text: string;
  /** Where that is in the whole text. */
  readonly start: number;
  readonly end: number;
  /** What the link of its section ends with. Empty before the first heading. */
  readonly section: string;
  /** What Markdown makes of it. Without one, it's only shown as it's written. */
  readonly part?: Part;
  /** The list or the table that it's in, and at which place. */
  readonly within?: { readonly part: Part; readonly place: number };
}

/** The lines from `from` up to `to`, before they have their text. */
interface Lines extends Pick<Paragraph, "part" | "within"> {
  readonly from: number;
  readonly to: number;
}

/** What Markdown calls a line. */
const LINE_END = /\r\n?|\n/g;

/** Facts about the text on top of it, as a skill has: `name: deploy`, between two lines of dashes. */
const FACTS = /^---[ \t]*\r?\n(?=[\w-]+:).*?\r?\n---[ \t]*(?=\r?\n|$)/s;

/** Only what Markdown calls empty. Other spaces can carry something that nobody sees. */
const isEmpty = (line = "") => !/[^ \t]/.test(line);

const linesIn = (text: string) => text.split(LINE_END).length;

/** What's written with other signs, such as `&amp;`, as a reader sees it. */
export const withoutSigns = (text: string) => markdown.utils.unescapeAll(text);

/** An address without signs such as `%C3%A9`, to read and not to open. */
export const readable = (address: string) =>
  markdown.normalizeLinkText(address);

/** The words of a heading, without its signs. */
export const wordsOf = (heading: Part): string =>
  (heading.parts[0]?.token.children ?? [])
    .map(({ type, content }) => {
      if (type === "softbreak" || type === "hardbreak") return " ";
      return type === "image" ? "" : content;
    })
    .join("")
    .trim();

/** The parser's flat list of tokens, as a tree. */
export function nest(tokens: readonly Token[]): Part[] {
  const top: Part[] = [];
  const open: Part[][] = [top];
  for (const token of tokens) {
    if (token.nesting < 0) {
      open.pop();
      continue;
    }
    const parts: Part[] = [];
    open.at(-1)?.push({ token, parts });
    if (token.nesting > 0) open.push(parts);
  }
  return top;
}

/** Also those in a quote or a list, because GitHub counts them. */
function nameHeadings(parts: readonly Part[], nameFor = namesForLinks()) {
  for (const part of parts) {
    if (part.token.type === "heading_open") part.id = nameFor(wordsOf(part));
    else nameHeadings(part.parts, nameFor);
  }
}

/** One for each point of a list and each row of a table, and one for anything else. */
function* paragraphsIn(part: Part): Generator<Lines> {
  const { type, map } = part.token;
  const isTable = type === "table_open";
  if (isTable || /^(bullet|ordered)_list_open$/.test(type)) {
    const rows = isTable
      ? part.parts.flatMap(({ parts }) => parts)
      : part.parts;
    for (const [place, row] of rows.entries()) {
      const [from, to] = row.token.map ?? [0, 0];
      // The line of dashes under a table's first row belongs to that row.
      const isFirstRow = isTable && place === 0;
      yield {
        from,
        to: isFirstRow ? to + 1 : to,
        part: row,
        within: { part, place },
      };
    }
  } else if (map) {
    yield { from: map[0], to: map[1], part };
  }
}

/** Without Markdown: what's between two empty lines. */
function* plainParagraphs(lines: readonly string[]): Generator<Lines> {
  let from = 0;
  for (let line = 0; line <= lines.length; line++) {
    if (line < lines.length && !isEmpty(lines[line])) continue;
    if (line > from) yield { from, to: line };
    from = line + 1;
  }
}

function* read(text: string, lines: readonly string[]): Generator<Lines> {
  if (text.length > MOST_CHARACTERS) return yield* plainParagraphs(lines);
  const facts = FACTS.exec(text)?.[0];
  const start = facts === undefined ? 0 : linesIn(facts);
  // Empty lines in their place, so the others keep their number.
  const rest = "\n".repeat(start) + lines.slice(start).join("\n");
  const tokens = markdown.parse(rest, {});
  if (tokens.length > MOST_TOKENS) return yield* plainParagraphs(lines);
  if (start > 0) yield { from: 0, to: start };
  const parts = nest(tokens);
  nameHeadings(parts);
  for (const part of parts) yield* paragraphsIn(part);
}

/**
 * All paragraphs of a text, in order. Every line with something on it is in
 * exactly one of them, also what Markdown would leave out, such as the address
 * of a link that nothing uses.
 */
export function paragraphsOf(text: string): Paragraph[] {
  const starts = [0];
  for (const { 0: end, index } of text.matchAll(LINE_END)) {
    starts.push(index + end.length);
  }
  const lines = text.split(LINE_END);
  const paragraphs: Paragraph[] = [];
  let next = 0;
  let section = "";

  const add = ({ from, to, part, within }: Lines) => {
    let [first, end] = [Math.max(from, next), to];
    while (first < end && isEmpty(lines[first])) first++;
    while (end > first && isEmpty(lines[end - 1])) end--;
    next = Math.max(next, to);
    if (first === end) return;
    if (part?.id !== undefined) section = part.id;
    const start = starts[first] ?? 0;
    const stop = (starts[end - 1] ?? 0) + (lines[end - 1]?.length ?? 0);
    paragraphs.push({
      text: text.slice(start, stop),
      start,
      end: stop,
      section,
      part,
      within,
    });
  };

  for (const found of read(text, lines)) {
    if (found.from > next) add({ from: next, to: found.from });
    add(found);
  }
  add({ from: next, to: lines.length });
  return paragraphs;
}
