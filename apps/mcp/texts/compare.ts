import {
  MOST_CHARACTERS,
  type Paragraph,
  type Part,
  paragraphsOf,
} from "./paragraphs";

/** Some of a paragraph's text, and whether the other version has it too. */
export interface Piece {
  readonly text: string;
  readonly isChanged: boolean;
}

/** One paragraph of the new text, or one that's gone from the old. */
export interface Step {
  /** Undefined when the paragraph is new. */
  readonly before?: Paragraph;
  /** Undefined when it's gone. */
  readonly after?: Paragraph;
  /** For a paragraph that changed: both versions, in pieces. */
  readonly words?: { readonly goes: Piece[]; readonly comes: Piece[] };
}

/** What a page can hold: changed paragraphs, and pieces of one of them. */
const MOST_CHANGES = 5_000;
const MOST_PIECES = 1_000;

/** With more changes than this, only what's there once on both sides is matched. */
const MOST_EDITS = 600;
/** The same for all pairs of paragraphs together, in steps of looking for them. */
const MOST_STEPS = 10_000_000;
/** How far ahead to look for the new version of a paragraph. */
const NEAR = 10;
/** Below this, it's another paragraph and not a new version of it. */
const ALIKE = 0.4;

/** Written without spaces, so each sign counts as a word. */
const SIGN = String.raw`[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]`;
const LETTER = String.raw`[[\p{L}\p{M}\p{N}]--${SIGN}]`;
/**
 * A word with what's inside it, such as "2:00" or "don't", a run of spaces, or
 * any other character.
 */
const WORDS = new RegExp(
  String.raw`\p{RGI_Emoji}|\s+|${SIGN}|${LETTER}+(?:[^\s\p{L}\p{M}\p{N}]+${LETTER}+)*|[^]`,
  "gv",
);

const splitWords = (text: string): string[] => text.match(WORDS) ?? [];

const isWord = (text: string) => /[\p{L}\p{N}]/u.test(text);

type Match = readonly [a: number, b: number];

/** What's there exactly once on both sides, as long as it's in the same order. */
function anchors(a: readonly string[], b: readonly string[]): Match[] {
  const once = (all: readonly string[]) => {
    const places = new Map<string, number>();
    for (const [place, text] of all.entries()) {
      places.set(text, places.has(text) ? -1 : place);
    }
    return places;
  };
  const inB = once(b);
  const pairs = [...once(a)].flatMap(([text, place]): Match[] => {
    const other = inB.get(text) ?? -1;
    return place >= 0 && other >= 0 ? [[place, other]] : [];
  });
  // The longest run of pairs that also rises in `b`.
  const ends: number[] = [];
  const previous: number[] = [];
  for (const [index, [, place]] of pairs.entries()) {
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((pairs[ends[middle] ?? 0]?.[1] ?? 0) < place) low = middle + 1;
      else high = middle;
    }
    previous[index] = ends[low - 1] ?? -1;
    ends[low] = index;
  }
  const run: Match[] = [];
  for (let index = ends.at(-1) ?? -1; index >= 0; ) {
    const pair = pairs[index];
    if (pair) run.push(pair);
    index = previous[index] ?? -1;
  }
  return run.reverse();
}

/** What's left of `MOST_STEPS`. */
interface Effort {
  left: number;
}

/** Myers' way to the fewest edits. Undefined when there are too many. */
function fewestEdits(
  a: readonly string[],
  b: readonly string[],
  effort: Effort,
): Match[] | undefined {
  const middle = MOST_EDITS + 1;
  const reached = new Int32Array(2 * middle + 1);
  const steps: Int32Array[] = [];
  const comesFromAbove = (from: Int32Array, edits: number, k: number) =>
    k === -edits ||
    (k !== edits && (from[middle + k - 1] ?? 0) < (from[middle + k + 1] ?? 0));

  for (let edits = 0; edits <= MOST_EDITS && effort.left > 0; edits++) {
    effort.left -= edits + 1;
    steps.push(reached.slice(middle - edits - 1, middle + edits + 2));
    for (let k = -edits; k <= edits; k += 2) {
      let x = comesFromAbove(reached, edits, k)
        ? (reached[middle + k + 1] ?? 0)
        : (reached[middle + k - 1] ?? 0) + 1;
      while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++;
      reached[middle + k] = x;
      if (x >= a.length && x - k >= b.length) return walkBack(steps, a, b);
    }
  }
}

/** From the end to the start, over the steps that `fewestEdits` took. */
function walkBack(
  steps: readonly Int32Array[],
  a: readonly string[],
  b: readonly string[],
): Match[] {
  const matches: Match[] = [];
  let [x, y] = [a.length, b.length];
  for (let edits = steps.length - 1; edits >= 0; edits--) {
    // Each step only kept its own part of the numbers, with 0 in the middle.
    const at = (k: number) => steps[edits]?.[edits + 1 + k] ?? 0;
    const k = x - y;
    const isDown = k === -edits || (k !== edits && at(k - 1) < at(k + 1));
    const from = edits === 0 ? 0 : isDown ? at(k + 1) : at(k - 1) + 1;
    while (x > from) matches.push([--x, --y]);
    if (isDown) y--;
    else x--;
  }
  return matches.reverse();
}

/** The places of what both have, in order. Long lists stay fast, and may then miss some. */
export function inBoth(
  a: readonly string[],
  b: readonly string[],
  effort: Effort = { left: MOST_STEPS },
): Match[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  const most = Math.min(a.length, b.length) - start;
  while (end < most && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;

  // What the other side doesn't have at all can't match, and would only cost time.
  const candidates = (
    all: readonly string[],
    other: readonly string[],
  ): { places: number[]; texts: string[] } => {
    const known = new Set(other.slice(start, other.length - end));
    const places: number[] = [];
    for (let place = start; place < all.length - end; place++) {
      if (known.has(all[place] ?? "")) places.push(place);
    }
    return { places, texts: places.map((place) => all[place] ?? "") };
  };
  const [ours, theirs] = [candidates(a, b), candidates(b, a)];
  const between =
    fewestEdits(ours.texts, theirs.texts, effort) ??
    anchors(ours.texts, theirs.texts);
  return [
    ...Array.from({ length: start }, (_, place): Match => [place, place]),
    ...between.map(
      ([x, y]): Match => [ours.places[x] ?? 0, theirs.places[y] ?? 0],
    ),
    ...Array.from(
      { length: end },
      (_, place): Match => [a.length - end + place, b.length - end + place],
    ),
  ];
}

/** What's between two changed words and isn't a word itself belongs to the change. */
function pieces(words: readonly string[], same: ReadonlySet<number>): Piece[] {
  const isChanged = words.map((_, place) => !same.has(place));
  let last = -1;
  for (const [place, word] of words.entries()) {
    if (isChanged[place]) {
      if (last >= 0) isChanged.fill(true, last, place);
      last = place;
    } else if (isWord(word)) last = -1;
  }
  const joined: { text: string; isChanged: boolean }[] = [];
  for (const [place, text] of words.entries()) {
    const previous = joined.at(-1);
    const changed = isChanged[place] ?? false;
    if (previous?.isChanged === changed) previous.text += text;
    else joined.push({ text, isChanged: changed });
  }
  if (joined.length <= MOST_PIECES) return joined;
  return [{ text: words.join(""), isChanged: true }];
}

const hasCode = ({ token, parts }: Part): boolean =>
  /^(fence|code_block)$/.test(token.type) || parts.some(hasCode);

/**
 * What counts in a paragraph. The two ways to end a line mean the same, but not
 * for what runs the code in it.
 */
const meaningOf = ({ part, text }: Paragraph) =>
  !part || hasCode(part) ? text : text.replaceAll("\r\n", "\n");

/** Both versions of one paragraph, with the words that changed. */
function compareWords(before: Paragraph, after: Paragraph, effort: Effort) {
  const wordsOf = (paragraph: Paragraph) => splitWords(meaningOf(paragraph));
  const [goes, comes] = [wordsOf(before), wordsOf(after)];
  // There, a line may break in another place. Anywhere else, spaces say what belongs to what.
  const isProse = [before, after].every(
    ({ part }) => part?.token.type === "paragraph_open",
  );
  const keys = (words: string[]) =>
    isProse ? words.map((word) => (word === "\n" ? " " : word)) : words;
  const same = inBoth(keys(goes), keys(comes), effort);
  return {
    goes: pieces(goes, new Set(same.map(([place]) => place))),
    comes: pieces(comes, new Set(same.map(([, place]) => place))),
  };
}

type Bag = { readonly words: Map<string, number>; readonly size: number };

function bagOf(paragraph: Paragraph): Bag {
  const words = new Map<string, number>();
  let size = 0;
  for (const word of splitWords(paragraph.text).filter(isWord)) {
    words.set(word, (words.get(word) ?? 0) + 1);
    size++;
  }
  return { words, size };
}

/** From 0 to 1, how many words two paragraphs share. */
function alike(a: Bag, b: Bag): number {
  let shared = 0;
  for (const [word, times] of a.words) {
    shared += Math.min(times, b.words.get(word) ?? 0);
  }
  return (2 * shared) / Math.max(a.size + b.size, 1);
}

/** Between two paragraphs that stayed: finds the new version of each one that's gone. */
function* compareStretch(
  gone: readonly Paragraph[],
  added: readonly Paragraph[],
  effort: Effort,
): Generator<Step> {
  const bags = added.map(bagOf);
  let next = 0;
  for (const before of gone) {
    const bag = bagOf(before);
    let [best, found] = [ALIKE, -1];
    for (
      let place = next;
      place < Math.min(next + NEAR, added.length);
      place++
    ) {
      const other = bags[place];
      const score = other ? alike(bag, other) : 0;
      if (score > best) [best, found] = [score, place];
    }
    const after = added[found];
    if (!after) {
      yield { before };
      continue;
    }
    for (const other of added.slice(next, found)) yield { after: other };
    // The second point of a list that's now the third, and still says "2.".
    if (before.text === after.text) yield { before, after };
    else yield { before, after, words: compareWords(before, after, effort) };
    next = found + 1;
  }
  for (const after of added.slice(next)) yield { after };
}

/**
 * In a list that counts from 1, a number only says at which place a point is. If
 * that did count here, a new point would change all that follow.
 */
function keyOf(paragraph: Paragraph): string {
  const key = meaningOf(paragraph);
  const { part, within } = paragraph;
  const isPlace =
    within?.part.token.type === "ordered_list_open" &&
    part?.token.info === String(within.place + 1);
  // No paragraph starts with an empty line, so this is never the same as another one.
  return isPlace ? key.replace(/^([ \t]*)\d+/, "\n$1") : key;
}

/** Every paragraph of both versions is in one step, in the order to read them. */
function stepsOf(before: string, after: string): Step[] {
  const [old, now] = [paragraphsOf(before), paragraphsOf(after)];
  const steps: Step[] = [];
  const effort = { left: MOST_STEPS };
  let [x, y] = [0, 0];
  for (const [a, b] of [
    ...inBoth(old.map(keyOf), now.map(keyOf), effort),
    [old.length, now.length] as const,
  ]) {
    // One by one: Node can't take a hundred thousand at once.
    const stretch = compareStretch(old.slice(x, a), now.slice(y, b), effort);
    for (const step of stretch) {
      steps.push(step);
    }
    if (a < old.length) steps.push({ before: old[a], after: now[b] });
    [x, y] = [a + 1, b + 1];
  }
  return steps;
}

/** Whether a step is a paragraph that stayed as it was. */
export const isSame = ({ before, after, words }: Step) =>
  before !== undefined && after !== undefined && !words;

/** What's different between two versions of a text, for `Changes` to show. */
export interface Difference {
  readonly before: string;
  readonly after: string;
  /** All paragraphs, with those that stay. */
  readonly steps: readonly Step[];
  /** What the page shows of them. */
  readonly shown: readonly Step[];
  /** Whether that's also what stays, so that the whole new text is there. */
  readonly isWhole: boolean;
  /** How many more there are to show. Unless it's 0, nobody may say yes to this. */
  readonly missing: number;
}

const lengthOf = ({ before, after }: Step) =>
  (before?.text.length ?? 0) + (after?.text.length ?? 0);

/** How many of these a page can hold. */
function fitting(steps: readonly Step[]): number {
  let [length, changes] = [0, 0];
  const end = steps.findIndex((step) => {
    length += lengthOf(step);
    if (!isSame(step)) changes++;
    return length > 2 * MOST_CHARACTERS || changes > MOST_CHANGES;
  });
  return end < 0 ? steps.length : end;
}

/** Compares two versions of a text: by paragraph first, and then by word. */
export function compare(
  before: string,
  after: string,
  { isWhole = false } = {},
): Difference {
  const steps = stepsOf(before, after);
  const wanted = isWhole ? steps : steps.filter((step) => !isSame(step));
  const shown = wanted.slice(0, fitting(wanted));
  const missing = wanted.length - shown.length;
  return { before, after, steps, shown, isWhole, missing };
}
