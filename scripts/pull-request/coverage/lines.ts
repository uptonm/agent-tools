import type { FileMap, Region } from "istanbul-lib-instrument";
import type { Ran } from "./count";

/** Says of each line of code whether a test ran it. */

export interface Lines {
  tested: number[];
  untested: number[];
}

/** What a line can start with before the code that it's about. */
const BEFORE_CODE = /^[\s?:&|({]*/;
const COMMENT = /^\s*(\/\/|\/\*|\*|\{\/\*)/;
/** Only the end of something, such as `});` or `</div>`. */
const ONLY_ENDS = /^(<\/[\w.]*>|[\s()[\]{}<>;,/])*$/;

const isIn = ({ start, end }: Region, line: number, column: number) =>
  (start.line < line || (start.line === line && start.column <= column)) &&
  (end.line > line || (end.line === line && end.column > column));

/** Is `one` inside `other`? Both have the same place in them. */
const isInside = (one: Region, other: Region) =>
  isIn(other, one.start.line, one.start.column) &&
  (one.end.line < other.end.line ||
    (one.end.line === other.end.line && one.end.column <= other.end.column));

/**
 * A line belongs to the smallest statement or branch around its first word. So
 * the second half of an `a ? b : c` over three lines counts for itself. Lines
 * in none, such as imports and types, aren't counted.
 */
export function linesOf(
  text: string,
  { statementMap, branchMap }: FileMap,
  ran: Set<string>,
): Lines {
  const regions = [
    ...Object.entries(statementMap).map(([id, region]) => ({ id, region })),
    ...Object.entries(branchMap).flatMap(([id, { locations }]) =>
      locations.map((region, arm) => ({ id: `${id}.${arm}`, region })),
    ),
    // An `if` without an `else` has a branch that is nowhere.
  ].filter(({ region }) => region.start?.line !== undefined);
  const lines: Lines = { tested: [], untested: [] };
  for (const [index, content] of text.split("\n").entries()) {
    if (COMMENT.test(content) || ONLY_ENDS.test(content)) continue;
    const line = index + 1;
    const column = content.match(BEFORE_CODE)?.[0].length ?? 0;
    let smallest: (typeof regions)[number] | undefined;
    for (const each of regions) {
      if (!isIn(each.region, line, column)) continue;
      if (!smallest || isInside(each.region, smallest.region)) smallest = each;
    }
    if (smallest)
      lines[ran.has(smallest.id) ? "tested" : "untested"].push(line);
  }
  return lines;
}

/** Everything that ran in any process, by file. */
export function joinRuns(runs: readonly Ran[]): Map<string, Set<string>> {
  const all = new Map<string, Set<string>>();
  for (const run of runs) {
    for (const [path, [statements, branches]] of Object.entries(run)) {
      const ran = all.get(path) ?? new Set();
      for (const id of [...statements, ...branches]) ran.add(id);
      all.set(path, ran);
    }
  }
  return all;
}
