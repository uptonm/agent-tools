import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The parts of a pull request's text. Their names, their order and what goes in
 * them are only in the template. Without any dependencies, because the check
 * runs before they're installed.
 */
const TEMPLATE = join(
  import.meta.dir,
  "../../.github/pull_request_template.md",
);

export type PartId = "links" | "changes" | "pictures" | "coverage";

interface Part {
  id: PartId;
  title: string;
  /** What goes there. */
  hint: string;
}

const PART = /^## (.+)\n+<!-- (\w+): (.+?) -->/gm;

/** In the order they have in the text. */
export const PARTS: readonly Part[] = [
  ...readFileSync(TEMPLATE, "utf8").matchAll(PART),
].map(([, title = "", id, hint = ""]) => ({ id: id as PartId, title, hint }));

/** Around what the command made, so that it only ever replaces that. */
const START = /<!-- made by `bun run pull-request` for (\w+)\. .*? -->/;
const startFor = (commit: string) =>
  `<!-- made by \`bun run pull-request\` for ${commit}. It replaces this up to the next note, and nothing else. -->`;
const END = "<!-- end of what it made -->";

const withoutNotes = (text: string) =>
  text.replaceAll(/<!--.*?-->/gs, "").trim();

export type Text = Record<PartId, string> & {
  /** What somebody wrote above the first part. */
  above: string;
};

/** The lines of a text, and which of them are a heading. What looks like one in a block of code isn't. */
function headingsIn(text: string) {
  let fence: string | undefined;
  return text
    .replaceAll("\r\n", "\n")
    .split("\n")
    .map((line) => {
      const [mark] = line.match(/^ {0,3}(```+|~~~+)/) ?? [];
      const isStart = mark && !fence;
      if (isStart) fence = mark.trim();
      else if (fence && mark?.trim().startsWith(fence)) fence = undefined;
      const heading =
        fence || mark ? undefined : line.match(/^## (.+?)\s*$/)?.[1];
      return { line, heading };
    });
}

/**
 * Takes a text apart. Headings that aren't the template's stay where they are,
 * in the part above them. A text without any of the template's says what changes.
 */
export function readText(text: string): Text {
  const parts: Text = {
    ...{ above: "", links: "", changes: "", pictures: "", coverage: "" },
  };
  let at: keyof Text = "above";
  for (const { line, heading } of headingsIn(text)) {
    const part = PARTS.find(({ title }) => title === heading);
    if (part) at = part.id;
    else parts[at] += `${line}\n`;
  }
  return at === "above" ? { ...parts, above: "", changes: parts.above } : parts;
}

/** Puts it together again, with every part that has something in it. */
export const writeText = (text: Text): string =>
  [
    ...(text.above.trim() ? [`${text.above.trim()}\n`] : []),
    ...PARTS.filter(({ id }) => text[id].trim()).map(
      ({ id, title }) => `## ${title}\n\n${text[id].trim()}\n`,
    ),
  ].join("\n");

/** New words for a part. Headings that somebody added below the old ones stay, unless the new words have them too. */
export function replaceWords(part: string, words: string): string {
  const now = new Set(headingsIn(words).map(({ heading }) => heading));
  let isKept = false;
  const kept = headingsIn(part).filter(({ heading }) => {
    if (heading) isKept = !now.has(heading);
    return isKept;
  });
  const below = kept.map(({ line }) => line).join("\n");
  return [words.trim(), below.trim()].filter(Boolean).join("\n\n");
}

/** Replaces what the command made in a part before. What somebody wrote there stays, below it. */
export function fill(part: string, made: string, commit: string): string {
  const block = `${startFor(commit)}\n${made.trim()}\n${END}`;
  const start = part.search(START);
  const end = part.indexOf(END, start);
  if (start < 0 || end < 0) {
    return [block, withoutNotes(part)].filter(Boolean).join("\n\n");
  }
  return part.slice(0, start) + block + part.slice(end + END.length);
}

/** The commit that a part was made for. Undefined for one that somebody wrote. */
export const madeFor = (part: string) => part.match(START)?.[1];

export const isEmpty = (part: string) => withoutNotes(part) === "";
