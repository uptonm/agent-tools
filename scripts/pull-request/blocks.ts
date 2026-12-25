/**
 * Lays out many things of the same kind, so that somebody sees the first ones
 * at once and a pull request's text doesn't get longer than GitHub takes.
 */

export interface Block {
  title: string;
  text: string;
}

export interface Layout {
  /** For the pull request. */
  text: string;
  /** What didn't fit. */
  rest: Block[];
}

/** The only address with which GitHub shows a picture to somebody who isn't signed in there, such as in an app. */
export const ATTACHMENT =
  /^https:\/\/github\.com\/user-attachments\/assets\/[\w-]+$/;

/** One that only looks real, for a text whose files aren't up yet. */
export const ANY_ATTACHMENT =
  "https://github.com/user-attachments/assets/00000000-0000-0000-0000-000000000000";

/**
 * How a text names a file that it shows. Its address comes in at the end,
 * because nobody knows it before the file is up.
 */
export const keptFile = (name: string) => `kept:${name}`;
const KEPT = /\bkept:([\w.-]+)/g;
export const withAddresses = (
  text: string,
  addressOf: (file: string) => string,
) => text.replaceAll(KEPT, (_, file) => addressOf(file));
/** Each file that a text shows, once. */
export const filesIn = (text: string) => [
  ...new Set(Array.from(text.matchAll(KEPT), ([, file = ""]) => file)),
];

const lengthOf = (text: string) =>
  withAddresses(text, () => ANY_ATTACHMENT).length;

const folded = ({ title, text }: Block) =>
  `<details><summary>${title}</summary>\n\n${text}\n\n</details>`;

/** The first ones open, the next ones folded, and what's longer than `most` left over. */
export function layOut(
  blocks: readonly Block[],
  { open, most }: { open: number; most: number },
): Layout {
  const parts: string[] = [];
  const rest: Block[] = [];
  let left = most;
  for (const block of blocks) {
    const part =
      parts.length < open
        ? `#### ${block.title}\n\n${block.text}`
        : folded(block);
    const length = lengthOf(part);
    // In the same order as the others, so nothing small slips in after it.
    if (rest.length > 0 || length > left) {
      rest.push(block);
      continue;
    }
    left -= length;
    parts.push(part);
  }
  return { text: parts.join("\n\n"), rest };
}

/** Of a list of names. Nobody reads more of them. */
const MOST_NAMES = 50;

/** Only names what isn't shown. */
export function nameRest(names: readonly string[]): string {
  if (names.length === 0) return "";
  const more = names.length - MOST_NAMES;
  const some = names.slice(0, MOST_NAMES).join("; ");
  return `**Different too, but not shown here:** ${some}${more > 0 ? `; and ${more} more` : ""}.`;
}
