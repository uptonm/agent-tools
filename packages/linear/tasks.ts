import { type ToolContext, ToolError } from "@agent-tools/internal";
import { connect } from "./connect";
import { listEpicIssues } from "./operations/epic-issues";
import { findTeam } from "./operations/find/team";
import { getTaskIssue, listReadyIssues } from "./operations/ready-issues";
import {
  attachLink,
  createIssueIn,
  moveIssue,
  type NewTaskIssue,
  relateIssues,
  type StateType,
} from "./operations/task-changes";

// What the hosted app's Tasks does in Linear, with the owner's own connection.
// It's no tool: whether an agent may use Linear doesn't count here, because
// Tasks decides for itself what it shows to whom, and what it changes.

export type { Epic } from "./operations/epic-issues";
export { isReady, type TaskIssue } from "./operations/ready-issues";
export type { StateType } from "./operations/task-changes";

const clientOf = async (context: ToolContext) =>
  (await connect(context)).client;

export const readyIssues = async (context: ToolContext) =>
  listReadyIssues(await clientOf(context));

/** The projects that are still open, each with its issues. */
export const epicIssues = async (context: ToolContext) =>
  listEpicIssues(await clientOf(context));

export const taskIssue = async (context: ToolContext, id: string) =>
  getTaskIssue(await clientOf(context), id);

/** False when the issue wasn't in the kind of state that it's moved from. Then nothing changed. */
export const moveTask = async (
  context: ToolContext,
  id: string,
  move: { from: StateType; to: StateType },
) => moveIssue(await clientOf(context), id, move);

export const linkToTask = async (
  context: ToolContext,
  issueId: string,
  url: string,
) => attachLink(await clientOf(context), issueId, url);

/**
 * Makes an issue in a team, where `place` says. Without a team, it's the
 * default team of the owner's Linear connection, and refused when there's none.
 */
export async function newTaskIssue(
  context: ToolContext,
  {
    team,
    ...issue
  }: Omit<NewTaskIssue, "teamId"> & {
    team: string | undefined;
  },
) {
  const { client, defaultTeam } = await connect(context);
  const name = team ?? defaultTeam;
  if (name === undefined) {
    throw new ToolError(
      "invalid_input",
      "Say which team it's for, such as ENG. The owner's Linear has no default team.",
    );
  }
  const { id: teamId } = await findTeam(client, name);
  return createIssueIn(client, { ...issue, teamId });
}

export const relateTasks = async (
  context: ToolContext,
  issueId: string,
  relatedIssueId: string,
  type: "blocks" | "related",
) => relateIssues(await clientOf(context), issueId, relatedIssueId, type);
