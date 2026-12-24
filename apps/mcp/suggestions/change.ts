import { ToolError } from "@agent-tools/internal";
import type { SavedChange } from "../db/suggestions";
import { compare } from "../texts/compare";
import {
  isTooLong,
  MOST_CHARACTERS,
  type Paragraph,
  paragraphsOf,
} from "../texts/paragraphs";

/** The owner reads all of it before they decide. */
const MOST_WHY = 2_000;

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

/** Without what nobody sees or means: empty lines around it, and spaces after it. */
const clean = (text: string) =>
  withPlainEnds(text)
    .trimEnd()
    .replace(/^(?:[ \t]*\n)+/, "");

/** Every paragraph that's written like this one. */
function placesOf({ paragraphs }: Reading, before: string) {
  const wanted = clean(before);
  return paragraphs.filter(({ text }) => clean(text) === wanted);
}

const refuseSpot = (message: string) =>
  new ToolError("not_found", `${message} Nothing was suggested.`);

/** Checks what an agent wants against the text as it is now, and says in full what it's about. */
export function checkChange(
  reading: Reading,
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
    return { after: clean(after), section: "", isOnly: true, why };
  }
  if (reading.text === undefined) throw refuseSpot("There's no such text.");
  const all = placesOf(reading, before);
  const places = all.filter(
    (paragraph) => section === undefined || paragraph.section === section,
  );
  const [place] = places;
  if (!place) {
    throw refuseSpot(
      "The text has no such paragraph. Read it again, and send one paragraph, one point of a list or one row of a table, exactly as it's written.",
    );
  }
  if (places.length > 1) {
    throw new ToolError(
      "ambiguous",
      section === undefined
        ? `This paragraph is there ${places.length} times. Say which section it's in. Nothing was suggested.`
        : "This paragraph is there more than once in this section. Suggest a change to the one above or below it instead. Nothing was suggested.",
    );
  }
  return {
    before: clean(place.text),
    after: clean(after),
    section: place.section,
    isOnly: all.length === 1,
    why,
  };
}

/** Where a change goes in the text as it is now. Undefined once it no longer fits. */
export function placeOf(
  reading: Reading,
  { before, section, isOnly }: SavedChange,
): Place | undefined {
  if (before === undefined) {
    return reading.text === undefined ? { start: 0, end: 0 } : undefined;
  }
  const all = placesOf(reading, before);
  const inSection = all.filter((paragraph) => paragraph.section === section);
  if (inSection.length === 1) return inSection[0];
  // Its heading may have another name now. That's only sure if nothing else looked the same.
  return isOnly && all.length === 1 ? all[0] : undefined;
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

/** Whether a page has room for all of it. The owner can't say yes to what they can't read. */
export const canBeShown = ({ text = "" }: Reading, after: string): boolean =>
  !isTooLong(after) && compare(text, after).missing === 0;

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

/** How often a text has these lines, one after the other. */
export function timesIn(text: string, lines: string): number {
  const all = `\n${withPlainEnds(text)}\n`;
  const wanted = `\n${lines}\n`;
  let times = 0;
  let at = all.indexOf(wanted);
  while (at >= 0) {
    times++;
    at = all.indexOf(wanted, at + 1);
  }
  return times;
}
