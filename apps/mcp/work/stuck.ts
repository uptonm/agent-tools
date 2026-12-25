import type { listAgents } from "../db/agents";
import { saveCantMove, type TaskNow, UNKNOWN_TASK } from "../db/work";
import { couldTake, mayClaim } from "./could-take";
import { MOST_TRIES } from "./held";
import type { TaskIssue } from "./linear";
import { type NeedBy, needsBy } from "./needs";

// Which ready tasks can't move on their own, and why, in words for the owner.
// It's what the number on Tasks counts. A task that failed twice isn't one of
// them: it waits in Approvals, and that number has it.

type Agent = Awaited<ReturnType<typeof listAgents>>[number];

/** The owner let it in, and didn't disconnect it. */
const isConnected = ({ allowedAt, disconnectedAt }: Agent) =>
  allowedAt !== null && disconnectedAt === null;

const takerOf = ({ id, permissions }: Agent) => ({ agentId: id, permissions });

/** The connected agents that may take tasks at all. A machine isn't one: that's the owner. */
export const takersAmong = (agents: readonly Agent[]) =>
  agents.filter((agent) => isConnected(agent) && mayClaim(takerOf(agent)));

/** What a look has in front of it. */
export interface Looked {
  /** Every ready issue of the owner. */
  readonly issues: readonly TaskIssue[];
  readonly known: ReadonlyMap<string, TaskNow>;
  readonly agents: readonly Agent[];
}

const knownOf = ({ known }: Looked, { id }: TaskIssue) =>
  known.get(id) ?? UNKNOWN_TASK;

/** The ready tasks that this one waits for in a circle, itself last. Undefined when it's in none. */
function circleOf({ issues }: Looked, issue: TaskIssue): string[] | undefined {
  const ready = new Map(issues.map((each) => [each.identifier, each]));
  const reach = (
    from: TaskIssue,
    seen: readonly string[],
  ): string[] | undefined => {
    for (const name of from.waitsFor) {
      if (name === issue.identifier) return [...seen, name];
      const next = ready.get(name);
      if (!next || seen.includes(name)) continue;
      const found = reach(next, [...seen, name]);
      if (found) return found;
    }
    return undefined;
  };
  return reach(issue, []);
}

/** How many connected agents could take it now. */
export const countTakers = (looked: Looked, issue: TaskIssue): number =>
  takersAmong(looked.agents).filter((agent) =>
    couldTake(takerOf(agent), knownOf(looked, issue)),
  ).length;

/** Whether it has no try left. Then it waits for the owner, in Approvals. */
export const waitsForOwner = (looked: Looked, issue: TaskIssue) =>
  knownOf(looked, issue).tried.length >= MOST_TRIES;

/**
 * Whether an agent wrote it and the owner hasn't said yes to that. Then it
 * waits for them on the Tasks page, and it's not one that can't move: the
 * number is for work that nobody is asked about.
 */
export const waitsForYes = (looked: Looked, issue: TaskIssue) =>
  knownOf(looked, issue).unseen !== undefined;

/** Why a task can't move on its own. The page puts it into words. */
export type Stuck =
  /** The other tasks of the circle, by Linear's names. Empty when it waits for itself. */
  | { readonly why: "circle"; readonly others: readonly string[] }
  | {
      readonly why: "for one agent";
      /** What that agent calls itself. Undefined when it's gone. */
      readonly agent: string | undefined;
      readonly problem: "disconnected" | "no tasks" | "needs";
      readonly needs: readonly NeedBy[];
    }
  | { readonly why: "no agent"; readonly needs: readonly NeedBy[] };

/**
 * Why a ready task can't move on its own, or undefined when it can, or will
 * once something else is done. Only asked while some agent may take tasks:
 * while none may, that's one thing to set up, and not a problem of each task.
 */
export function whyStuck(looked: Looked, issue: TaskIssue): Stuck | undefined {
  if (waitsForOwner(looked, issue) || waitsForYes(looked, issue)) {
    return undefined;
  }
  const circle = circleOf(looked, issue);
  if (circle) return { why: "circle", others: circle.slice(0, -1) };
  const task = knownOf(looked, issue);
  const needs = needsBy(task);
  if (task.forAgentId !== null) {
    const agent = looked.agents.find(({ id }) => id === task.forAgentId);
    const problem =
      !agent || !isConnected(agent)
        ? "disconnected"
        : !mayClaim(takerOf(agent))
          ? "no tasks"
          : !couldTake(takerOf(agent), task)
            ? "needs"
            : undefined;
    return (
      problem && { why: "for one agent", agent: agent?.name, problem, needs }
    );
  }
  return countTakers(looked, issue) === 0
    ? { why: "no agent", needs }
    : undefined;
}

/**
 * How many ready tasks can't move on their own. Undefined while no connected
 * agent may take tasks: then there's nothing to count from.
 */
export function countStuck(looked: Looked): number | undefined {
  if (takersAmong(looked.agents).length === 0) return undefined;
  return looked.issues.filter((issue) => whyStuck(looked, issue) !== undefined)
    .length;
}

/**
 * Saves the number for the navigation, or with `undefined` that there's
 * nothing to count from. Never throws, because the look itself is worth more
 * than its number.
 */
export async function noteCount(
  userId: string,
  count: number | undefined,
): Promise<void> {
  try {
    await saveCantMove(userId, count);
  } catch {
    console.error("The number on Tasks couldn't be saved.");
  }
}

/**
 * Saves what a look found. Only a look that saw every ready issue says
 * anything: `hasMore` leaves the number as it was.
 */
export async function noteStuck(
  userId: string,
  looked: Looked,
  hasMore: boolean,
): Promise<void> {
  if (!hasMore) await noteCount(userId, countStuck(looked));
}
