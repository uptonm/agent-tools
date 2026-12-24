import { copyFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Size } from "./take";

/** Writes pictures into the text, before next to after. */

interface Pair {
  size: Size;
  /** File names. One is missing when that version has nothing to show. */
  before?: string;
  after?: string;
}

/** As wide as GitHub shows them side by side. A click opens the whole picture. */
const WIDTHS = { desktop: 440, phone: 260 };

const picture = (address: string, alt: string, width: number) =>
  `<img src="${address}" alt="${alt.replaceAll('"', "&quot;")}" width="${width}">`;

/** One page or part of it, in each size that differs. */
export function showPairs(
  name: string,
  pairs: Pair[],
  addressOf: (file: string) => string,
): string {
  const tables = pairs.map(({ size, before, after }) => {
    const width = WIDTHS[size];
    const show = (file: string, side: string) =>
      picture(addressOf(file), `${name}, ${side}`, width);
    if (!before && after) {
      return `| New |\n| --- |\n| ${show(after, "new")} |`;
    }
    if (before && !after) {
      return `| Gone |\n| --- |\n| ${show(before, "before")} |`;
    }
    return `| Before | After |\n| --- | --- |\n| ${show(before ?? "", "before")} | ${show(after ?? "", "after")} |`;
  });
  return tables.join("\n\n");
}

/** `2 Agents page, phone.before.png`: the number is only for the order. */
const READY = /^(?:\d+[ .-]+)?(.+?)\.(before|after)\.(png|jpe?g|webp|gif)$/i;

/**
 * Copies pictures that somebody took into `out`, and returns the text about
 * them. The name of a file says what it shows.
 */
export async function useReady(
  folder: string,
  out: string,
): Promise<(addressOf: (file: string) => string) => string> {
  const files = (await readdir(folder)).sort((one, other) =>
    one.localeCompare(other, "en", { numeric: true }),
  );
  const pairs = new Map<string, Pair>();
  const others: string[] = [];
  for (const file of files) {
    const [, name, side, type = ""] = file.match(READY) ?? [];
    if (!name || !side) {
      others.push(file);
      continue;
    }
    const size = /\bphone\b/i.test(name) ? "phone" : "desktop";
    const pair = pairs.get(name) ?? { size };
    const kept = `own-${pairs.has(name) ? [...pairs.keys()].indexOf(name) + 1 : pairs.size + 1}-${side.toLowerCase()}.${type.toLowerCase()}`;
    pairs.set(name, { ...pair, [side.toLowerCase()]: kept });
    await copyFile(join(folder, file), join(out, kept));
  }
  if (others.length > 0 || pairs.size === 0) {
    throw new Error(
      `${folder}: name each picture like "Agents page.before.png" and "Agents page.after.png".${others.length > 0 ? ` These aren't: ${others.join(", ")}.` : " It has none."}`,
    );
  }
  return (addressOf) =>
    [...pairs]
      .map(
        ([name, pair]) =>
          `**${name}**\n\n${showPairs(name, [pair], addressOf)}`,
      )
      .join("\n\n");
}
