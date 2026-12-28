import { type ToolContext, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { connect } from "./connect";
import {
  commentOnIssue,
  createComment,
  findThread,
  listComments,
  readComment,
  updateComment,
} from "./operations/comments";
import { createProject } from "./operations/create-project";
import { findTeam } from "./operations/find/team";
import {
  findPlanIssue,
  listOpenProjects,
  listPlanIssues,
  listProjectsById,
} from "./operations/plan-issues";
import { searchIssues } from "./operations/search-issues";
import {
  prepareTask,
  searchTaskProjects,
  taskDependencies,
} from "./operations/task-catalog";
import {
  createIssueIn,
  moveIssue,
  type NewTaskIssue,
  type StateType,
} from "./operations/task-changes";
import { taskDetail } from "./operations/task-detail";
import { listTaskIssues, type TaskListQuery } from "./operations/task-list";

// What the hosted app's queue does in Linear, with the owner's own connection.
// It's no tool: whether an agent may use Linear doesn't count here, because
// the queue decides for itself what it starts, and what it changes.

export type { PlanIssue } from "./operations/plan-issues";
export type { StateType } from "./operations/task-changes";
export type { DetailIssue } from "./operations/task-detail";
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

export const readTaskDetail = async (
  context: ToolContext,
  id: string,
  includeDescendants = true,
) => taskDetail(await clientOf(context), id, includeDescendants);

export async function saveResearchFindings(
  context: ToolContext,
  issue: string,
  run: string,
  words: string,
) {
  const client = await clientOf(context);
  const body = `Research findings from Agent Tools (run ${run})\n\n${words}`;
  let pageToken: string | undefined;
  do {
    const page = await listComments(client, {
      issue,
      limit: 100,
      ...(pageToken && { pageToken }),
    });
    if (page.comments.some((comment) => comment.body === body)) return;
    if (page.interrupted) {
      throw new Error("Linear did not finish reading the research comments.");
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  await commentOnIssue(client, { issue, body });
}

export const pickupIssue = async (context: ToolContext, id: string) =>
  findPlanIssue(await clientOf(context), id);

const commentIssue = z.object({
  issue: z.object({ id: z.string(), identifier: z.string() }).nullable(),
});

export async function taskCommentIssue(context: ToolContext, id: string) {
  const { issue } = await (await clientOf(context)).query(
    `query TaskCommentIssue($id: String!) { issue(id: $id) { id identifier } }`,
    { id },
    commentIssue,
  );
  if (!issue) throw new ToolError("not_found", "There is no such task.");
  return issue;
}

export const listTaskComments = async (
  context: ToolContext,
  input: Parameters<typeof listComments>[1],
) => listComments(await clientOf(context), input);

export const taskCommentThread = async (
  context: ToolContext,
  input: Parameters<typeof findThread>[1],
) => findThread(await clientOf(context), input);

export const createTaskComment = async (
  context: ToolContext,
  input: Parameters<typeof createComment>[1],
) => createComment(await clientOf(context), input);

export const readTaskComment = async (context: ToolContext, id: string) =>
  readComment(await clientOf(context), id);

export const updateTaskComment = async (
  context: ToolContext,
  id: string,
  body: string,
) => updateComment(await clientOf(context), id, body);

export const stageTask = async (
  context: ToolContext,
  draft: Parameters<typeof prepareTask>[1],
  worker: Parameters<typeof prepareTask>[2],
) => prepareTask(await connect(context), draft, worker);

export async function stageTaskProject(
  context: ToolContext,
  project: { name: string; team: string; overview: string },
) {
  const client = await clientOf(context);
  const team = await findTeam(client, project.team);
  return {
    description: `Create the Linear project "${project.name}" for ${team.name} (${team.key}, ${team.id}).\n\n${project.overview}`,
    apply: () => createProject(client, { ...project, team: team.id }),
  };
}

export const searchTaskCatalog = async (
  context: ToolContext,
  {
    query,
    kind,
    limit,
    pageToken,
  }: {
    query: string;
    kind: "task" | "project";
    limit: number;
    pageToken?: string | undefined;
  },
) => {
  const client = await clientOf(context);
  if (kind === "project")
    return searchTaskProjects(client, query, limit, pageToken);
  const { issues, ...page } = await searchIssues(client, {
    query,
    limit,
    ...(pageToken && { pageToken }),
  });
  return {
    tasks: issues.map(({ id, identifier, title, url, state }) => ({
      id,
      task: identifier,
      title,
      url,
      state: state.type,
    })),
    ...page,
  };
};

export const readTaskDependencies = async (context: ToolContext, id: string) =>
  taskDependencies(await clientOf(context), id);

import { prepareEdit } from "./operations/task-edits";
export const stageEdit = async (
  context: ToolContext,
  edit: Parameters<typeof prepareEdit>[1],
) => prepareEdit(await connect(context), edit);
