import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { type Block, keptFile } from "../blocks";
import { inParallel } from "../in-parallel";
import { count } from "../words";
import type { Comparison, Difference } from "./compare";
import { draw, openForFiles, urlOf } from "./files";
import type { Size } from "./shot";

/** Writes about pictures, with before next to after. */

const AT_ONCE = 4;

type Pair = Pick<Difference, "size" | "before" | "after"> & {
  goesOn?: boolean;
};

/** As wide as GitHub shows them side by side. A click opens the whole picture. */
const WIDTHS = { desktop: 440, phone: 260 };

/** A table of HTML, because one of Markdown can't put both at the top. */
function showPair(name: string, { size, before, after, goesOn }: Pair): string {
  const sides = [
    ...(before ? [{ title: after ? "Before" : "Gone", file: before }] : []),
    ...(after ? [{ title: before ? "After" : "New", file: after }] : []),
  ];
  const titles = sides.map(({ title }) => `<th>${title}</th>`);
  const pictures = sides.map(({ title, file }) => {
    const alt = Bun.escapeHTML(`${name}, ${title.toLowerCase()}`);
    return `<td><img src="${keptFile(file)}" alt="${alt}" width="${WIDTHS[size]}"></td>`;
  });
  const table = `<table><tr>${titles.join("")}</tr><tr valign="top">${pictures.join("")}</tr></table>`;
  return goesOn
    ? `${table}\n\nThis is only the first part. The page goes on below it.`
    : table;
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
const READY = /^(?:\d+[ .-]+)?(.+?)\.(before|after)\.(?:png|jpe?g|webp)$/i;

const PHONE = /[,\s]*\bphone\b/i;

/**
 * Takes pictures that somebody took into `out`. The name of a file says what it
 * shows. They're saved anew, so that nothing comes along that a file says about
 * the machine it's from.
 */
export async function useReady(
  browser: Browser,
  folder: string,
  out: string,
): Promise<Block[]> {
  const files = (await readdir(folder)).sort((one, other) =>
    one.localeCompare(other, "en", { numeric: true }),
  );
  if (files.length === 0) throw new Error(`${folder} has no pictures.`);
  const named = files.map((file, index) => {
    const [, name = "", side = ""] = file.match(READY) ?? [];
    const page = name.replace(PHONE, "");
    if (!page) {
      throw new Error(
        `${join(folder, file)}: a picture is called "Agents.before.png", or "Agents, phone.after.png".`,
      );
    }
    const size: Size = PHONE.test(name) ? "phone" : "desktop";
    const kept = `own-${index + 1}.webp`;
    return { file, page, size, kept, side: side.toLowerCase() };
  });
  const { pages, close } = await openForFiles(browser, AT_ONCE);
  await inParallel(named, AT_ONCE, async ({ file, kept }, worker) => {
    const bytes = await pages[worker]?.evaluate(draw, {
      ...{ file: urlOf(join(folder, file)), cut: null, marks: [] },
      ...{ color: "", scale: 1 },
    });
    await Bun.write(join(out, kept), Buffer.from(bytes ?? "", "base64"));
  });
  await close();
  /** By page, and then by size. */
  const shown = new Map<string, Map<Size, Pair>>();
  for (const { page, size, side, kept } of named) {
    const sizes = shown.get(page) ?? new Map<Size, Pair>();
    sizes.set(size, { ...(sizes.get(size) ?? { size }), [side]: kept });
    shown.set(page, sizes);
  }
  return Array.from(shown, ([title, sizes]) => ({
    title,
    text: showPage(title, [...sizes.values()]),
  }));
}

/** What the marks in the command's own pictures mean. */
export const LEGEND =
  "Red marks what's no longer like that, and green marks how it is now.";

/** What's new first, then what changed, with the most different ones at the top. */
const ORDER = ["new", "changed", "moved"] as const;

export function writeComparison(
  { pages, differences, notCompared }: Comparison,
  base: string,
): {
  summary: string;
  blocks: Block[];
} {
  const compared = `${count(pages - notCompared.length, "page")} compared with \`${base}\`, each on a desktop and on a phone, with made-up data`;
  const others =
    notCompared.length > 0 &&
    `**Not compared,** because \`${base}\` didn't show them:\n${notCompared.map(({ name, why }) => `- ${name}: ${why}`).join("\n")}`;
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
  const [added, changed, moved] = ORDER.map((kind) => of(kind).length);
  const same = pages - notCompared.length - all.length;
  const parts = [
    added && `${count(added, "is", "are")} new`,
    changed && `${count(changed, "looks", "look")} different`,
    moved && `on ${moved}, things only moved`,
  ].filter(Boolean);
  const onlyMoved = of("moved").map(({ name }) => name);
  return {
    summary: [
      parts.length > 0
        ? `**${compared}.** ${parts.join(", ")}, and ${count(same, "looks", "look")} the same.`
        : `**${compared}: all the same.**`,
      onlyMoved.length > 0 && `Things only moved on: ${onlyMoved.join(", ")}.`,
      others,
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
