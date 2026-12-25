import { createHash } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import {
  addNeeds,
  claim,
  countMade,
  endTry,
  findTry,
  hear,
  heldBy,
  knownTasks,
  type MadeKind,
  noteMade,
  UNKNOWN_TASK,
  unclaim,
  unsettle,
} from "../db/work";
import {
  endHeld,
  heldOne,
  holderOf,
  isDoneThere,
  issueOrNone,
  settleOrLeave,
  type Who,
} from "./held";
import { addLink, isReady, readIssue, start } from "./linear";
import { readNeeds } from "./needs";
import { FINISH_IT, noSuchTask, offering, takerOf, wholeTask } from "./offered";
import { endQuietOf } from "./quiet";
import { tellClock } from "./silence";

const KEEP_IT =
  "Say where you are with tasks_say_where_it_is at least every 30 minutes, or the task is taken back.";

/**
 * Claims a task for the caller. The claim is saved first, and one alone wins.
 * Then Linear is looked at again and told that the task has started.
 *
 * When Linear says no, or was never asked to change anything, the claim is
 * taken back as if it had never been. When the change itself fails, nobody
 * knows whether Linear made it and only its answer got lost. Then the claim
 * ends as stopped, and the job puts the task back if it has started. Neither
 * is one of the task's tries.
 *
 * Between the claim and Linear's answer, the claim can end in another way:
 * the owner disconnects the agent, or takes away what the task needs. Whoever
 * ended it looked at Linear before the issue had started, and left it alone.
 * So after Linear has started it, this looks at the claim once more. If it has
 * ended, Linear is put right again, and the caller hears that it holds nothing.
 */
export async function take(who: Who, ref: string, now = new Date()) {
  // A task that a quiet holder still has is free for this one.
  await endQuietOf(who.userId, now);
  const { isOffered } = await offering(who, now);
  const issue = await issueOrNone(who.userId, ref);
  if (!issue) throw noSuchTask();
  const known = async () =>
    (await knownTasks(who.userId, [issue.id])).get(issue.id) ?? UNKNOWN_TASK;
  if (!(await isOffered(issue, await known()))) throw noSuchTask();
  const tried = await claim(who.userId, issue.id, holderOf(who), now);
  if (tried === "disconnected") {
    throw new ToolError("not_allowed", "This agent is no longer connected.");
  }
  if (tried === "busy") {
    throw new ToolError(
      "not_allowed",
      "You hold a task already. Finish it with tasks_finish_task or give it back with tasks_give_back_task first.",
    );
  }
  if (tried === "taken") {
    throw new ToolError("not_found", "Somebody else took this task first.");
  }
  let isAsked = false;
  try {
    // Linear may have changed while the claim was made.
    const again = await readIssue(who.userId, issue.id);
    if (!isReady(again)) throw noSuchTask();
    isAsked = true;
    const hasStarted = await start(who.userId, issue.id);
    // Linear said no: somebody moved it in that moment.
    isAsked = false;
    if (!hasStarted) throw noSuchTask();
  } catch (error) {
    if (isAsked) await endTry(tried, "stopped", now);
    else await unclaim(tried.id);
    await tellClock(now);
    throw error;
  }
  const after = await findTry(tried.id);
  if (!after || after.ending !== null) {
    // Linear didn't hear how it ended after all: the issue has started since.
    if (after?.ending) {
      await unsettle(after.id);
      await settleOrLeave(after, after.ending, now);
    }
    await tellClock(now);
    throw new ToolError(
      "not_found",
      `You don't hold ${issue.identifier}: your claim was ended while you took it. Ask with tasks_list_tasks what's ready for you.`,
    );
  }
  await tellClock(now);
  return {
    task: await wholeTask(who, issue, await known()),
    youHoldIt: true,
    next: KEEP_IT,
  };
}

/** Linear can't answer now. Nothing says that anything changed. */
const isUnreachable = (error: unknown) =>
  error instanceof ToolError &&
  ["upstream", "rate_limited", "missing_key", "unauthorized"].includes(
    error.code,
  );

/**
 * The holder says where it is, which keeps its claim. That's saved before
 * Linear is asked, so an agent keeps what it holds while Linear can't be
 * reached.
 */
export async function sayWhere(
  who: Who,
  { task: ref, where }: { task: string | undefined; where: string },
  now = new Date(),
) {
  const taker = await takerOf(who);
  const open = await heldBy(who.userId, holderOf(who));
  const [only] = open;
  // With several, Linear has to say which one is meant. An agent holds one at
  // most, so that's the one it means, whether it names it or not. A machine
  // that names one may hold another by the time Linear answers.
  const isTheOne = ref === undefined || "agentId" in who;
  const heardFirst = isTheOne && open.length === 1 ? only : undefined;
  if (heardFirst) await hear(heardFirst, where, now);
  try {
    return await heardOrLost();
  } finally {
    // Its claim runs out later now, or it lost its task: `clock` hears either.
    await tellClock(now);
  }

  async function heardOrLost() {
    try {
      const { tried, issue } = await heldOne(who, taker, ref, now);
      if (!heardFirst) await hear(tried, where, now);
      return {
        task: issue.identifier,
        heard: true,
        ...(isDoneThere(issue) && { next: FINISH_IT }),
      };
    } catch (error) {
      if (!heardFirst || !isUnreachable(error)) throw error;
      return {
        heard: true,
        note: "Linear can't be reached now. You keep the task.",
      };
    }
  }
}

/**
 * Only what anybody can open, and never an address with a sign-in in it. The
 * refusal says which one it was and not what: errors are kept in the log, and
 * a link is only on the issue in Linear.
 */
function readLink(text: string, index: number): string {
  const url = URL.parse(text);
  if (url?.protocol !== "https:" || url.username || url.password) {
    throw new ToolError(
      "invalid_input",
      `Link ${index + 1} isn't an address that starts with https://. Give such addresses, with commas in between. Nothing was changed.`,
    );
  }
  return url.href;
}

const kindOf = (link: string): MadeKind =>
  /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(link)
    ? "pull request"
    : "link";

/** Says whether two links are the same thing, and nothing about either. */
export const digestOf = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/**
 * The holder says that its task is done, and shows what it made. Each link is
 * put on the issue in Linear first, and then noted here, so doing it again
 * changes nothing.
 *
 * Linear may say that it's done already: with its GitHub automation, merging
 * the pull request does that. Then this is still how the holder says what it
 * made, and nothing is moved there.
 */
export async function finish(
  who: Who,
  {
    task: ref,
    report,
    links,
  }: { task: string | undefined; report: string; links: string | undefined },
  now = new Date(),
) {
  const taker = await takerOf(who);
  const { tried, issue } = await heldOne(who, taker, ref, now);
  const made = (links ?? "")
    .split(",")
    .map((each) => each.trim())
    .filter((each) => each !== "")
    .map(readLink);
  if (made.length === 0 && (await countMade(tried.id)) === 0) {
    throw new ToolError(
      "invalid_input",
      "Show what you made: give at least one link, such as the pull request. Nothing was changed.",
    );
  }
  for (const link of made) {
    await addLink(who.userId, issue.id, link);
    await noteMade(tried, kindOf(link), digestOf(link));
  }
  if (!(await endTry(tried, "done", now, { report }))) {
    throw new ToolError("not_found", `You no longer hold ${issue.identifier}.`);
  }
  // Linear just took the links. If it fails now, it's told later.
  await settleOrLeave(tried, "done", now);
  await tellClock(now);
  return { task: issue.identifier, done: true };
}

/**
 * The holder gives its task back, or says that it failed. What it lacked to do
 * the task is a need of the task from then on.
 */
export async function giveBack(
  who: Who,
  {
    task: ref,
    report,
    failed,
    missing,
  }: {
    task: string | undefined;
    report: string;
    failed: boolean;
    missing: string | undefined;
  },
  now = new Date(),
) {
  const taker = await takerOf(who);
  const needs = missing === undefined ? undefined : readNeeds(missing);
  const { tried, issue } = await heldOne(who, taker, ref, now);
  if (needs) await addNeeds(who.userId, issue.id, needs);
  const ending = failed ? "failed" : "given back";
  // Saved on the try too: that's how anybody knows who added which need.
  const words = { report, ...(needs && { missing: needs }) };
  const ended = await endHeld(tried, issue, ending, now, words);
  await tellClock(now);
  if (!ended) {
    throw new ToolError("not_found", `You no longer hold ${issue.identifier}.`);
  }
  return {
    task: issue.identifier,
    givenBack: true,
    ...(ended.isAsked && {
      note: "It was tried twice, so the owner decides what happens with it.",
    }),
  };
}
