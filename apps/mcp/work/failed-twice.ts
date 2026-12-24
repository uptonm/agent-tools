import { createHash } from "node:crypto";
import { listAgents } from "../db/agents";
import { findTask, forgetTries, knownTasks, triesOf } from "../db/work";
import { type Asked, type DecisionKind, NotAgain } from "../decisions/kind";
import { FAILED_TWICE, issueOrNone, MOST_TRIES } from "./held";
import { drop, isReady, type TaskText } from "./linear";

/** Its name in `decision-kinds.ts`. */
export { FAILED_TWICE };

/** What the owner sees of a task that failed twice. */
export interface FailedTwice {
  /** Linear's name for it, such as ENG-12. */
  readonly task: string;
  /** Its title in Linear, which an agent may have written. */
  readonly title: string;
  readonly url: string;
  readonly tries: readonly {
    /** The agent's own name for itself, or undefined for a machine. */
    readonly by: string | undefined;
    readonly ending: string;
    /** What it said at the end. */
    readonly report: string | undefined;
  }[];
}

/** The task as it stands, or undefined once there's nothing left to decide. */
async function standing({ userId, about }: Pick<Asked, "userId" | "about">) {
  const task = await findTask(userId, about);
  if (!task) return undefined;
  const issue = await issueOrNone(userId, task.issueId);
  // The owner moved or removed it in Linear, and that was their answer.
  if (!issue || !isReady(issue)) return undefined;
  const now = (await knownTasks(userId, [issue.id])).get(issue.id);
  if (!now || now.heldBy || now.tried.length < MOST_TRIES) return undefined;
  const tries = (await triesOf(userId, issue.id)).filter(
    ({ endedAt, ending }) =>
      endedAt !== null &&
      ending !== "stopped" &&
      (task.triesFrom === null || endedAt > task.triesFrom),
  );
  return { task, issue, tries };
}

/**
 * The tries that the owner is asked about, and the title that they read.
 * Another try since makes it another question. A try's own words never change.
 */
const versionOf = (
  about: string,
  { title }: Pick<TaskText, "title">,
  tries: readonly { id: string }[],
) =>
  JSON.stringify([
    about,
    createHash("sha256").update(title).digest("hex"),
    ...tries.map(({ id }) => id),
  ]);

/**
 * What an answer is carried out on. Undefined when it's done already, or when
 * there's nothing left to decide. Throws when it's another question by now.
 */
async function sameAsAnswered(asked: Asked) {
  const now = await standing(asked);
  if (now && versionOf(asked.about, now.issue, now.tries) !== asked.version) {
    throw new NotAgain(
      "The task was tried again since you looked. Look at it once more.",
      "ours",
    );
  }
  return now;
}

/**
 * A task that was tried twice and isn't done. Yes tries it again, with two new
 * tries. No drops it: it's canceled in Linear, where the owner can bring it
 * back.
 */
export const failedTwice: DecisionKind<FailedTwice> = {
  async show(asked) {
    const now = await standing(asked);
    if (!now) return undefined;
    const { issue, tries } = now;
    const agents = await listAgents(asked.userId);
    const nameOf = (taker: (typeof tries)[number]["taker"]) =>
      "agentId" in taker
        ? (agents.find(({ id }) => id === taker.agentId)?.name ?? "An agent")
        : undefined;
    return {
      title: `${issue.identifier} failed twice`,
      line: issue.project ? `Task in ${issue.project}` : "Task",
      version: versionOf(asked.about, issue, tries),
      details: {
        task: issue.identifier,
        title: issue.title,
        url: issue.url,
        tries: tries.map(({ taker, ending, report }) => ({
          by: nameOf(taker),
          ending: ending ?? "",
          report,
        })),
      },
    };
  },

  async yes(asked) {
    const now = await sameAsAnswered(asked);
    // Nothing left to decide: it was tried again already, or it's gone.
    if (!now) return undefined;
    const last = now.tries.at(-1)?.endedAt ?? new Date();
    await forgetTries(asked.userId, asked.about, last);
    return undefined;
  },

  async no(asked) {
    const now = await sameAsAnswered(asked);
    if (!now) return undefined;
    // False when it's no longer ready in Linear. Then the owner changed it there.
    await drop(asked.userId, now.issue.id);
    return undefined;
  },
};
