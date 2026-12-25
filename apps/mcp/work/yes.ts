import { createHash } from "node:crypto";
import { allow, knownTasks, type TaskNow } from "../db/work";
import { issueOrNone } from "./held";
import { makeReady, type TaskText } from "./linear";
import { needsInWords } from "./needs";
import { doneWhenOf } from "./offered";

// The owner's yes to what an agent wrote into a task: one that it added, or
// one whose words or state it changed with Linear's own tools. Only the page
// gives it, with the owner's own sign-in. No tool does, over MCP or the CLI.

/** What the owner's page showed, and when it was loaded. Their yes carries it back. */
export interface Seen {
  readonly at: Date;
  readonly version: string;
}

/** Thrown when the task isn't what the owner said yes to. The message is for them. */
export class ChangedSince extends Error {
  constructor() {
    super("It changed since you looked. Look at it once more.");
  }
}

/** Says whether two looks showed the same words, and nothing about them. */
const versionOf = (issue: TaskText, { needs, forAgentId }: TaskNow) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        ...[issue.id, issue.title, issue.description],
        ...[needs, forAgentId],
      ]),
    )
    .digest("hex");

/** What goes back with a press on a task that a page shows at `at`. */
export const seenOf = (issue: TaskText, task: TaskNow, at: Date): Seen => ({
  at,
  version: versionOf(issue, task),
});

/**
 * Whether a task is still what the owner saw: it has the words and the needs
 * that their page showed, and no agent has written it since that page was
 * loaded. The one check for every press that counts for what they saw, so
 * that all of them compare in the same way.
 */
export const isAsSeen = (issue: TaskText, task: TaskNow, seen: Seen) =>
  versionOf(issue, task) === seen.version &&
  !(task.unseen && task.unseen.at >= seen.at);

/** A task that waits for the owner's yes, as Linear and Tasks have it now. */
async function waiting(userId: string, issueId: string) {
  const task = (await knownTasks(userId, [issueId])).get(issueId);
  if (!task?.unseen) return undefined;
  const issue = await issueOrNone(userId, issueId);
  return issue && { issue, task, unseen: task.unseen };
}

/**
 * A task that waits for the owner's yes, as their page shows it. Undefined
 * when nothing of it waits, or Linear has no such issue. Throws when Linear
 * can't be reached.
 */
export async function lookAt(
  userId: string,
  issueId: string,
  now = new Date(),
) {
  const found = await waiting(userId, issueId);
  if (!found) return undefined;
  const { issue, task, unseen } = found;
  return {
    task: issue.identifier,
    title: issue.title,
    description: issue.description,
    doneWhen: doneWhenOf(issue),
    needs: needsInWords(task.needs),
    url: issue.url,
    /** The agent that wrote it last. */
    by: unseen.agentId,
    /** Whether an agent added it and the owner never said yes to it. Otherwise it changed since. */
    isAdded: unseen.isNew,
    /** Whether their yes also makes it ready: it waits in the backlog because an agent added it. */
    getsReady: getsReady(found),
    seen: seenOf(issue, task, now),
  };
}

const getsReady = ({
  issue,
  unseen,
}: NonNullable<Awaited<ReturnType<typeof waiting>>>) =>
  unseen.isNew && issue.state.type === "backlog";

/**
 * The owner says yes to a task as they saw it. Throws `ChangedSince` when its
 * words are others now, or an agent wrote it after their page was loaded:
 * then they haven't seen what they'd say yes to. What they change in Linear
 * themselves afterwards needs no other yes.
 *
 * A new one from an agent, which waits in the backlog, is made ready first.
 * If the yes then doesn't count, it's ready in Linear and still offered to
 * nobody. Any other stays as it is in Linear: ready, held, or where the owner
 * put it themselves. Twice is the same as once.
 */
export async function sayYes(
  userId: string,
  issueId: string,
  seen: Seen,
  now = new Date(),
): Promise<void> {
  const found = await waiting(userId, issueId);
  if (!found) return;
  if (!isAsSeen(found.issue, found.task, seen)) throw new ChangedSince();
  if (getsReady(found)) await makeReady(userId, issueId);
  // Postgres looks once more, in the statement that says yes: an agent may
  // have written it meanwhile.
  if (!(await allow(userId, issueId, seen.at, now))) throw new ChangedSince();
}
