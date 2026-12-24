/** Without vowels, so no words. None looks like a digit or like another one. */
export const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
export const LENGTH = 8;

/** As people read and compare it. */
export const inTwoHalves = (code: string) =>
  `${code.slice(0, 4)}-${code.slice(4)}`;

/** A code as somebody typed it, or as it's in a link. Undefined when it can't be one. */
export function readCode(typed: string): string | undefined {
  const code = typed.toUpperCase().replace(/[\s-]/g, "");
  const isCode =
    code.length === LENGTH && [...code].every((each) => LETTERS.includes(each));
  return isCode ? inTwoHalves(code) : undefined;
}
