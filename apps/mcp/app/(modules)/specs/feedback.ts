import type { FileDiffMetadata, SelectedLineRange } from "@pierre/diffs";

export interface FeedbackDraft {
  side: "LEFT" | "RIGHT";
  start: number;
  end: number;
  body: string;
}
export interface FeedbackTarget {
  review?: import("./proposal-controls").LinkedReview | undefined;
  place: string;
  version: string;
  proposalId?: string;
  choice?: string;
  baseline: "accepted" | "repository";
}

export type Lines = Omit<FeedbackDraft, "body">;
export const column = ({ side }: Lines) =>
  side === "LEFT" ? "deletions" : "additions";

export function selectedRange(
  selection: SelectedLineRange | null,
): Lines | undefined {
  // A GitHub review comment belongs to one side. Never silently turn a
  // selection across both versions into a range in just one of them.
  if (
    !selection?.side ||
    (selection.endSide && selection.endSide !== selection.side)
  )
    return;
  const { start, end, side } = selection;
  return {
    start: Math.min(start, end),
    end: Math.max(start, end),
    side: side === "deletions" ? "LEFT" : "RIGHT",
  };
}

export function lineLabel({ side, start, end }: Lines, target: FeedbackTarget) {
  const name =
    side === "LEFT"
      ? target.baseline === "accepted"
        ? "Accepted"
        : "Repository"
      : target.proposalId
        ? "Agent proposal"
        : "GitHub";
  return `${side === "LEFT" ? "−" : "+"} ${name} · ${start === end ? `line ${start}` : `lines ${start}–${end}`}`;
}

export function copiedFeedback(
  target: FeedbackTarget,
  drafts: FeedbackDraft[],
) {
  return [
    target.place,
    `Version ${target.version}`,
    ...(target.choice ? [`Proposal ${target.choice}`] : []),
    ...drafts.map((draft) => `\n${lineLabel(draft, target)}\n${draft.body}`),
  ].join("\n");
}

/** Both ends must be visible in the same hunk of this comparison. An
 * expanded context line outside the patch has no PR comment position. */
export function inPatch(file: FileDiffMetadata, range: Lines) {
  const { start, end, side } = range;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 1 ||
    end < start
  )
    return false;
  return file.hunks.some((hunk) => {
    const first = side === "LEFT" ? hunk.deletionStart : hunk.additionStart;
    const count = side === "LEFT" ? hunk.deletionCount : hunk.additionCount;
    return start >= first && end < first + count;
  });
}

export function firstChange(
  file: FileDiffMetadata,
  side: Lines["side"],
): Lines | undefined {
  for (const hunk of file.hunks) {
    for (const part of hunk.hunkContent) {
      if (
        part.type !== "change" ||
        !part[side === "LEFT" ? "deletions" : "additions"]
      )
        continue;
      const start =
        1 + (side === "LEFT" ? part.deletionLineIndex : part.additionLineIndex);
      return { side, start, end: start };
    }
  }
}

/** Keep document names out of generated patch syntax. No URL or external
 * loader is involved. The UI displays the actual path separately. */
export async function fileDiff(before: string, after: string) {
  const { parseDiffFromFile } = await import("@pierre/diffs");
  return parseDiffFromFile(
    before ? { name: "spec.md", contents: before } : null,
    after ? { name: "spec.md", contents: after } : null,
    { context: 3 },
    true,
  );
}
