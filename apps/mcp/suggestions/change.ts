import { ToolError } from "@agent-tools/internal";
import type { SavedChange } from "../db/suggestions";
import { compare, type Difference } from "../texts/compare";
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

/** The whole text with the change in it. */
export function applyChange(
  { text }: Reading,
  { start, end }: Place,
  { after }: Pick<SavedChange, "after">,
): string {
  if (text === undefined) return `${after}\n`;
  const [head, tail] = [text.slice(0, start), text.slice(end)];
  if (after !== "") {
    const lineEnd = text.includes("\r\n") ? "\r\n" : "\n";
    return head + after.replaceAll("\n", lineEnd) + tail;
  }
  // The line goes too, and only one of the gaps around it stays.
  const rest = tail.replace(/^[ \t]*(?:\r\n?|\n)/, "");
  const isAfterGap = /(?:^|\r\n?|\n)[ \t]*(?:\r\n?|\n)$/.test(head) || !head;
  return (
    head + (isAfterGap ? rest.replace(/^(?:[ \t]*(?:\r\n?|\n))+/, "") : rest)
  );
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
