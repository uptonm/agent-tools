import { $ } from "bun";
import { REPO } from "../repo";
import type { Versions } from "../versions";
import type { Lines } from "./lines";
import type { Measured } from "./measure";

/** What of the code is tested, before and after, and how much of what changed. */

export interface Share {
  tested: number;
  total: number;
}

export interface FileChange {
  path: string;
  changed: Share;
  /** Those of the changed lines that no test ran. */
  untested: number[];
  before: Share;
  after: Share;
}

export interface CoverageChange {
  changed: Share;
  before: Share;
  after: Share;
  areas: { name: string; before: Share; after: Share }[];
  /** Only those with changed code. */
  files: FileChange[];
}

const NONE: Lines = { tested: [], untested: [] };
const shareOf = ({ tested, untested }: Lines): Share => ({
  tested: tested.length,
  total: tested.length + untested.length,
});
const add = (one: Share, other: Share): Share => ({
  tested: one.tested + other.tested,
  total: one.total + other.total,
});
const sum = (shares: Share[]) => shares.reduce(add, { tested: 0, total: 0 });

/** The new and changed lines of each file, from a diff without any lines around them. */
export function changedLines(diff: string): Map<string, Set<number>> {
  const files = new Map<string, Set<number>>();
  let lines = new Set<number>();
  for (const line of diff.split("\n")) {
    const path = line.match(/^\+\+\+ b\/(.+)$/)?.[1];
    if (path) {
      lines = new Set();
      files.set(path, lines);
    }
    const [, from, count = "1"] =
      line.match(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/) ?? [];
    for (let each = 0; from && each < Number(count); each++) {
      lines.add(Number(from) + each);
    }
  }
  return files;
}

/** `apps/mcp`, `packages/linear`, `scripts`. */
const areaOf = (path: string) =>
  path
    .split("/")
    .slice(0, path.startsWith("scripts/") ? 1 : 2)
    .join("/");

export function compareLines(
  before: Measured["lines"],
  after: Measured["lines"],
  changed: Map<string, Set<number>>,
): CoverageChange {
  const files = [...changed].flatMap(([path, lines]): FileChange[] => {
    const now = after[path];
    if (!now) return [];
    const untested = now.untested.filter((line) => lines.has(line));
    const tested = now.tested.filter((line) => lines.has(line));
    if (untested.length + tested.length === 0) return [];
    return [
      {
        ...{ path, untested, changed: shareOf({ tested, untested }) },
        before: shareOf(before[path] ?? NONE),
        after: shareOf(now),
      },
    ];
  });
  const inArea = (all: Measured["lines"], area?: string) =>
    sum(
      Object.entries(all)
        .filter(([path]) => !area || areaOf(path) === area)
        .map(([, lines]) => shareOf(lines)),
    );
  const names = new Set(
    [...Object.keys(before), ...Object.keys(after)].map(areaOf),
  );
  return {
    changed: sum(files.map((file) => file.changed)),
    before: inArea(before),
    after: inArea(after),
    areas: [...names].sort().map((name) => ({
      ...{ name, before: inArea(before, name), after: inArea(after, name) },
    })),
    files: files.sort(
      (one, other) => other.untested.length - one.untested.length,
    ),
  };
}

export async function compareCoverage(
  { before, after }: Versions,
  measured: { before: Measured; after: Measured },
): Promise<CoverageChange> {
  const diff = await $`git diff --unified=0 --find-renames ${before} ${after}`
    .cwd(REPO)
    .quiet()
    .text();
  return compareLines(
    measured.before.lines,
    measured.after.lines,
    changedLines(diff),
  );
}
