import { createHash } from "node:crypto";
import { listAgents } from "../db/agents";
import {
  findTask,
  forgetTries,
  knownTasks,
  triesOf,
  unsettled,
} from "../db/work";
import { type Asked, type DecisionKind, NotAgain } from "../decisions/kind";
import { FAILED_TWICE, issueOrNone, MOST_TRIES, settleTry } from "./held";
import { drop, isReady, type TaskText } from "./linear";

/** Its name in `decision-kinds.ts`. */
export { FAILED_TWICE };

/** What the owner sees of a task that failed twice. */
export interface FailedTwice {
  /** Linear's name for it, such as ENG-12. */
  readonly task: string;
  /** Its title in Linear, which an agent may have written. */
  readonly title: string;
  /** The name of its project in Linear, which anybody there may have written. */
  readonly project: string | undefined;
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
  if (!issue) return undefined;
  const now = (await knownTasks(userId, [issue.id])).get(issue.id);
  if (!now || now.heldBy || now.tried.length < MOST_TRIES) return undefined;
  // While Linear hasn't heard how the last try ended, the issue is still
  // started there, and the question stands. After that, an issue that isn't
  // ready was moved or removed by the owner, and that was their answer.
  if (!now.isSettling && !isReady(issue)) return undefined;
  const tries = (await triesOf(userId, issue.id)).filter(
    ({ endedAt, ending }) =>
      endedAt !== null &&
      ending !== "stopped" &&
      (task.triesFrom === null || endedAt > task.triesFrom),
  );
  return { task, issue, tries };
}

/**
 * The tries that the owner is asked about, and the title and the project that
 * they read. Another try since makes it another question. A try's own words
 * never change.
 */
const versionOf = (
  about: string,
  { title, project }: Pick<TaskText, "title" | "project">,
  tries: readonly { id: string }[],
) =>
  JSON.stringify([
    about,
    createHash("sha256")
      .update(JSON.stringify([title, project ?? null]))
      .digest("hex"),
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
      // The project's name is Linear's, so it's in the details and not here.
      line: "Task",
      version: versionOf(asked.about, issue, tries),
      details: {
        task: issue.identifier,
        title: issue.title,
        project: issue.project,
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
    const { userId } = asked;
    const { issue } = now;
    // Linear has to know how the last try ended before the issue can be
    // dropped there. If that fails, this is tried again later.
    for (const tried of await unsettled(MOST_TRIES, {
      userId,
      issueId: issue.id,
    })) {
      if (tried.ending) await settleTry(tried, tried.ending, new Date());
    }
    // False when it's no longer ready in Linear. Then the owner changed it there.
    await drop(userId, issue.id);
    // If they bring it back in Linear, that's their "try again". Only after the
    // drop: before it, the task would be offered for a moment.
    const last = now.tries.at(-1)?.endedAt ?? new Date();
    await forgetTries(userId, asked.about, last);
    return undefined;
  },
};
