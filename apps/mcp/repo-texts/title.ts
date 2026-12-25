import type { About } from "../db/repo-texts";
import { paragraphsOf, wordsOf } from "../texts/paragraphs";

const MOST_CHARACTERS = 200;
/** Neither `#7`, `@somebody` nor `[skip ci]`, because GitHub does something with those in a commit. */
const PLAIN = /^(?:[\p{L}\p{N} ,.'&]|(?<=\p{L})-(?=\p{L})){1,60}$/u;

/** `docs/specs/home-box.md` becomes "Home box". */
function titleFromPath(path: string): string {
  const name = path.split("/").at(-1)?.replace(/\.md$/i, "") ?? path;
  const words = name.replaceAll(/[-_]+/g, " ").trim() || name;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The big heading on top of a text, if it has one. */
export function headingOf(text: string): string | null {
  const heading = paragraphsOf(text)
    .map(({ part }) => part)
    .find((part) => part?.token.type === "heading_open");
  if (heading?.token.tag !== "h1") return null;
  return wordsOf(heading).slice(0, MOST_CHARACTERS) || null;
}

/**
 * The heading that the owner approved, because anybody can have written another
 * one since. One that they never approved has only its own. Without a heading,
 * it's the name of the file.
 */
export const titleOf = ({
  path,
  approvedBlob,
  heading,
  approvedHeading,
}: Pick<
  About,
  "path" | "approvedBlob" | "heading" | "approvedHeading"
>): string =>
  (approvedBlob === null ? heading : approvedHeading) ?? titleFromPath(path);

/** The title of a commit about one text. `noun` stands for one that has no approved heading, or none of plain words. */
export const commitTitle = (
  verb: string,
  heading: string | null,
  noun: string,
) => `${verb} ${heading && PLAIN.test(heading) ? heading : `a ${noun}`}`;
