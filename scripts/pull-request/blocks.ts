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
  /** What didn't fit, for a page of its own. */
  rest: Block[];
}

/**
 * How a text names a file that's kept with the pull request. Where that file is
 * comes in at the end, because nobody knows it before it's uploaded.
 */
export const keptFile = (name: string) => `kept:${name}`;
export const withAddresses = (
  text: string,
  addressOf: (file: string) => string,
) => text.replaceAll(/\bkept:([\w.-]+)/g, (_, file) => addressOf(file));

/** About as long as the address of a kept file is. */
const lengthOf = (text: string) =>
  withAddresses(text, () => "-".repeat(130)).length;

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

/** A page with everything that didn't fit. Files next to it need no address. */
export const pageOf = (blocks: readonly Block[]) =>
  withAddresses(
    blocks.map(({ title, text }) => `## ${title}\n\n${text}\n`).join("\n"),
    (file) => file,
  );
