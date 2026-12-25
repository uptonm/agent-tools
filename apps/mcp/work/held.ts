import { ToolError } from "@agent-tools/internal";
import {
  type Ending,
  endTry,
  forgetNew,
  type Taker as Holder,
  heldBy,
  knownTasks,
  type LastWords,
  settle,
  type Try,
  taskIdOf,
  UNKNOWN_TASK,
} from "../db/work";
import { ask, isUnfinished } from "../decisions/ask";
import { couldTake, type Taker } from "./could-take";
import { complete, isReady, putBack, readIssue, type TaskText } from "./linear";

// What a caller holds, and how a try ends. A try ends here first, and Linear
// follows: until it does, the try isn't settled, and `quiet.ts` tries again.

/** The name that the decision about a task that failed twice is saved with. */
export const FAILED_TWICE = "task-failed-twice";

/** How often a task is tried before it's the owner's. */
export const MOST_TRIES = 2;

/** Whose call it is, as a tool of Tasks gets it. */
export type Who = { readonly userId: string } & Holder;

export const holderOf = (who: Who): Holder =>
  "agentId" in who ? { agentId: who.agentId } : { machineId: who.machineId };

/** Linear's answer, or undefined when it has no such issue. Anything else that goes wrong is thrown. */
export async function issueOrNone(userId: string, ref: string) {
  try {
    return await readIssue(userId, ref);
  } catch (error) {
    if (error instanceof ToolError && error.code === "not_found") return;
    throw error;
  }
}

/**
 * Linear refused a new issue, so its row goes: but only when Linear says that
 * it has none. If it can't say, the row stays. It does no harm, and the issue
 * may be there: the usual way to lose an answer is that Linear makes the
 * issue and answers too late.
 */
export async function forgetUnlessThere(
  userId: string,
  id: string,
): Promise<void> {
  try {
    if (!(await issueOrNone(userId, id))) await forgetNew(userId, id);
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
  }
}

/**
 * Whether a task in Linear is still its holder's: started, with no person on
 * it, and not removed.
 *
 * Any started state counts, and that's meant: Linear's own automation moves an
 * issue to In Review when a pull request is opened for it, and whoever opened
 * it still holds the task. So a holder keeps its task wherever the owner drags
 * it among the started states, and a task that's given back goes to the team's
 * first unstarted state, wherever it was.
 */
export const isStillHeld = (issue: TaskText): boolean =>
  issue.state.type === "started" && !issue.hasPerson && !issue.isGone;

/**
 * Whether Linear says that a task is done, with nobody on it. Linear's GitHub
 * automation does that when the pull request is merged, so for a task that
 * somebody holds it means that their work is done. It's still theirs to
 * finish, with what they made, and nothing is moved in Linear any more.
 * Canceled is something else: that was the owner.
 */
export const isDoneThere = (issue: TaskText): boolean =>
  issue.state.type === "completed" && !issue.hasPerson && !issue.isGone;

/** Longer than a take needs between its claim and Linear's answer. */
const TAKING_MS = 60_000;

/**
 * Whether a claim is so new that Linear may not have heard of it: `take`
 * saves the claim first and tells Linear then. Until it has, the issue looks
 * as if the owner had moved it back, to anybody else who looks. Only for a
 * minute: a claim that never reached Linear is ended after that.
 */
const isBeingTaken = ({ startedAt }: Try, issue: TaskText, now: Date) =>
  isReady(issue) && now.getTime() - startedAt.getTime() < TAKING_MS;

/** Whether somebody holds this task now. */
const isHeldNow = async (userId: string, issueId: string) =>
  (await knownTasks(userId, [issueId])).get(issueId)?.heldBy !== undefined;

/**
 * Brings Linear in line with how a try ended: done there, or ready again.
 * Then it's settled. Only while the issue is as its holder left it: when the
 * owner moved it, put a person on it or removed it meanwhile, that counts, and
 * nothing is changed there. The same when somebody else holds the task by now:
 * then it's started for them.
 */
export async function settleTry(
  { id, userId, issueId }: Pick<Try, "id" | "userId" | "issueId">,
  ending: Ending,
  now: Date,
): Promise<void> {
  const issue = await issueOrNone(userId, issueId);
  // Asked after Linear, right before anything moves: two can settle the same
  // try, and the task may have been taken again since the first one did.
  if (issue && isStillHeld(issue) && !(await isHeldNow(userId, issueId))) {
    // Linear can't look and change in one step, so this looks a second time.
    if (ending === "done") await complete(userId, issueId);
    else await putBack(userId, issueId);
  }
  await settle(id, now);
}

/** After Linear answered once, a try that ended still ends when Linear then fails: `quiet.ts` settles it later. */
export async function settleOrLeave(tried: Try, ending: Ending, now: Date) {
  try {
    await settleTry(tried, ending, now);
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
  }
}

/**
 * Puts a task that has no try left in front of the owner. While they're asked
 * about it already, this changes nothing. The notification is on the lock
 * screen, so it has Linear's number for the task and not its title.
 */
const askOwner = (
  userId: string,
  taskId: string,
  identifier: string,
  save?: Parameters<typeof ask>[2],
) =>
  ask(
    userId,
    {
      kind: FAILED_TWICE,
      about: taskId,
      notice: {
        title: `${identifier} failed twice`,
        text: "It was tried twice and isn't done. Say whether to try again.",
      },
    },
    save,
  );

/**
 * For a task that's ready in Linear and has no try left. It waits for the
 * owner, whatever became of their last answer: they may have dropped it and
 * brought it back in Linear, or moved it away while they were asked.
 *
 * Not while their answer is still being carried out, or got stuck on the way:
 * then the task is ready only until that's through, and a second question next
 * to the first would ask them what they've just said.
 */
export async function askAgain(
  userId: string,
  { id, identifier }: Pick<TaskText, "id" | "identifier">,
): Promise<void> {
  const taskId = await taskIdOf(userId, id);
  if (!taskId || (await isUnfinished(userId, FAILED_TWICE, taskId))) return;
  await askOwner(userId, taskId, identifier);
}

/** Thrown inside the owner's question, so that it isn't asked about a try that didn't end. */
class NotEnded extends Error {}

/**
 * Ends a try that isn't done, and makes its task ready again. When that was
 * the last of its tries, the owner is asked what happens with it, and the try
 * ends together with that question or not at all. Returns whether they were.
 * False for a try that had ended already, or that was heard of since
 * `ifLastHeardAt`: then nothing has changed.
 */
export async function endHeld(
  tried: Try,
  { identifier }: Pick<TaskText, "identifier">,
  ending: Exclude<Ending, "done">,
  now: Date,
  words: LastWords = {},
): Promise<{ isAsked: boolean } | false> {
  const { userId, issueId, taskId } = tried;
  const task = (await knownTasks(userId, [issueId])).get(issueId);
  const isLast =
    ending !== "stopped" && (task?.tried.length ?? 0) + 1 >= MOST_TRIES;
  let hasEnded: boolean | undefined;
  if (isLast) {
    try {
      await askOwner(userId, taskId, identifier, async (transaction) => {
        hasEnded = await endTry(tried, ending, now, words, transaction);
        if (!hasEnded) throw new NotEnded();
      });
    } catch (error) {
      if (!(error instanceof NotEnded)) throw error;
    }
  }
  // One that waited already takes no rows of ours with it.
  hasEnded ??= await endTry(tried, ending, now, words);
  if (!hasEnded) return false;
  await settleOrLeave(tried, ending, now);
  return { isAsked: isLast };
}

/** The owner changed it in Linear, so it's nobody's try any more. Linear is as they left it, so nothing is moved there. */
export async function stopChanged(tried: Try, now: Date): Promise<void> {
  if (await endTry(tried, "stopped", now)) await settle(tried.id, now);
}

/**
 * Linear says that it's done, and its holder never said so: the try ends as
 * done, without a report. Nothing is moved in Linear. Only when its holder
 * wasn't heard of since `ifLastHeardAt`.
 */
export async function endDoneThere(
  tried: Try,
  now: Date,
  ifLastHeardAt: Date,
): Promise<void> {
  if (await endTry(tried, "done", now, { ifLastHeardAt })) {
    await settle(tried.id, now);
  }
}

/** What a caller holds, as it is in Linear now. */
export interface Held {
  readonly tried: Try;
  readonly issue: TaskText;
}

/** A task that a caller held until this call, and why it no longer does. */
export interface Lost {
  /** Undefined when Linear has no such issue any more. */
  readonly task: string | undefined;
  readonly why: string;
}

/**
 * What this caller still holds, after a look at Linear. What the owner changed
 * there counts at once: a task that they moved, gave to a person or removed is
 * no longer held, and neither is one that the agent may no longer do. `lost`
 * says so, for the caller. Throws when Linear can't be reached, and then
 * nothing has changed.
 *
 * Two things in Linear are no change of the owner's. A claim that's a moment
 * old may not have arrived there, so it's left alone. And a task that's done
 * there is still its holder's, to finish.
 */
export async function stillHeld(
  who: Who,
  taker: Taker,
  now: Date,
): Promise<{ held: Held[]; lost: Lost[] }> {
  const held: Held[] = [];
  const lost: Lost[] = [];
  for (const tried of await heldBy(who.userId, holderOf(who))) {
    const issue = await issueOrNone(who.userId, tried.issueId);
    if (issue && isBeingTaken(tried, issue, now)) {
      held.push({ tried, issue });
      continue;
    }
    if (!issue || !(isStillHeld(issue) || isDoneThere(issue))) {
      await stopChanged(tried, now);
      lost.push({
        task: issue?.identifier,
        why: `You no longer hold ${issue?.identifier ?? "your task"}: the owner changed it in Linear.`,
      });
      continue;
    }
    const task =
      (await knownTasks(who.userId, [issue.id])).get(issue.id) ?? UNKNOWN_TASK;
    if (!couldTake(taker, task)) {
      await endHeld(tried, issue, "stopped", now);
      lost.push({
        task: issue.identifier,
        why: `You no longer hold ${issue.identifier}: the owner no longer allows you what it needs.`,
      });
      continue;
    }
    held.push({ tried, issue });
  }
  return { held, lost };
}

/**
 * The one task that a call is about. An agent holds one at most, so it doesn't
 * have to say which. Throws when there's none, in words for the caller.
 */
export async function heldOne(
  who: Who,
  taker: Taker,
  ref: string | undefined,
  now: Date,
): Promise<Held> {
  const { held, lost } = await stillHeld(who, taker, now);
  const one =
    ref === undefined
      ? held.length === 1
        ? held[0]
        : undefined
      : held.find(({ issue }) => issue.identifier === ref);
  if (one) return one;
  // What it just lost, if that's what it means.
  const gone = lost.find(
    ({ task }) => ref === undefined || task === undefined || task === ref,
  );
  const none =
    held.length > 1
      ? "You hold several tasks. Say which one."
      : "You hold no task. Take one with tasks_take_task first.";
  const why =
    gone?.why ?? (ref === undefined ? none : `You don't hold ${ref}.`);
  throw new ToolError("not_found", why);
}
