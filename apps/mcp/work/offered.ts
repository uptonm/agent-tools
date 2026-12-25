import { type PartId, partsOf, ToolError } from "@agent-tools/internal";
import { findAgent } from "../db/agents";
import {
  type KnownTask,
  knownTasks,
  type Needs,
  UNKNOWN_TASK,
} from "../db/work";
import { toolboxes } from "../toolboxes";
import { couldTake, type Taker } from "./could-take";
import { isReady, listReady, readIssue, type TaskIssue } from "./linear";

/** Whose call it is, as a tool of Tasks gets it. */
export type Who = { readonly userId: string } & (
  | { readonly agentId: string }
  | { readonly machineId: string }
);

/** What an agent may do is read again for each call, so a changed setting counts at once. */
async function takerOf(who: Who): Promise<Taker> {
  if ("machineId" in who) return who;
  const agent = await findAgent(who.userId, who.agentId);
  // It was there a moment ago, when the call came in.
  if (!agent) {
    throw new ToolError("not_allowed", "This agent is no longer connected.");
  }
  return { agentId: who.agentId, permissions: agent.permissions };
}

const labelOf = (part: PartId) =>
  toolboxes.flatMap((toolbox) => partsOf(toolbox)).find(({ id }) => id === part)
    ?.label ?? part;

/** "writes in GitHub, reads in Vercel". Undefined for a task that needs nothing. */
function needsInWords({ columns, tools }: Needs): string | undefined {
  const words = [
    ...columns.map(({ part, column }) => `${column} in ${labelOf(part)}`),
    ...tools.map((name) => `the tool ${name}`),
  ];
  return words.length > 0 ? words.join(", ") : undefined;
}

/** What a caller gets to know about a task in a list. Everything but `needs` is Linear's. */
function toTask(issue: TaskIssue, { needs }: KnownTask) {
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

/** The tasks that are ready and that this caller could take, the most urgent first. */
export async function listOffered(who: Who, limit: number) {
  const taker = await takerOf(who);
  const { issues, hasMore } = await listReady(who.userId);
  const known = await knownTasks(
    who.userId,
    issues.map(({ id }) => id),
  );
  const offered = issues.flatMap((issue) => {
    const task = known.get(issue.id) ?? UNKNOWN_TASK;
    return couldTake(taker, task) ? [toTask(issue, task)] : [];
  });
  return {
    tasks: offered.slice(0, limit),
    // Also when Linear has more ready issues than it gives at once.
    hasMore: hasMore || offered.length > limit,
  };
}

/** The same answer for a task that isn't there, and for one that this caller doesn't get to see. */
const noSuchTask = () => new ToolError("not_found", "There's no such task.");

/** Linear's answer, or undefined when it has no such issue. Anything else that goes wrong is thrown. */
async function issueOrNone(userId: string, ref: string) {
  try {
    return await readIssue(userId, ref);
  } catch (error) {
    if (error instanceof ToolError && error.code === "not_found") return;
    throw error;
  }
}

/** One task with its text, if it's ready and this caller could take it. */
export async function readOffered(who: Who, ref: string) {
  const taker = await takerOf(who);
  const issue = await issueOrNone(who.userId, ref);
  if (!issue || !isReady(issue)) throw noSuchTask();
  const task =
    (await knownTasks(who.userId, [issue.id])).get(issue.id) ?? UNKNOWN_TASK;
  if (!couldTake(taker, task)) throw noSuchTask();
  return {
    task: {
      ...toTask(issue, task),
      description: issue.description,
      doneWhen: doneWhenOf(issue),
    },
  };
}

/** Its "Done when:" line, also in bold. Left out, it's the title. */
function doneWhenOf({
  title,
  description,
}: Awaited<ReturnType<typeof readIssue>>) {
  const line = description?.match(/^[ \t]*\**done when\**:\**[ \t]*(\S.*)$/im);
  return line?.[1]?.trim() ?? title;
}
