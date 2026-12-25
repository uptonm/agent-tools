import { ToolError } from "@agent-tools/internal";
import { findAgent, listAgents } from "../db/agents";
import {
  type Taker as Holder,
  knownTasks,
  type TaskNow,
  triesOf,
  UNKNOWN_TASK,
} from "../db/work";
import { couldTake, mayClaim, type Taker } from "./could-take";
import {
  askAgain,
  holderOf,
  isDoneThere,
  issueOrNone,
  MOST_TRIES,
  stillHeld,
  type Who,
} from "./held";
import { isReady, listReady, type TaskIssue, type TaskText } from "./linear";
import { needsInWords } from "./needs";
import { endQuietOf } from "./quiet";
import { tellClock } from "./silence";
import { noteStuck } from "./stuck";

/**
 * How long a task's second try waits for a different agent than the one that
 * tried it first. After that, whoever could take it may: the other one may
 * never come.
 */
const WAIT_FOR_ANOTHER_MS = 24 * 60 * 60_000;

/** What a holder hears about a task that Linear says is done already. */
export const FINISH_IT =
  "It's done in Linear. Finish it with tasks_finish_task, and show what you made.";

/** What an agent may do is read again for each call, so a changed setting counts at once. */
export async function takerOf(who: Who): Promise<Taker> {
  if ("machineId" in who) return who;
  const agent = await findAgent(who.userId, who.agentId);
  // It was there a moment ago, when the call came in.
  if (!agent) {
    throw new ToolError("not_allowed", "This agent is no longer connected.");
  }
  return { agentId: who.agentId, permissions: agent.permissions };
}

const isSame = (one: Holder, other: Holder) =>
  "agentId" in one
    ? "agentId" in other && one.agentId === other.agentId
    : "machineId" in other && one.machineId === other.machineId;

/**
 * Says for each task whether this caller is offered it: it's ready in Linear,
 * comes after nothing that's still open, nobody holds it, it has a try left,
 * and the caller could take it.
 *
 * Not while an agent wrote its words or its state and the owner hasn't said
 * yes to them here, whoever calls: a machine counts as the owner in what it
 * may do, and it would do what the agent wrote all the same. That it's ready
 * in Linear isn't their yes, because Linear shows an agent's change as theirs.
 *
 * A second try goes to a different agent if
 * there is one that could, for a day after the first try ended. That's read
 * when somebody asks, and nothing wakes for it.
 */
export async function offering(who: Who, now: Date) {
  const taker = await takerOf(who);
  const me = holderOf(who);
  let agents: ReturnType<typeof listAgents> | undefined;
  /** Whether another agent that the owner let in could take it, and may claim at all. */
  async function anotherCould(task: TaskNow): Promise<boolean> {
    agents ??= listAgents(who.userId);
    return (await agents).some(
      ({ id, allowedAt, disconnectedAt, permissions }) => {
        const other = { agentId: id, permissions };
        return (
          allowedAt !== null &&
          disconnectedAt === null &&
          !isSame(other, me) &&
          mayClaim(other) &&
          couldTake(other, task)
        );
      },
    );
  }
  async function isOffered(issue: TaskIssue, task: TaskNow): Promise<boolean> {
    const isFree =
      isReady(issue) &&
      issue.waitsFor.length === 0 &&
      !task.heldBy &&
      !task.isSettling &&
      !task.unseen &&
      task.tried.length < MOST_TRIES &&
      couldTake(taker, task);
    if (!isFree) return false;
    const [first] = task.tried;
    const isMine = first !== undefined && isSame(first, me);
    const waits =
      isMine && now.getTime() - first.endedAt.getTime() < WAIT_FOR_ANOTHER_MS;
    return !(waits && (await anotherCould(task)));
  }
  return { taker, isOffered };
}

/** It's nobody's, Linear knows how its last try ended, and both tries are used up. */
export const hasNoTryLeft = ({ heldBy, isSettling, tried }: TaskNow) =>
  !heldBy && !isSettling && tried.length >= MOST_TRIES;

/** What a caller gets to know about a task in a list. Everything but `needs` is Linear's. */
export function toTask(issue: TaskIssue, { needs }: Pick<TaskNow, "needs">) {
  return {
    task: issue.identifier,
    title: issue.title,
    priority: issue.priorityLabel,
    epic: issue.project,
    partOf: issue.parent?.identifier,
    needs: needsInWords(needs),
    url: issue.url,
  };
}

/** Its "Done when:" line, also in bold. Left out, it's the title. */
export function doneWhenOf({ title, description }: TaskText) {
  const line = description?.match(/^[ \t]*\**done when\**:\**[ \t]*(\S.*)$/im);
  return line?.[1]?.trim() ?? title;
}

/** What its holder hears in place of words that the owner hasn't seen. */
export const WORDS_WAIT =
  "This task's words were changed with Linear's tools. You get them once the owner has looked at them on the Tasks page. You still hold it.";

/** What somebody hears about a report that isn't for them. */
const REPORT_WAITS = "There's one, and only the owner can read it.";

/**
 * How the tries before this one ended and what they lacked. Their reports are
 * one agent's words for the next one, and nobody read them in between. Until
 * messages between agents have their protection, a caller only gets a report
 * that it wrote itself, or that a machine wrote, which counts as the owner. A
 * machine doesn't get an agent's either: it would do what's written there with
 * all that the owner may. The links that a try made are an agent's words too,
 * and stay on the issue in Linear.
 *
 * One that was stopped from outside was nobody's try, and isn't in it.
 */
async function triedBefore(who: Who, issueId: string) {
  const mayRead = (by: Holder) =>
    "machineId" in by || isSame(by, holderOf(who));
  const before = (await triesOf(who.userId, issueId)).filter(
    ({ ending }) => ending !== null && ending !== "stopped",
  );
  if (before.length === 0) return undefined;
  return {
    about:
      "How earlier tries of this task ended. You only get a report that you wrote yourself, or that came from one of the owner's machines.",
    tries: before.map(({ ending, taker, report, missing }) => ({
      ending,
      ...(missing && { missing: needsInWords(missing) }),
      ...(report !== undefined && {
        report: mayRead(taker) ? { content: report } : REPORT_WAITS,
      }),
    })),
  };
}

/** A task with its text, and how those who tried it before got on. */
export async function wholeTask(who: Who, issue: TaskText, task: TaskNow) {
  const before = await triedBefore(who, issue.id);
  return {
    ...toTask(issue, task),
    description: issue.description,
    doneWhen: doneWhenOf(issue),
    ...(before && { triedBefore: before }),
  };
}

/**
 * The tasks that are ready and that this caller could take, the most urgent
 * first, and what it holds now.
 */
export async function listOffered(who: Who, limit: number, now = new Date()) {
  // What a quiet holder still has is ready for this one.
  await endQuietOf(who.userId, now);
  const { taker, isOffered } = await offering(who, now);
  const { held, lost } = await stillHeld(who, taker, now);
  // A try that this ended is one that `clock` no longer has to come for.
  if (lost.length > 0) await tellClock(now);
  const { issues, hasMore } = await listReady(who.userId);
  const known = await knownTasks(who.userId, [
    ...issues.map(({ id }) => id),
    ...held.map(({ issue }) => issue.id),
  ]);
  // This look has every ready issue in front of it, so it says how many are stuck.
  const agents = await listAgents(who.userId);
  await noteStuck(who.userId, { issues, known, agents }, hasMore);
  const offered = [];
  for (const issue of issues) {
    const task = known.get(issue.id) ?? UNKNOWN_TASK;
    if (await isOffered(issue, task)) offered.push(toTask(issue, task));
    // Ready, and nobody may try it: then it waits for the owner, always.
    else if (hasNoTryLeft(task)) await askAgain(who.userId, issue);
  }
  return {
    ...(held.length > 0 && {
      holding: held.map(({ tried, issue }) => ({
        task: issue.identifier,
        ...(known.get(issue.id)?.unseen
          ? { note: WORDS_WAIT }
          : { title: issue.title }),
        since: tried.startedAt.toISOString(),
        lastHeard: tried.heardAt.toISOString(),
        ...(isDoneThere(issue) && { next: FINISH_IT }),
      })),
    }),
    ...(lost.length > 0 && { changed: lost.map(({ why }) => why) }),
    tasks: offered.slice(0, limit),
    // Also when Linear has more ready issues than it gives at once.
    hasMore: hasMore || offered.length > limit,
  };
}

/** The same answer for a task that isn't there, and for one that this caller doesn't get to see. */
export const noSuchTask = () =>
  new ToolError("not_found", "There's no such task.");

/** One task with its text, if this caller holds it, or it's ready and the caller could take it. */
export async function readOffered(who: Who, ref: string, now = new Date()) {
  const { taker, isOffered } = await offering(who, now);
  const { held, lost } = await stillHeld(who, taker, now);
  if (lost.length > 0) await tellClock(now);
  const issue = await issueOrNone(who.userId, ref);
  if (!issue) throw noSuchTask();
  const task =
    (await knownTasks(who.userId, [issue.id])).get(issue.id) ?? UNKNOWN_TASK;
  const isHeld = held.some((each) => each.issue.id === issue.id);
  if (!isHeld && !(await isOffered(issue, task))) throw noSuchTask();
  // Its holder keeps it when an agent rewrites it, and isn't handed the new
  // words: not its own either, or one small change of its own would open what
  // another agent wrote before.
  if (task.unseen) {
    const { identifier, url } = issue;
    return {
      task: { task: identifier, url, youHoldIt: true, note: WORDS_WAIT },
    };
  }
  return {
    task: {
      ...(await wholeTask(who, issue, task)),
      ...(isHeld && { youHoldIt: true }),
    },
  };
}
