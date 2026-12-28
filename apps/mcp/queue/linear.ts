import { linear } from "@agent-tools/linear";
import {
  createTaskComment,
  listTaskComments,
  moveTask,
  newTaskIssue,
  noteCheckpoint,
  openProjects,
  type PlanIssue,
  pickupIssue,
  planIssues,
  projectsById,
  readTaskComment,
  readTaskDependencies,
  readTaskDetail,
  type StateType,
  saveResearchFindings,
  searchTaskCatalog,
  stageEdit,
  stageTask,
  stageTaskProject,
  type TaskListQuery,
  taskCommentIssue,
  taskCommentThread,
  taskIssues,
  updateTaskComment,
} from "@agent-tools/linear/tasks";
import { toolContext } from "../calls/tool-context";

// The tasks are issues in the owner's Linear, and this is the only file of the
// queue that gets to their connection. It hands out what the queue does there,
// and never a client, a context or a key. It doesn't ask what an agent may do
// in Linear: the queue decides for itself what it starts.

export type { PlanIssue };

const connection = (userId: string) => toolContext(userId, linear);

export const readTaskList = (userId: string, query: TaskListQuery) =>
  taskIssues(connection(userId), query);

/**
 * The issues of these projects that aren't closed, the most urgent first and
 * then by number. Throws when Linear isn't connected or can't be reached:
 * that's never the same as no tasks.
 */
export const listIssues = async (userId: string, projects: readonly string[]) =>
  (await readIssues(userId, projects)).issues;

/** The same, with `hasMore` when Linear has more of them than it gives at once. Then a project without one here may still have some. */
export const readIssues = (userId: string, projects: readonly string[]) =>
  planIssues(connection(userId), projects);

/** The complete set for the owner's plan list and approval review. */
export const ownerPlanIssues = async (
  userId: string,
  projects: readonly string[],
) => (await planIssues(connection(userId), projects, true)).issues;

export const allOpenPlanIssues = async (
  userId: string,
  projects: readonly string[],
) => (await planIssues(connection(userId), projects, true, true)).issues;

/** The projects that the owner can pick from. */
export const listProjects = (userId: string) =>
  openProjects(connection(userId));

export const ownerProjects = (userId: string) =>
  openProjects(connection(userId), true);
/** These projects as Linear has them now, each with its link, also ones that are completed there. */
export const findProjects = (userId: string, ids: readonly string[]) =>
  projectsById(connection(userId), ids);

const move = (from: StateType, to: StateType) => (userId: string, id: string) =>
  moveTask(connection(userId), id, { from, to });

// Each returns false, and changes nothing, when the issue isn't where it's
// moved from. Then somebody changed it in Linear, and that counts.

/** A worker has it now. */
export const start = move("unstarted", "started");
/** It can start again. */
export const putBack = move("started", "unstarted");
/** Its work is merged, or it had none to merge. */
export const complete = move("started", "completed");

/** Makes an issue that can start, and returns it as Linear has it. */
export const addIssue = (
  userId: string,
  issue: Parameters<typeof newTaskIssue>[1],
) => newTaskIssue(connection(userId), issue);

export const recordCheckpoint = (
  userId: string,
  issueId: string,
  commit: string,
) => noteCheckpoint(connection(userId), issueId, commit);

export const detailIssue = (userId: string, id: string) =>
  readTaskDetail(connection(userId), id);

export const researchFindings = (
  userId: string,
  issueId: string,
  runId: string,
  report: string,
) => saveResearchFindings(connection(userId), issueId, runId, report);

export const startBacklog = move("backlog", "started");

export const readPickupIssue = (userId: string, id: string) =>
  pickupIssue(connection(userId), id);

// Keep the owner's Linear connection inside the queue's Linear adapter.
export const commentIssue = (userId: string, task: string) =>
  taskCommentIssue(connection(userId), task);

export const issueComments = (
  userId: string,
  input: Parameters<typeof listTaskComments>[1],
) => listTaskComments(connection(userId), input);

export const issueCommentThread = (
  userId: string,
  input: Parameters<typeof taskCommentThread>[1],
) => taskCommentThread(connection(userId), input);

export const addIssueComment = (
  userId: string,
  input: Parameters<typeof createTaskComment>[1],
) => createTaskComment(connection(userId), input);

export const issueComment = (userId: string, id: string) =>
  readTaskComment(connection(userId), id);

export const editIssueComment = (userId: string, id: string, body: string) =>
  updateTaskComment(connection(userId), id, body);

export const draftTask = (
  userId: string,
  task: Parameters<typeof stageTask>[1],
  worker?: Parameters<typeof stageTask>[2],
) => stageTask(connection(userId), task, worker);

export const draftProject = (
  userId: string,
  project: Parameters<typeof stageTaskProject>[1],
) => stageTaskProject(connection(userId), project);

export const searchCatalog = (
  userId: string,
  input: Parameters<typeof searchTaskCatalog>[1],
) => searchTaskCatalog(connection(userId), input);

export const catalogTask = (userId: string, task: string) =>
  readTaskDetail(connection(userId), task, false);

export const catalogTaskDependencies = (userId: string, id: string) =>
  readTaskDependencies(connection(userId), id);

export const draftEdit = (
  userId: string,
  input: Parameters<typeof stageEdit>[1],
) => stageEdit(connection(userId), input);
