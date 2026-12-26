import type { ToolContext } from "@agent-tools/internal";
import { connect } from "./connect";
import { commentOnIssue } from "./operations/comments";
import {
  listOpenProjects,
  listPlanIssues,
  listProjectsById,
} from "./operations/plan-issues";
import {
  createIssueIn,
  moveIssue,
  type NewTaskIssue,
  type StateType,
} from "./operations/task-changes";
import { listTaskIssues, type TaskListQuery } from "./operations/task-list";

// What the hosted app's queue does in Linear, with the owner's own connection.
// It's no tool: whether an agent may use Linear doesn't count here, because
// the queue decides for itself what it starts, and what it changes.

export type { PlanIssue } from "./operations/plan-issues";
export type { StateType } from "./operations/task-changes";
export type {
  TaskListCursors,
  TaskListIssue,
  TaskListQuery,
  TaskListResult,
} from "./operations/task-list";
export { taskIdentifierPrefix } from "./operations/task-list";

const clientOf = async (context: ToolContext) =>
  (await connect(context)).client;

/** The owner's Tasks page, including issues that no plan picked. */
export const taskIssues = async (context: ToolContext, query: TaskListQuery) =>
  listTaskIssues(await clientOf(context), query);

/** The issues of these projects that aren't closed, in the queue's order. */
export const planIssues = async (
  context: ToolContext,
  projects: readonly string[],
  complete = false,
  allOpenStates = false,
) => listPlanIssues(await clientOf(context), projects, complete, allOpenStates);

/** The projects that the owner can pick from. */
export const openProjects = async (context: ToolContext, complete = false) =>
  listOpenProjects(await clientOf(context), complete);

/** These projects with their names and links, also ones that are completed. */
export const projectsById = async (
  context: ToolContext,
  ids: readonly string[],
) => listProjectsById(await clientOf(context), ids);

/** False when the issue wasn't in the kind of state that it's moved from. Then nothing changed. */
export const moveTask = async (
  context: ToolContext,
  id: string,
  move: { from: StateType; to: StateType },
) => moveIssue(await clientOf(context), id, move);

/** Makes an issue, and returns it as Linear has it. */
export const newTaskIssue = async (context: ToolContext, issue: NewTaskIssue) =>
  createIssueIn(await clientOf(context), issue);

/** Only a verified commit goes on the issue. The worker's private report stays in Tasks. */
export async function noteCheckpoint(
  context: ToolContext,
  issue: string,
  commit: string,
) {
  await commentOnIssue(await clientOf(context), {
    issue,
    body: `Machine drain requested. Work is pushed at \`${commit}\`. The queue will resume this thread when the machine is available.`,
  });
}
