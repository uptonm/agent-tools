import { ToolError } from "@agent-tools/internal";
import type { MessageWords } from "../db/messages";
import { quoted } from "../notify/quoted";

/** As much as a lock screen shows. */
export const LONGEST_TEXT = 200;
export const LONGEST_STEPS = 2_000;
/** For each. It stands on a button. */
export const LONGEST_ANSWER = 60;
const FEWEST_ANSWERS = 2;
const MOST_ANSWERS = 4;

const refuse = (message: string) =>
  new ToolError("invalid_input", `${message} Nothing was sent.`);

/** Half a character is no text, and only the ends of lines that everybody knows are left. */
const plain = (text: string) =>
  text.toWellFormed().replaceAll(/\r\n?|[\u2028\u2029]/g, "\n");

const oneLine = (text: string) => plain(text).replaceAll(/\s+/gu, " ").trim();

/** What's left for an eye, however it's written. */
const seenAs = (text: string) => quoted(text, LONGEST_STEPS);
/** Without a letter, a number or a picture, there's nothing that says something. */
const isBlank = (text: string) =>
  !/[\p{L}\p{N}\p{Extended_Pictographic}]/v.test(seenAs(text));

/** As they come from the agent. */
export interface GivenWords {
  readonly text: string;
  readonly steps?: string | undefined;
  /** One on each line. */
  readonly answers?: string | undefined;
}

function answersIn(given: string): string[] {
  const answers = plain(given).split("\n").map(oneLine).filter(Boolean);
  if (answers.length < FEWEST_ANSWERS || answers.length > MOST_ANSWERS) {
    throw refuse(
      `A question has ${FEWEST_ANSWERS} to ${MOST_ANSWERS} answers, one on each line, and this has ${answers.length}.`,
    );
  }
  if (answers.some(({ length }) => length > LONGEST_ANSWER)) {
    throw refuse(`An answer has up to ${LONGEST_ANSWER} characters.`);
  }
  if (answers.some(isBlank)) {
    throw refuse("There's nothing to read in one of the answers.");
  }
  const looks = answers.map((each) => seenAs(each).toLowerCase());
  if (new Set(looks).size < looks.length) {
    throw refuse("Two of the answers look the same.");
  }
  return answers;
}

/** Checks what an agent wants to send, and leaves out what says nothing. */
export function wordsIn({ text, steps, answers }: GivenWords): MessageWords {
  if (isBlank(text)) throw refuse("There's nothing to read in the text.");
  const more = plain(steps ?? "")
    .trimEnd()
    .replace(/^(?:[ \t]*\n)+/, "");
  return {
    text: oneLine(text),
    ...(!isBlank(more) && { steps: more }),
    answers: answers === undefined ? [] : answersIn(answers),
  };
}
