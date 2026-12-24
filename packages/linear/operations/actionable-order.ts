import type { IssueRow } from "./issue-row";

/** Work in progress first, then what needs a decision, then what's queued. */
const STATE_TYPES = [
  "started",
  "triage",
  "unstarted",
  "backlog",
  "completed",
  "canceled",
  "duplicate",
];

/** State types where nothing is left to do. */
export const CLOSED = ["completed", "canceled", "duplicate"];

function stateRank({ state }: IssueRow): number {
  const rank = STATE_TYPES.indexOf(state.type);
  return rank === -1 ? STATE_TYPES.length : rank;
}

/** Linear counts from 1 for urgent to 4 for low. 0 is none, which goes last. */
const priorityRank = ({ priority }: IssueRow) => priority || 5;

export function inActionableOrder(issues: IssueRow[]): IssueRow[] {
  return issues.toSorted(
    (one, other) =>
      stateRank(one) - stateRank(other) ||
      priorityRank(one) - priorityRank(other) ||
      one.identifier.localeCompare(other.identifier, "en", { numeric: true }),
  );
}
