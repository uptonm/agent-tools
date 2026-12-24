import { join, resolve } from "node:path";
import { type Block, keptFile, layOut, pageOf } from "./blocks";
import { compareCoverage } from "./coverage/compare";
import { draw, LOOKS } from "./coverage/draw";
import { measure } from "./coverage/measure";
import { writeCoverage } from "./coverage/write";
import { compareOutput } from "./output/compare";
import { launchBrowser } from "./pictures/browser";
import { comparePictures } from "./pictures/compare";
import { useReady, writeComparison } from "./pictures/write";
import { type Place, type Shown, showBoth } from "./runs";
import type { Versions } from "./versions";

/** Makes what the parts of the text show, and puts their files into a folder. */

export interface Wishes extends Place {
  /** Pictures that somebody took. */
  pictures?: string;
  /** Why a part isn't made. */
  skip: { pictures?: string; coverage?: string };
}

interface Part {
  summary: string;
  blocks: Block[];
}

/** The part as text. What's too long for a pull request goes on a page of its own. */
async function write(
  { summary, blocks }: Part,
  sizes: { open: number; most: number },
  folder: string,
  /** The page for the rest, and what the link to it says. */
  [page, link]: [string, string],
) {
  const { text, rest } = layOut(blocks, sizes);
  if (rest.length > 0) await Bun.write(join(folder, page), pageOf(rest));
  const more = rest.length > 0 && `[${link}](${keptFile(page)})`;
  return [summary, text, more].filter(Boolean).join("\n\n");
}

function writeProblems({ before, after }: Record<"before" | "after", Shown>) {
  const all = [
    ...before.problems.map((problem) => `- Before: ${problem}`),
    ...after.problems.map((problem) => `- After: ${problem}`),
  ];
  return (
    all.length > 0 &&
    `**This didn't work while it ran,** so it isn't in the pictures as it should be:\n${all.join("\n")}`
  );
}

export async function makePictures(
  versions: Versions,
  folder: string,
  { pictures, skip, ...place }: Wishes,
): Promise<string> {
  const ready = pictures ? await useReady(resolve(pictures), folder) : [];
  // Somebody chose these, so they're all open.
  const chosen = await write(
    { summary: "", blocks: ready },
    { open: ready.length, most: 18_000 },
    folder,
    ["more-taken-by-hand.md", "The other pictures taken by hand"],
  );
  const parts = [chosen, chosen && "These were taken by hand."];
  if (skip.pictures) {
    parts.push(`The command took no pictures: ${skip.pictures}`);
    return parts.filter(Boolean).join("\n\n");
  }
  const shown = await showBoth(versions, place);
  const browser = await launchBrowser();
  const comparison = await comparePictures(
    browser,
    { before: shown.before.shots, after: shown.after.shots },
    folder,
  );
  await browser.close();
  const { summary, blocks } = writeComparison(comparison);
  const isChosen = ({ title }: Block) =>
    ready.some((page) => page.title === title);
  parts.push(
    await write(
      { summary, blocks: blocks.filter((page) => !isChosen(page)) },
      { open: chosen ? 0 : 3, most: 24_000 },
      folder,
      ["more-pictures.md", "The other pages"],
    ),
    "### What the CLI prints",
    await write(
      compareOutput(shown.before.printed, shown.after.printed),
      { open: 0, most: 9_000 },
      folder,
      ["more-output.md", "The other commands"],
    ),
    writeProblems(shown) || "",
  );
  return parts.filter(Boolean).join("\n\n");
}

export async function makeCoverage(
  versions: Versions,
  folder: string,
  { skip, ...place }: Wishes,
): Promise<string> {
  if (skip.coverage) return `Not measured: ${skip.coverage}`;
  const [before, after] = await Promise.all([
    measure(versions.before, place),
    measure(versions.after, place),
  ]);
  const change = await compareCoverage(versions, { before, after });
  for (const look of LOOKS) {
    await Bun.write(join(folder, `coverage-${look}.svg`), draw(change, look));
  }
  return write(
    writeCoverage(change, { before, after }, versions.after),
    { open: 0, most: 8_000 },
    folder,
    ["more-coverage.md", "The other files"],
  );
}
