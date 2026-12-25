import { type Block, keptFile } from "../blocks";
import { GITHUB } from "../repo";
import type { Versions } from "../versions";
import { count } from "../words";
import type { CoverageChange, Share } from "./compare";
import { CARD, percent } from "./draw";
import type { Measured } from "./measure";

/** Writes about the coverage: the changed code first, then each area, then each file. */

/** Longer lists don't help anyone here. */
const MOST_RANGES = 6;

const LEFT_OUT = [
  "Everything that the tests start counts, so the CLI, `serve` and the site's server too. What only runs in a browser, such as what a press on a button does before it reaches the server, counts as not tested, because no test has a browser.",
  "The installer for the machine at home doesn't count either. It has tests of its own on a virtual machine, so `apps/cli` looks lower here than it is.",
].join(" ");

const difference = (before: Share, after: Share) => {
  if (before.total === 0) return "new";
  if (after.total === 0) return "gone";
  const points =
    (after.tested / after.total - before.tested / before.total) * 100;
  const rounded = points.toFixed(1);
  if (rounded === "0.0" || rounded === "-0.0") return "same";
  return `${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(1)}`;
};

/** 3, 4, 5 and 9 as `3–5` and `9`. */
export function rangesOf(lines: readonly number[]): [number, number][] {
  const ranges: [number, number][] = [];
  for (const line of lines) {
    const last = ranges.at(-1);
    if (last && line === last[1] + 1) last[1] = line;
    else ranges.push([line, line]);
  }
  return ranges;
}

export function writeCoverage(
  change: CoverageChange,
  { before, after }: Record<"before" | "after", Measured>,
  { base, after: commit }: Versions,
): { summary: string; blocks: Block[] } {
  const { changed, areas, files } = change;
  const summary = [
    changed.total > 0
      ? `**${changed.tested.toLocaleString("en-US")} of ${count(changed.total, "changed line")} of code ran in a test: ${percent(changed)}.** Of all code, it's ${percent(change.after, 1)}, and it was ${percent(change.before, 1)} on \`${base}\`.`
      : `**No code changed.** ${percent(change.after, 1)} of all code ran in a test, and it was ${percent(change.before, 1)} on \`${base}\`.`,
    `<img src="${keptFile("coverage.png")}" alt="How much of the code is tested" width="${CARD.width}">`,
  ];
  const same = areas.filter(
    ({ before, after }) => difference(before, after) === "same",
  );
  const rows = areas
    .filter((area) => !same.includes(area))
    .map(
      ({ name, before, after }) =>
        `| \`${name}\` | ${percent(before, 1)} | ${percent(after, 1)} | ${difference(before, after)} |`,
    );
  if (rows.length > 0) {
    summary.push(
      `| Area | Before | After | Difference |\n| --- | ---: | ---: | ---: |\n${rows.join("\n")}`,
    );
  }
  if (same.length > 0) {
    summary.push(
      `The same as before: ${same.map(({ name, after }) => `\`${name}\` (${percent(after, 1)})`).join(", ")}.`,
    );
  }
  summary.push(LEFT_OUT);
  for (const [when, { failed }] of [
    [`on \`${base}\``, before],
    ["now", after],
  ] as const) {
    if (failed.length === 0) continue;
    summary.push(
      `**Not everything passed ${when},** so that number is too low. This failed: ${failed.join("; ")}.`,
    );
  }
  if (after.notCounted.length > 0) {
    summary.push(
      `${count(after.notCounted.length, "test")} of ${after.tests.toLocaleString("en-US")} only work on code that doesn't count what runs. They pass there, and what only they run is missing here.`,
    );
  }
  const blocks = files.map(({ path, changed, untested, before, after }) => {
    const ranges = rangesOf(untested);
    const links = ranges
      .slice(0, MOST_RANGES)
      .map(([from, to]) =>
        from === to
          ? `[${from}](${GITHUB}/blob/${commit}/${path}#L${from})`
          : `[${from}–${to}](${GITHUB}/blob/${commit}/${path}#L${from}-L${to})`,
      );
    const more = ranges.length - links.length;
    return `| \`${path}\` | ${changed.tested} of ${changed.total} | ${percent(before, 1)} | ${percent(after, 1)} | ${links.join(", ")}${more > 0 ? ` and ${more} more` : ""} |`;
  });
  return {
    summary: summary.join("\n\n"),
    blocks: tablesOf(blocks),
  };
}

/** Files in one table. */
const SIZE = 5;

/** What didn't fit has the fewest untested lines, so it's enough to say so. */
export const nameFiles = (tables: number, files: number) =>
  `Not listed here: ${count(files - tables * SIZE, "other changed file")}, with the fewest untested lines.`;

/** Many files take more than one table, so that only a part of them can be left out. */
function tablesOf(rows: string[]): Block[] {
  return Array.from({ length: Math.ceil(rows.length / SIZE) }, (_, index) => {
    const some = rows.slice(index * SIZE, (index + 1) * SIZE);
    const first = index * SIZE + 1;
    return {
      title:
        rows.length <= SIZE
          ? count(rows.length, "changed file")
          : `Changed files ${first} to ${first + some.length - 1} of ${rows.length}, with the most untested lines first`,
      text: `| File | Changed lines that ran | Before | After | Not tested |\n| --- | ---: | ---: | ---: | --- |\n${some.join("\n")}`,
    };
  });
}
