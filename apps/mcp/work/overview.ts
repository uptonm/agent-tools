import { ToolError } from "@agent-tools/internal";
import { listAgents } from "../db/agents";
import {
  doneSince,
  heldWithWords,
  knownTasks,
  savedCantMove,
  type Taker,
  UNKNOWN_TASK,
} from "../db/work";
import { askAgain, issueOrNone } from "./held";
import {
  type Epic,
  listEpics,
  listReady,
  type TaskIssue,
  type TaskText,
} from "./linear";
import { hasNoTryLeft } from "./offered";
import { endQuietOf } from "./quiet";
import {
  countStuck,
  countTakers,
  type Looked,
  noteCount,
  type Stuck,
  takersAmong,
  waitsForOwner,
  whyStuck,
} from "./stuck";
import { listWaiting, type Waiting } from "./yes";

// What the owner sees of all their work at once: the Tasks page. It only
// looks. What it finds about tasks that can't move is saved for the
// navigation, and a task that waits for the owner is put in front of them.

/** A task as a line names it. Its words are Linear's, and an agent may have written them. */
export interface TaskLine {
  /** Linear's name for it, such as ENG-12. */
  readonly task: string;
  readonly title: string;
  readonly url: string;
}

/** A task that somebody holds. */
export interface Working {
  /** Undefined when Linear can't say, or no longer has the issue. */
  readonly line: TaskLine | undefined;
  readonly by: Taker;
  readonly since: Date;
  readonly lastHeard: Date;
  /** What its holder last said about where it is. */
  readonly where: string | undefined;
}

/** How a ready task will move. */
export type Ready = TaskLine &
  (
    | { readonly waitsFor: readonly string[] }
    /** What the one agent that it's for calls itself. */
    | { readonly forAgent: string }
    | { readonly takers: number }
  );

/** One word for an epic, and the worst comes first. */
export const EPIC_WORDS = [
  "Waits for you",
  "Can't move",
  "Moving",
  "Nothing ready",
  "Done",
] as const;

/** One line for an epic: a project in Linear that's still open. */
export interface EpicLine {
  readonly name: string;
  readonly url: string;
  readonly done: number;
  /** Every issue in it that isn't canceled. */
  readonly all: number;
  /** In progress in Linear, whoever is on it. */
  readonly working: number;
  readonly word: (typeof EPIC_WORDS)[number];
}

/** The whole of the work. */
export interface Work {
  /** How many connected agents may take tasks. With none, no task counts as one that can't move. */
  readonly takers: number;
  /** No try left. Each one waits in Approvals. */
  readonly waitForYou: readonly TaskLine[];
  /** What an agent added or rewrote, until the owner says yes to it here. Nobody is offered these. */
  readonly suggested: readonly Waiting[];
  readonly cantMove: readonly (TaskLine & { readonly stuck: Stuck })[];
  readonly epics: readonly EpicLine[];
  readonly working: readonly Working[];
  readonly ready: readonly Ready[];
  /** When tries ended as done, in the last day or so. */
  readonly doneAt: readonly Date[];
  /** Linear has more ready issues, or more issues in epics, than this has read. */
  readonly hasMore: boolean;
}

export type Overview = (
  | { readonly linear: "there"; readonly work: Work }
  /** Never connected or disconnected, signed out by Linear, or it doesn't answer now. Only who holds what is known then. */
  | {
      readonly linear: "not connected" | "signed out" | "not reachable";
      readonly working: readonly Working[];
    }
) & {
  /** The number for the navigation, as it is after this look. */
  readonly cantMove: number | undefined;
};

/** A day, and what a change of the clocks adds to one. */
const DAY_MS = 25 * 60 * 60 * 1000;

const lineOf = ({ identifier, title, url }: TaskIssue | TaskText) => ({
  task: identifier,
  title,
  url,
});

/** Linear's refusals that say it's the connection, and not the moment. */
const GONE = {
  missing_key: "not connected",
  unauthorized: "signed out",
} as const;

const goneBy = ({ code }: ToolError) =>
  code === "missing_key" || code === "unauthorized" ? GONE[code] : undefined;

/** The last number, or none when it can't be read: the page is worth more than its number. */
const lastCount = (userId: string) =>
  savedCantMove(userId).catch(() => undefined);

function readyLine(looked: Looked, issue: TaskIssue): Ready {
  const line = lineOf(issue);
  if (issue.waitsFor.length > 0) return { ...line, waitsFor: issue.waitsFor };
  const { forAgentId } = looked.known.get(issue.id) ?? UNKNOWN_TASK;
  const forAgent = looked.agents.find(({ id }) => id === forAgentId);
  if (forAgent) return { ...line, forAgent: forAgent.name };
  return { ...line, takers: countTakers(looked, issue) };
}

/** The word for an epic, from the kinds of state its issues are in and from what's ready in it. */
function wordOf(
  { issues }: Epic,
  ready: { waits: Set<string>; stuck: Set<string>; moves: Set<string> },
): EpicLine["word"] {
  const has = (ids: Set<string>) => issues.some(({ id }) => ids.has(id));
  if (issues.every(({ state }) => state === "completed")) return "Done";
  if (has(ready.waits)) return "Waits for you";
  if (issues.some(({ state }) => state === "started") || has(ready.moves)) {
    return "Moving";
  }
  return has(ready.stuck) ? "Can't move" : "Nothing ready";
}

/**
 * Looks at all of an owner's work. Quiet holders lose their tasks first, as
 * for anybody who looks. Never throws for Linear: without it, the answer has
 * who holds what, and says which of the two it is.
 */
export async function lookAtWork(
  userId: string,
  now = new Date(),
): Promise<Overview> {
  await endQuietOf(userId, now);
  const held = await heldWithWords(userId);
  const working = (line: (issueId: string) => TaskLine | undefined) =>
    held.map(({ issueId, taker, startedAt, heardAt, where }) => ({
      line: line(issueId),
      by: taker,
      since: startedAt,
      lastHeard: heardAt,
      where,
    }));
  let read: Awaited<ReturnType<typeof readLinear>>;
  try {
    read = await readLinear(userId, held, now);
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    const linear = goneBy(error);
    if (linear) {
      // Without Linear there's nothing to count, so the number goes away.
      await noteCount(userId, undefined);
      return { linear, working: working(() => undefined), cantMove: undefined };
    }
    // It may be back in a minute, and the last number is the best there is.
    const cantMove = await lastCount(userId);
    return {
      linear: "not reachable",
      working: working(() => undefined),
      cantMove,
    };
  }
  const { ready, epics, heldLines, suggested, hasMore } = read;
  const agents = await listAgents(userId);
  const known = await knownTasks(
    userId,
    ready.map(({ id }) => id),
  );
  const looked: Looked = { issues: ready, known, agents };
  const takers = takersAmong(agents).length;

  const waitForYou: TaskIssue[] = [];
  const cantMove: (TaskLine & { stuck: Stuck })[] = [];
  const free: TaskIssue[] = [];
  const stuckIds = new Set<string>();
  for (const issue of ready) {
    // It waits for the owner's yes, and is among what agents suggested.
    if (known.get(issue.id)?.unseen) continue;
    // No try left: it waits for the owner, whatever became of their last answer.
    if (waitsForOwner(looked, issue)) {
      const task = known.get(issue.id);
      if (task && hasNoTryLeft(task)) await askAgain(userId, issue);
      waitForYou.push(issue);
      continue;
    }
    const stuck = takers > 0 ? whyStuck(looked, issue) : undefined;
    if (stuck) {
      cantMove.push({ ...lineOf(issue), stuck });
      stuckIds.add(issue.id);
    } else free.push(issue);
  }
  // While no agent may take tasks, nothing that's ready moves. That's said
  // once on the page, and no task is counted for it.
  const idle = takers === 0 ? free : [];
  const moves = free.filter(
    (issue) => takers > 0 && issue.waitsFor.length === 0,
  );
  const ids = (issues: readonly { id: string }[]) =>
    new Set(issues.map(({ id }) => id));
  const sets = {
    waits: new Set([
      ...ids(waitForYou),
      ...suggested.map(({ issueId }) => issueId),
    ]),
    stuck: new Set([...stuckIds, ...ids(idle)]),
    moves: ids(moves),
  };
  // Only a look that saw every ready issue says how many are stuck.
  const count = hasMore.ready ? await lastCount(userId) : countStuck(looked);
  if (!hasMore.ready) await noteCount(userId, count);
  return {
    linear: "there",
    cantMove: count,
    work: {
      takers,
      waitForYou: waitForYou.map(lineOf),
      suggested,
      cantMove,
      epics: epics
        .map((epic) => ({
          name: epic.name,
          url: epic.url,
          done: epic.issues.filter(({ state }) => state === "completed").length,
          all: epic.issues.length,
          working: epic.issues.filter(({ state }) => state === "started")
            .length,
          word: wordOf(epic, sets),
        }))
        .toSorted(
          (one, other) =>
            EPIC_WORDS.indexOf(one.word) - EPIC_WORDS.indexOf(other.word),
        ),
      working: working((issueId) => heldLines.get(issueId)),
      ready: free.map((issue) => readyLine(looked, issue)),
      doneAt: await doneSince(userId, new Date(now.getTime() - DAY_MS)),
      hasMore: hasMore.ready || hasMore.epics,
    },
  };
}

/** Everything that the page asks Linear for. Throws when Linear isn't connected or can't be reached. */
async function readLinear(
  userId: string,
  held: readonly { issueId: string }[],
  now: Date,
) {
  const { issues: ready, hasMore } = await listReady(userId);
  const { epics, hasMore: hasMoreEpics } = await listEpics(userId);
  const heldLines = new Map<string, TaskLine>();
  for (const { issueId } of held) {
    const issue = await issueOrNone(userId, issueId);
    if (issue) heldLines.set(issueId, lineOf(issue));
  }
  return {
    ready,
    epics,
    heldLines,
    suggested: await listWaiting(userId, now),
    hasMore: { ready: hasMore, epics: hasMoreEpics },
  };
}
