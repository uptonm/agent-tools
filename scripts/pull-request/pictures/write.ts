import { copyFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { type Block, keptFile } from "../blocks";
import { count } from "../words";
import type { Comparison, Difference } from "./compare";
import type { Size } from "./take";

/** Writes about pictures, with before next to after. */

type Pair = Pick<Difference, "size" | "before" | "after">;

/** As wide as GitHub shows them side by side. A click opens the whole picture. */
const WIDTHS = { desktop: 440, phone: 260 };

/** One page or part of it, in each size that there is. */
function showPairs(name: string, pairs: readonly Pair[]): string {
  const tables = pairs.map(({ size, before, after }) => {
    const show = (side: string, file: string) =>
      `<img src="${keptFile(file)}" alt="${name.replaceAll('"', "&quot;")}, ${side}" width="${WIDTHS[size]}">`;
    if (before && after) {
      return `| Before | After |\n| --- | --- |\n| ${show("before", before)} | ${show("after", after)} |`;
    }
    return after
      ? `| New |\n| --- |\n| ${show("new", after)} |`
      : `| Gone |\n| --- |\n| ${show("before", before ?? "")} |`;
  });
  return tables.join("\n\n");
}

/** `2 Agents page, phone.before.png`: the number is only for the order. */
const READY = /^(?:\d+[ .-]+)?(.+?)\.(before|after)\.(png|jpe?g|webp|gif)$/i;

/** Copies pictures that somebody took into `out`. The name of a file says what it shows. */
export async function useReady(folder: string, out: string): Promise<Block[]> {
  const files = (await readdir(folder)).sort((one, other) =>
    one.localeCompare(other, "en", { numeric: true }),
  );
  const pairs = new Map<string, Pair>();
  for (const [index, file] of files.entries()) {
    const [, name, side, type] = file.match(READY) ?? [];
    if (!name || !side) {
      throw new Error(
        `${join(folder, file)}: a picture is called "Agents page.before.png" or "Agents page.after.png".`,
      );
    }
    const kept = `own-${index + 1}.${type?.toLowerCase()}`;
    const size: Size = /\bphone\b/i.test(name) ? "phone" : "desktop";
    const pair = pairs.get(name) ?? { size };
    pairs.set(name, { ...pair, [side.toLowerCase()]: kept });
    await copyFile(join(folder, file), join(out, kept));
  }
  if (pairs.size === 0) throw new Error(`${folder} has no pictures.`);
  return Array.from(pairs, ([title, pair]) => ({
    title,
    text: showPairs(title, [pair]),
  }));
}

/** The most different ones first, then what's new, then what's gone. */
const ORDER = ["changed", "new", "gone", "moved"] as const;

export function writeComparison({ pages, differences }: Comparison): {
  summary: string;
  blocks: Block[];
} {
  const compared = `${count(pages, "page")} compared, each on a desktop and on a phone, with made-up data`;
  if (differences.length === 0) {
    return { summary: `**${compared}: all the same.**`, blocks: [] };
  }
  const byPage = Map.groupBy(differences, ({ name }) => name);
  const all = Array.from(byPage, ([name, sizes]) => ({
    ...{ name, sizes },
    kind: ORDER.find((each) => sizes.some(({ kind }) => kind === each)),
    share: Math.max(...sizes.map(({ share }) => share)),
  })).sort(
    (one, other) =>
      ORDER.indexOf(one.kind ?? "moved") -
        ORDER.indexOf(other.kind ?? "moved") || other.share - one.share,
  );
  const of = (kind: Difference["kind"]) =>
    all.filter((each) => each.kind === kind);
  const [changed, added, gone, moved] = ORDER.map((kind) => of(kind).length);
  const parts = [
    changed && `${count(changed, "looks", "look")} different`,
    added && `${count(added, "is", "are")} new`,
    gone && `${count(gone, "is", "are")} gone`,
    moved && `on ${moved}, things only moved`,
  ].filter(Boolean);
  const onlyMoved = of("moved").map(({ name }) => name);
  const same = pages - (all.length - (gone ?? 0));
  return {
    summary: [
      `**${compared}.** ${parts.join(", ")}, and ${count(same, "looks", "look")} the same. Red marks what's no longer like that, and green marks how it is now.`,
      onlyMoved.length > 0 && `Things only moved on: ${onlyMoved.join(", ")}.`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    blocks: all
      .filter(({ kind }) => kind !== "moved")
      .map(({ name, sizes }) => ({
        title: name,
        text: showPairs(name, sizes),
      })),
  };
}
