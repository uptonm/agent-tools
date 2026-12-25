import { type Paragraph, type Part, paragraphsOf, wordsOf } from "./paragraphs";

/** How much of a paragraph is shown around what was found. */
const AROUND = 80;
const MOST_SHOWN = 240;
/** The same letters written in another way, so `cafe` finds `Café`. */
const MARKS = /\p{M}/gu;

/** A section that has what somebody looks for. */
export interface Found {
  /** What its link ends with. Empty for what's above the first heading. */
  readonly section: string;
  /** Empty above the first heading. */
  readonly heading: string;
  /** The paragraph in it that fits best, or a part of that. */
  readonly line: string;
}

interface Section {
  readonly id: string;
  readonly heading: string;
  readonly paragraphs: readonly { words: string; all: string }[];
}

const plain = (text: string) =>
  text.normalize("NFKD").replaceAll(MARKS, "").toLowerCase();

/** What somebody looks for, one word at a time. */
export const wordsIn = (query: string): string[] => [
  ...new Set(plain(query).split(/\s+/).filter(Boolean)),
];

/** A part of a line, for showing where the words are in it. */
export interface Bit {
  readonly text: string;
  readonly isFound: boolean;
}

/** All of a line in parts, by what somebody looks for. */
export function bitsOf(line: string, words: readonly string[]): Bit[] {
  // One letter can become several, or none, in the text that's looked through.
  const letters = Array.from(line);
  const from: number[] = [];
  let all = "";
  for (const [index, letter] of letters.entries()) {
    const own = plain(letter);
    for (let at = 0; at < own.length; at++) from.push(index);
    all += own;
  }
  const found = new Set<number>();
  for (const word of words) {
    if (!word) continue;
    for (let at = all.indexOf(word); at >= 0; at = all.indexOf(word, at + 1)) {
      const last = from[at + word.length - 1] ?? 0;
      for (let each = from[at] ?? 0; each <= last; each++) found.add(each);
    }
  }
  const bits: { text: string; isFound: boolean }[] = [];
  for (const [index, letter] of letters.entries()) {
    // An accent of its own belongs to the letter before it.
    const isAccent = plain(letter) === "" && found.has(index - 1);
    if (isAccent) found.add(index);
    const isFound = found.has(index);
    const last = bits.at(-1);
    if (last?.isFound === isFound) last.text += letter;
    else bits.push({ text: letter, isFound });
  }
  return bits;
}

const hasAll = (text: string, words: readonly string[]) =>
  words.every((word) => text.includes(word));

/** What a reader sees of it, without Markdown's signs. */
function seenIn({ token, parts }: Part): string {
  if (token.type === "inline") {
    return (token.children ?? [])
      .map(({ type, content }) => (/break$/.test(type) ? " " : content))
      .join("");
  }
  return parts.length > 0 ? parts.map(seenIn).join(" ") : token.content;
}

const withPlainSpaces = (text: string) => text.replaceAll(/\s+/g, " ").trim();

function sectionsOf(text: string): Section[] {
  const sections: Section[] = [];
  const add = (id: string, heading: string, paragraphs: Paragraph[]) =>
    sections.push({
      ...{ id, heading },
      paragraphs: paragraphs.map((paragraph) => {
        const words = withPlainSpaces(
          paragraph.part ? seenIn(paragraph.part) : paragraph.text,
        );
        // Also as it's written, for an address that only a link has.
        return { words, all: plain(`${words}\n${paragraph.text}`) };
      }),
    });
  const open: { id: string; heading: string; paragraphs: Paragraph[] }[] = [
    { id: "", heading: "", paragraphs: [] },
  ];
  for (const paragraph of paragraphsOf(text)) {
    const { part, section } = paragraph;
    if (part?.id !== undefined) {
      open.push({ id: section, heading: wordsOf(part), paragraphs: [] });
    } else open.at(-1)?.paragraphs.push(paragraph);
  }
  for (const { id, heading, paragraphs } of open) add(id, heading, paragraphs);
  return sections;
}

/** The part of a paragraph around the first of the words. */
function cutAround(line: string, words: readonly string[]): string {
  if (line.length <= MOST_SHOWN) return line;
  // Its letters can take up more or less room than in `line`, so it's only about there.
  const looked = plain(line);
  const places = words.map((word) => looked.indexOf(word));
  const at = Math.min(line.length, ...places.filter((place) => place >= 0));

  // At a space, if there's one close by.
  const early = at < line.length ? Math.max(0, at - AROUND) : 0;
  const before = early > 0 ? line.indexOf(" ", early) + 1 : 0;
  const start = before > 0 && before <= at ? before : early;
  const late = start + MOST_SHOWN;
  const after = late < line.length ? line.lastIndexOf(" ", late) : line.length;
  const end = after > at ? after : late;
  const shown = line.slice(start, end).toWellFormed();
  return `${start > 0 ? "… " : ""}${shown}${end < line.length ? " …" : ""}`;
}

/**
 * Every section that has all the words, in any order, capital or not. What's
 * in `about`, such as the title of the text, counts for each of its sections.
 * When only that has them, it's the text as a whole.
 */
export function findIn(
  text: string,
  words: readonly string[],
  about: string,
): Found[] {
  if (words.length === 0) return [];
  const known = plain(about);
  const wanted = words.filter((word) => !known.includes(word));
  const isIn = (all: string) =>
    hasAll(all, wanted) && words.some((word) => all.includes(word));

  const sections = sectionsOf(text);
  const found = sections.flatMap(({ id, heading, paragraphs }): Found[] => {
    const whole = [plain(heading), ...paragraphs.map(({ all }) => all)];
    if (!isIn(whole.join("\n"))) return [];
    const count = (all: string) =>
      words.filter((word) => all.includes(word)).length;
    const [best] = paragraphs.toSorted(
      (one, other) => count(other.all) - count(one.all),
    );
    return [
      { section: id, heading, line: cutAround(best?.words ?? "", words) },
    ];
  });
  if (found.length > 0 || wanted.length > 0) return found;
  const [first] = sections.flatMap(({ paragraphs }) => paragraphs);
  return [
    { section: "", heading: "", line: cutAround(first?.words ?? "", words) },
  ];
}
