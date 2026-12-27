import { ToolError } from "@agent-tools/internal";

export interface ProposalComment {
  readonly side: "LEFT" | "RIGHT";
  readonly start: number;
  readonly end: number;
  readonly body: string;
}

const invalid = () =>
  new ToolError(
    "invalid_input",
    "Select lines together in one GitHub diff hunk. Use the old side for deletions and the new side for additions or context.",
  );

/** GitHub accepts only the lines of the actual patch, even when our viewer
 * expands more context. Don't let a range span a gap or a second hunk. */
export function reviewComments(
  path: string,
  patch: string,
  drafts: readonly ProposalComment[],
) {
  const lines = {
    LEFT: new Map<number, number>(),
    RIGHT: new Map<number, number>(),
  };
  let hunk = 0;
  let left = 0,
    right = 0,
    old = 0,
    added = 0;
  const rows = patch.split("\n");
  if (rows.at(-1) === "") rows.pop();
  for (const row of rows) {
    const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row);
    if (match) {
      if (old || added) throw invalid();
      hunk++;
      left = Number(match[1]);
      right = Number(match[3]);
      old = Number(match[2] ?? 1);
      added = Number(match[4] ?? 1);
    } else if (row.startsWith("-") && old > 0) {
      lines.LEFT.set(left++, hunk);
      old--;
    } else if (row.startsWith("+") && added > 0) {
      lines.RIGHT.set(right++, hunk);
      added--;
    } else if (row.startsWith(" ") && old > 0 && added > 0) {
      lines.RIGHT.set(right++, hunk);
      left++;
      old--;
      added--;
    } else if (row !== "\\ No newline at end of file") throw invalid();
  }
  if (old || added || !hunk || !drafts.length) throw invalid();
  return drafts.map(({ side, start, end, body }) => {
    if (
      (side !== "LEFT" && side !== "RIGHT") ||
      !body.trim() ||
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 1 ||
      end < start ||
      end - start >= lines[side].size
    )
      throw invalid();
    const first = lines[side].get(start);
    if (!first) throw invalid();
    for (let line = start + 1; line <= end; line++) {
      if (lines[side].get(line) !== first) throw invalid();
    }
    return {
      path,
      body,
      side,
      line: end,
      ...(start === end ? {} : { start_line: start, start_side: side }),
    };
  });
}
