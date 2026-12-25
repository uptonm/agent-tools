import { join, resolve } from "node:path";
import { type Block, layOut, nameRest } from "./blocks";
import { compareCoverage } from "./coverage/compare";
import { CARD, draw } from "./coverage/draw";
import { measure } from "./coverage/measure";
import { nameFiles, writeCoverage } from "./coverage/write";
import { compareOutput } from "./output/compare";
import { launchBrowser } from "./pictures/browser";
import { comparePictures } from "./pictures/compare";
import { savePicture } from "./pictures/files";
import { LEGEND, useReady, writeComparison } from "./pictures/write";
import { type Place, type Shown, showBoth } from "./runs";
import type { Versions } from "./versions";

/** Makes what the parts of the text show, and puts their files into a folder. */

export interface Wishes extends Place {
  /** Pictures that somebody took. */
  pictures?: string;
  /** The names of the pages that the change is about. */
  show?: string[];
  /** Why a part isn't made. */
  skip: { pictures?: string; coverage?: string };
}

interface Part {
  summary: string;
  blocks: Block[];
}

/** Pages with pictures in one text, when nobody says which ones the change is about. */
const MOST_PAGES = 12;

/** The part as text. What's too long for a pull request is only named. */
function write(
  { summary, blocks }: Part,
  sizes: { open: number; most: number },
  name = (rest: Block[]) => nameRest(rest.map(({ title }) => title)),
) {
  const { text, rest } = layOut(blocks, sizes);
  return [summary, text, rest.length > 0 && name(rest)]
    .filter(Boolean)
    .join("\n\n");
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

/** A page of the list has to be there in the new version, or a broken one would pass for one that nobody changed. */
function checkAllShown({ shots }: Shown) {
  const missing = new Map(
    shots.flatMap(({ name, missing }): [string, string][] =>
      missing ? [[name, missing]] : [],
    ),
  );
  if (missing.size === 0) return;
  const all = Array.from(missing, ([name, why]) => `  ${name}: ${why}`);
  throw new Error(
    `The new version doesn't show every page. Fix them, or take those that are gone out of scripts/pull-request/pictures/pages.ts.\n${all.join("\n")}`,
  );
}

export async function makePictures(
  versions: Versions,
  folder: string,
  { pictures, show, skip, ...place }: Wishes,
): Promise<string> {
  const { base } = versions;
  if (skip.pictures && !pictures) {
    return `The command took no pictures: ${skip.pictures}`;
  }
  const browser = await launchBrowser();
  const ready = pictures
    ? await useReady(browser, resolve(pictures), folder)
    : [];
  // Somebody chose these, so they're all open.
  const chosen = write(
    {
      summary: ready.length > 0 ? "These were taken by hand:" : "",
      blocks: ready,
    },
    { open: ready.length, most: 14_000 },
  );
  if (skip.pictures) {
    await browser.close();
    return `The command took no pictures: ${skip.pictures}\n\n${chosen}`;
  }
  const shown = await showBoth(versions, place);
  checkAllShown(shown.after);
  const comparison = await comparePictures(
    browser,
    { before: shown.before.shots, after: shown.after.shots },
    folder,
  );
  await browser.close();
  const { summary, blocks } = writeComparison(comparison, base);
  const others = blocks.filter(
    ({ title }) => !ready.some((page) => page.title === title),
  );
  // The new ones are first, and then those that differ most.
  const wanted = others.filter(({ title }, index) =>
    show ? show.includes(title) : index < MOST_PAGES,
  );
  const unwanted = others.filter((page) => !wanted.includes(page));
  const { text, rest } = layOut(wanted, {
    open: chosen ? 0 : 3,
    most: 20_000,
  });
  const { unfit } = shown.after;
  const parts = [
    summary,
    chosen,
    wanted.length > 0 && (chosen ? `The others. ${LEGEND}` : LEGEND),
    text,
    nameRest([...rest, ...unwanted].map(({ title }) => title)),
    "### What the CLI prints",
    write(compareOutput(shown.before.printed, shown.after.printed, base), {
      open: 0,
      most: 9_000,
    }),
    writeProblems(shown),
    unfit.length > 0 &&
      `**The made-up data is out of date.** The new version has no ${unfit.map((name) => `\`${name}\``).join(", ")} for it any more, so the pictures don't show that. It's in \`scripts/pull-request/sample/data.ts\`.`,
  ];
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
  const browser = await launchBrowser();
  const file = join(folder, "coverage.png");
  await savePicture(browser, draw(change), CARD, file);
  await browser.close();
  const written = writeCoverage(change, { before, after }, versions);
  return write(written, { open: 0, most: 12_000 }, ({ length }) =>
    nameFiles(written.blocks.length - length, change.files.length),
  );
}
