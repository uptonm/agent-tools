import { ToolError } from "@agent-tools/internal";
import type { Passage, SavedChange } from "../db/suggestions";
import { compare, type Difference, inBoth } from "../texts/compare";
import {
  isTooLong,
  MOST_CHARACTERS,
  type Paragraph,
  paragraphsOf,
} from "../texts/paragraphs";

/** The owner reads all of it before they decide. */
const MOST_WHY = 2_000;

/** What a new text may be called, such as "docs/specs/nightly-copy.md". */
const NEW_PLACE = /^[a-z\d]+(?:[-./][a-z\d]+)*$/;
const LONGEST_PLACE = 100;

/** What an agent wants to be different in one text. */
export interface Change {
  /** The paragraph that goes, exactly as it's written. Left out for a new text. */
  readonly before?: string;
  /** What comes in its place: one paragraph or more, or nothing. */
  readonly after: string;
  /** The ID of its section, for a paragraph that's there more than once. */
  readonly section?: string;
  readonly why: string;
}

/** A text as it is now, split once for everything that's looked for in it. */
export interface Reading {
  /** Undefined when there is none. An empty one is as good as that. */
  readonly text: string | undefined;
  readonly paragraphs: readonly Paragraph[];
}

export const readingOf = (text?: string): Reading =>
  text?.trim()
    ? { text, paragraphs: paragraphsOf(text) }
    : { text: undefined, paragraphs: [] };

/** Where a change goes. */
export interface Place {
  readonly start: number;
  readonly end: number;
}

const withPlainEnds = (text: string) => text.replaceAll(/\r\n?/g, "\n");

/**
 * Without what nobody sees or means: empty lines around it, and spaces after
 * it. Half a character is saved as "\uFFFD", so that's what is checked too.
 */
const clean = (text: string) =>
  withPlainEnds(text.toWellFormed())
    .trimEnd()
    .replace(/^(?:[ \t]*\n)+/, "");

/** Every paragraph that's written like this one. */
function placesOf({ paragraphs }: Reading, before: string) {
  const wanted = clean(before);
  return paragraphs.filter(({ text }) => clean(text) === wanted);
}

const refuseSpot = (message: string) =>
  new ToolError("not_found", `${message} Nothing was suggested.`);

/**
 * The agent picks the name of a new text, and the owner reads it. So there's no
 * room in it for a sentence, or for letters that look like others.
 */
function checkNewPlace(place: string): void {
  if (place.length <= LONGEST_PLACE && NEW_PLACE.test(place)) return;
  throw new ToolError(
    "invalid_input",
    `The name of a new text has only small letters and digits, with one "-", "." or "/" between them, and up to ${LONGEST_PLACE} characters. Nothing was suggested.`,
  );
}

/** Checks what an agent wants against the text as it is now, and says in full what it's about. */
export function checkChange(
  reading: Reading,
  place: string,
  { before, after, section, why }: Change,
): SavedChange {
  if (!why.trim() || why.length > MOST_WHY) {
    throw new ToolError(
      "invalid_input",
      `Say why, in up to ${MOST_WHY.toLocaleString("en")} characters. Nothing was suggested.`,
    );
  }
  if (before === undefined) {
    if (reading.text !== undefined) {
      throw refuseSpot(
        "There's a text with this name already. Say which paragraph of it goes.",
      );
    }
    checkNewPlace(place);
    return { after: clean(after), section: "", why: why.toWellFormed() };
  }
  if (reading.text === undefined) throw refuseSpot("There's no such text.");
  const spots = placesOf(reading, before).filter(
    (paragraph) => section === undefined || paragraph.section === section,
  );
  const [spot] = spots;
  if (!spot) {
    throw refuseSpot(
      "The text has no such paragraph. Read it again, and send one paragraph, one point of a list or one row of a table, exactly as it's written.",
    );
  }
  if (spots.length > 1) {
    throw new ToolError(
      "ambiguous",
      section === undefined
        ? `This paragraph is there ${spots.length} times. Say which section it's in. Nothing was suggested.`
        : "This paragraph is there more than once in this section. Suggest a change to the one above or below it instead. Nothing was suggested.",
    );
  }
  return {
    before: clean(spot.text),
    after: clean(after),
    section: spot.section,
    why: why.toWellFormed(),
  };
}

/**
 * Where a change goes in the text as it is now. Undefined once it no longer
 * fits. The same paragraph in another section isn't what the owner saw.
 */
export function placeOf(
  reading: Reading,
  { before, section }: SavedChange,
): Place | undefined {
  if (before === undefined) {
    return reading.text === undefined ? { start: 0, end: 0 } : undefined;
  }
  const [spot, ...others] = placesOf(reading, before).filter(
    (paragraph) => paragraph.section === section,
  );
  return others.length === 0 ? spot : undefined;
}

/** With the ends of lines that the text has. */
function withLineEndOf(text: string, part: string): string {
  // One line says nothing about how the others end.
  if (!/[\r\n]/.test(text)) return part;
  const lineEnd = text.includes("\r\n") ? "\r\n" : "\n";
  return withPlainEnds(part).replaceAll("\n", lineEnd);
}

/** The whole text with the change in it. */
export function applyChange(
  { text }: Reading,
  { start, end }: Place,
  { after }: Pick<SavedChange, "after">,
): string {
  if (text === undefined) return `${after}\n`;
  const [head, tail] = [text.slice(0, start), text.slice(end)];
  if (after !== "") return head + withLineEndOf(text, after) + tail;
  // The line goes too, and only one of the gaps around it stays.
  const rest = tail.replace(/^[ \t]*(?:\r\n?|\n)/, "");
  const isAfterGap = !head || /(?:^|\n|\r(?!\n))[ \t]*(?:\r\n?|\n)$/.test(head);
  return (
    head + (isAfterGap ? rest.replace(/^(?:[ \t]*(?:\r\n?|\n))+/, "") : rest)
  );
}

const linesOf = (text: string) =>
  text.split("\n").map((line) => line.trimEnd());

/** Whether each new line is in the old paragraph too, in the same order. So nothing new is there to look for. */
export function onlyLeavesOut({
  before,
  after,
}: Pick<SavedChange, "before" | "after">): boolean {
  if (before === undefined) return false;
  const old = linesOf(before);
  let next = 0;
  return linesOf(after)
    .filter((line) => line !== "")
    .every((line) => {
      const found = old.indexOf(line, next);
      next = found + 1;
      return found >= 0;
    });
}

/**
 * Whether what goes is out of a text, and nothing else has come in its place.
 * `base` is the text that the site took it out of. So this compares what the
 * site made of that with the text: what's left of the paragraph is there and
 * has nothing more in it, or there are no more paragraphs in its place than the
 * site left. Whoever changes one next to it doesn't matter.
 */
function isLeftOut(text: string, change: SavedChange, base: string): boolean {
  const { before = "", after, section } = change;
  const reading = readingOf(withPlainEnds(base));
  const place = placeOf(reading, change);
  if (!place) return false;
  const ours = readingOf(applyChange(reading, place, change));
  const theirs = readingOf(text);
  const stillIn = (one: Reading) =>
    placesOf(one, before).filter((each) => each.section === section).length;
  if (stillIn(theirs) > stillIn(ours)) return false;

  const written = ({ paragraphs }: Reading) =>
    paragraphs.map((paragraph) => linesOf(paragraph.text).join("\n"));
  const same = inBoth(written(ours), written(theirs));
  const end = place.start + after.length;
  const left = [...ours.paragraphs.entries()].filter(
    ([, paragraph]) => paragraph.start < end && paragraph.end > place.start,
  );
  if (left.length > 0) {
    const places = new Map(same);
    return left.every(([index, paragraph]) => {
      const found = theirs.paragraphs[places.get(index) ?? -1];
      return found?.section === paragraph.section;
    });
  }
  const above = ours.paragraphs.filter(({ start }) => start < end).length - 1;
  const [first, theirFirst] = same.findLast(([index]) => index <= above) ?? [
    -1, -1,
  ];
  const [last, theirLast] = same.find(([index]) => index > above) ?? [
    ours.paragraphs.length,
    theirs.paragraphs.length,
  ];
  return theirLast - theirFirst <= last - first;
}

/**
 * Whether a text has a change that the owner said yes to: its new lines, one
 * after the other, in the section where they saw it. A new text has to be all
 * there is.
 *
 * It goes by lines, because what comes can make one paragraph with what's below.
 * When it only leaves something out, its lines are in the old paragraph too, so
 * there they don't count, and `isLeftOut` looks at what's around them.
 */
export function isChangeIn(text: string, change: SavedChange): boolean {
  const { before, after, section, base } = change;
  const reading = readingOf(withPlainEnds(text));
  const { paragraphs } = reading;
  if (reading.text === undefined) return false;
  if (before === undefined) return clean(reading.text) === after;
  if (base !== undefined) return isLeftOut(reading.text, change, base);
  const old = placesOf(reading, before);
  if (after === "") return !old.some((one) => one.section === section);
  const lines = linesOf(reading.text);
  const wanted = linesOf(after);
  // A heading begins its own section.
  const isAnywhere = [before, after].some(
    (part) => paragraphsOf(part)[0]?.section !== "",
  );
  const paragraphAt = (line: number) => {
    const above = reading.text?.split("\n", line).join("\n").length ?? 0;
    return paragraphs.findLast(({ start }) => start <= above + 1);
  };
  return lines.some((_, from) => {
    if (!wanted.every((line, index) => lines[from + index] === line)) {
      return false;
    }
    const first = paragraphAt(from);
    if (!first || !(isAnywhere || first.section === section)) return false;
    const isInside = first === paragraphAt(from + wanted.length - 1);
    return !(isInside && old.includes(first));
  });
}

/** The same change in another version of the text, such as the one that the owner approved last. A new text is always all there is. */
export function addChange(
  text: string | undefined,
  change: SavedChange,
): string | undefined {
  const reading = readingOf(change.before === undefined ? undefined : text);
  const place = placeOf(reading, change);
  return place && applyChange(reading, place, change);
}

type Undo = NonNullable<SavedChange["undo"]>;

/**
 * What it takes to put a change back later, when more has changed around it:
 * the whole paragraphs that it's in, up to the next one, as they were and as
 * they are with it. A change that only takes something out has the one above it
 * there, or else the one below. Otherwise nobody could tell where it was. For a
 * new text, it's all of it, and there's nothing that it was before.
 */
export function undoOf(
  reading: Reading,
  { start, end }: Place,
  change: Pick<SavedChange, "after">,
): Undo | undefined {
  const { text = "", paragraphs } = reading;
  const next = readingOf(applyChange(reading, { start, end }, change));
  if (next.text === undefined) return undefined;
  if (reading.text === undefined) {
    return { is: { text: next.text, section: "" } };
  }
  /** What comes after the change is the same in both, but not at the same place. */
  const moved = text.length - next.text.length;
  const newEnd = Math.max(start, end - moved);
  // Also what was two paragraphs before, with the one between them that's gone.
  const isIn = (one: Paragraph) => one.start < newEnd && one.end > start;
  const last =
    next.paragraphs.findLast(isIn) ??
    next.paragraphs.findLast((one) => one.end <= start);
  const first = next.paragraphs.find(isIn) ?? last;
  // Without one, the change took away what was on top.
  const from = first?.start ?? start;
  const below = next.paragraphs.find(
    (one) => one.start >= Math.max(newEnd, last?.end ?? 0),
  );
  const to = (first ? below?.start : below?.end) ?? next.text.length;
  const sectionAt = (all: readonly Paragraph[]) =>
    all.find((one) => one.start >= from)?.section ?? "";
  return {
    was: { text: text.slice(from, to + moved), section: sectionAt(paragraphs) },
    is: {
      text: next.text.slice(from, to),
      section: sectionAt(next.paragraphs),
    },
  };
}

/** The empty lines below a paragraph, with the end of its own line. */
const GAP = /(?:(?:\r\n?|\n)[ \t]*)+$/;

const withoutGap = (text: string) => text.replace(GAP, "");

/** Where a text has exactly these paragraphs, whatever is below them. Undefined when it doesn't, or when they're there more than once and nobody can tell which ones are meant. */
function spotOf(
  { text = "", paragraphs }: Reading,
  passage: Passage,
): Place | undefined {
  const wanted = withLineEndOf(text, withoutGap(passage.text));
  const ends = new Set(paragraphs.map(({ end }) => end));
  const [spot, ...others] = paragraphs
    .filter(
      ({ start, section }) =>
        section === passage.section &&
        text.startsWith(wanted, start) &&
        ends.has(start + wanted.length),
    )
    .map(({ start }) => ({ start, end: start + wanted.length }));
  return others.length === 0 ? spot : undefined;
}

/** A text without a change that was saved in it, or no text at all for one that was new. `already` when it's out, and `changed` when something else is in its place by now. */
export type PutBack =
  { readonly text: string | undefined } | "already" | "changed";

export function putBackIn(
  text: string | undefined,
  { was, is }: Undo,
): PutBack {
  const reading = readingOf(text);
  const { text: now } = reading;
  if (was === undefined) {
    if (now === undefined) return "already";
    return clean(now) === clean(is.text) ? { text: undefined } : "changed";
  }
  if (now === undefined) return "changed";
  const out = () => spotOf(reading, was) && ("already" as const);
  const back = () => {
    const spot = spotOf(reading, is);
    if (!spot) return undefined;
    const { start } = spot;
    const whole = withLineEndOf(now, is.text);
    const hasGap = now.startsWith(whole, start);
    // Something else can stand below it by now, and then it keeps its own gap.
    const [end, old] = hasGap
      ? [start + whole.length, was.text]
      : [spot.end, withoutGap(was.text)];
    return {
      text: now.slice(0, start) + withLineEndOf(now, old) + now.slice(end),
    };
  };
  // What was left out had something next to it that's still there, also once
  // it's back. So that has to be looked for first.
  const tries = was.text.includes(withoutGap(is.text))
    ? [out, back]
    : [back, out];
  for (const look of tries) {
    const found = look();
    if (found) return found;
  }
  return "changed";
}

/**
 * What the owner is shown of a suggestion. Its page has to use this too. With
 * other settings, a page has room for less, and they'd say yes to more than
 * they could read.
 */
export const differenceOf = (before: string, after: string): Difference =>
  compare(before, after);

/** Whether a page has room for all of it. The owner can't say yes to what they can't read. */
export const canBeShown = ({ text = "" }: Reading, after: string): boolean =>
  !isTooLong(after) && differenceOf(text, after).missing === 0;

/** Refuses what changes nothing, what leaves nothing, and what the owner couldn't read in full. */
export function checkResult(reading: Reading, after: string): void {
  const refuse = (message: string) =>
    new ToolError("invalid_input", `${message} Nothing was suggested.`);
  if (after === reading.text)
    throw refuse("The text says exactly this already.");
  if (!after.trim()) throw refuse("Nothing would be left in the text.");
  if (isTooLong(after)) {
    throw refuse(
      `The text would be longer than ${MOST_CHARACTERS.toLocaleString("en")} characters, and the owner couldn't read all of it.`,
    );
  }
  if (!canBeShown(reading, after)) {
    throw refuse(
      "That's too much at once, and the owner couldn't read all of it. Suggest a part of it first.",
    );
  }
}
