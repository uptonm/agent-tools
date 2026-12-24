import { ToolError } from "@agent-tools/internal";
import {
  describeTask,
  heldBy,
  knownTasks,
  NO_NEEDS,
  noteMade,
  UNKNOWN_TASK,
} from "../db/work";
import { digestOf } from "./claims";
import { holderOf, issueOrNone, type Who } from "./held";
import { addIssue, type Place, relate, type TaskIssue } from "./linear";
import { readNeeds } from "./needs";
import { noSuchTask, offering } from "./offered";

/**
 * Where a new task goes, and the only place that says so. One from an agent
 * waits in Linear's backlog, where no agent sees it: moving it to what's ready
 * there is the owner's yes. A machine counts as the owner, so theirs is ready.
 */
const placeFor = (who: Who): Place =>
  "agentId" in who ? "backlog" : "unstarted";

export interface NewTask {
  readonly title: string;
  readonly description: string | undefined;
  readonly doneWhen: string | undefined;
  readonly team: string | undefined;
  /** The task that it's a part of. */
  readonly partOf: string | undefined;
  /** The task that it comes after. */
  readonly after: string | undefined;
  readonly needs: string | undefined;
}

/** The text of the issue. `offered.ts` reads the last line back. */
const textOf = ({ description, doneWhen }: NewTask) =>
  [description, doneWhen && `Done when: ${doneWhen}`]
    .filter((each) => each !== undefined && each !== "")
    .join("\n\n");

/**
 * Adds a task to the owner's Linear. A task that it names has to be one that
 * the caller holds or is offered: nothing else is there for it. What the
 * caller holds is noted as having made this one.
 */
export async function addTask(who: Who, task: NewTask) {
  const { userId } = who;
  const needs = task.needs === undefined ? NO_NEEDS : readNeeds(task.needs);
  const { isOffered } = await offering(who);
  const held = await heldBy(userId, holderOf(who));

  /** A task that this caller gets to see. */
  async function seen(ref: string): Promise<TaskIssue> {
    const issue = await issueOrNone(userId, ref);
    if (!issue) throw noSuchTask();
    if (held.some(({ issueId }) => issueId === issue.id)) return issue;
    const known =
      (await knownTasks(userId, [issue.id])).get(issue.id) ?? UNKNOWN_TASK;
    if (!(await isOffered(issue, known))) throw noSuchTask();
    return issue;
  }

  const parent =
    task.partOf === undefined ? undefined : await seen(task.partOf);
  const before = task.after === undefined ? undefined : await seen(task.after);
  // A part belongs to its task's team, whatever else is said.
  if (parent && task.team && parent.team.key !== task.team.toUpperCase()) {
    throw new ToolError(
      "invalid_input",
      `A part of ${parent.identifier} is in its team, ${parent.team.key}. Leave out the team.`,
    );
  }
  const place = placeFor(who);
  const issue = await addIssue(userId, {
    title: task.title,
    description: textOf(task),
    team: parent?.team.key ?? task.team,
    place,
    ...(parent && { parentId: parent.id }),
  });
  if (before) await relate(userId, before.id, issue.id, "blocks");
  await describeTask(
    userId,
    issue.id,
    { needs, forAgentId: null },
    "agentId" in who ? who.agentId : undefined,
  );
  // An agent holds one task, and that's where this one came from.
  const [from] = held.length === 1 ? held : [];
  if (from) {
    if (!parent) await relate(userId, from.issueId, issue.id, "related");
    await noteMade(from, parent ? "part" : "task", digestOf(issue.id));
  }
  return {
    task: issue.identifier,
    url: issue.url,
    ...(place === "backlog" && {
      note: "It waits in the backlog of the owner's Linear. No agent can take it until the owner moves it to what's ready.",
    }),
  };
}
