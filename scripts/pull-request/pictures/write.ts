import { copyFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { type Block, keptFile } from "../blocks";
import { count } from "../words";
import type { Comparison, Difference } from "./compare";
import type { Size } from "./shot";

/** Writes about pictures, with before next to after. */

type Pair = Pick<Difference, "size" | "before" | "after">;

/** As wide as GitHub shows them side by side. A click opens the whole picture. */
const WIDTHS = { desktop: 440, phone: 260 };

/** A table of HTML, because one of Markdown can't put both at the top. */
function showPair(name: string, { size, before, after }: Pair): string {
  const sides = [
    ...(before ? [{ title: after ? "Before" : "Gone", file: before }] : []),
    ...(after ? [{ title: before ? "After" : "New", file: after }] : []),
  ];
  const titles = sides.map(({ title }) => `<th>${title}</th>`);
  const pictures = sides.map(({ title, file }) => {
    const alt = Bun.escapeHTML(`${name}, ${title.toLowerCase()}`);
    return `<td><img src="${keptFile(file)}" alt="${alt}" width="${WIDTHS[size]}"></td>`;
  });
  return `<table><tr>${titles.join("")}</tr><tr valign="top">${pictures.join("")}</tr></table>`;
}

/** One page. The phone's pictures are folded, so that somebody gets through many pages quickly. */
function showPage(name: string, pairs: readonly Pair[]): string {
  const [first, ...others] = pairs.map((pair) => ({
    size: pair.size,
    text: showPair(name, pair),
  }));
  const folded = others.map(
    ({ size, text }) =>
      `<details><summary>On a ${size}</summary>\n\n${text}\n\n</details>`,
  );
  return [first?.text, ...folded].join("\n\n");
}

/** `2 Agents page, phone.before.png`: the number is only for the order. */
const READY = /^(?:\d+[ .-]+)?(.+?)\.(before|after)\.(png|jpe?g|webp|gif)$/i;

const PHONE = /[,\s]*\bphone\b/i;

/** Copies pictures that somebody took into `out`. The name of a file says what it shows. */
export async function useReady(folder: string, out: string): Promise<Block[]> {
  const files = (await readdir(folder)).sort((one, other) =>
    one.localeCompare(other, "en", { numeric: true }),
  );
  /** By page, and then by size. */
  const pages = new Map<string, Map<Size, Pair>>();
  for (const [index, file] of files.entries()) {
    const [, name = "", side, type] = file.match(READY) ?? [];
    const page = name.replace(PHONE, "");
    if (!page || !side) {
      throw new Error(
        `${join(folder, file)}: a picture is called "Agents.before.png", or "Agents, phone.after.png".`,
      );
    }
    const kept = `own-${index + 1}.${type?.toLowerCase()}`;
    const size = PHONE.test(name) ? "phone" : "desktop";
    const sizes = pages.get(page) ?? new Map<Size, Pair>();
    const pair = {
      ...(sizes.get(size) ?? { size }),
      [side.toLowerCase()]: kept,
    };
    pages.set(page, sizes.set(size, pair));
    await copyFile(join(folder, file), join(out, kept));
  }
  if (pages.size === 0) throw new Error(`${folder} has no pictures.`);
  return Array.from(pages, ([title, sizes]) => ({
    title,
    text: showPage(title, [...sizes.values()]),
  }));
}

/** What the marks in the command's own pictures mean. */
export const LEGEND =
  "Red marks what's no longer like that, and green marks how it is now.";

/** What's new first, then what changed, with the most different ones at the top. */
const ORDER = ["new", "changed", "gone", "moved"] as const;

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
  const [added, changed, gone, moved] = ORDER.map((kind) => of(kind).length);
  const parts = [
    added && `${count(added, "is", "are")} new`,
    changed && `${count(changed, "looks", "look")} different`,
    gone && `${count(gone, "is", "are")} gone`,
    moved && `on ${moved}, things only moved`,
  ].filter(Boolean);
  const onlyMoved = of("moved").map(({ name }) => name);
  const same = pages - (all.length - (gone ?? 0));
  return {
    summary: [
      `**${compared}.** ${parts.join(", ")}, and ${count(same, "looks", "look")} the same.`,
      onlyMoved.length > 0 && `Things only moved on: ${onlyMoved.join(", ")}.`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    blocks: all
      .filter(({ kind }) => kind !== "moved")
      .map(({ name, sizes }) => ({
        title: name,
        text: showPage(name, sizes),
      })),
  };
}
