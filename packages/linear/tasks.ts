import type { ToolContext } from "@agent-tools/internal";
import { connect } from "./connect";
import { getTaskIssue, listReadyIssues } from "./operations/ready-issues";

// What the hosted app's Tasks does in Linear, with the owner's own connection.
// It's no tool: whether an agent may use Linear doesn't count here, because
// Tasks decides for itself what it shows to whom.

export { isReady, type TaskIssue } from "./operations/ready-issues";

export const readyIssues = async (context: ToolContext) =>
  listReadyIssues((await connect(context)).client);

export const taskIssue = async (context: ToolContext, id: string) =>
  getTaskIssue((await connect(context)).client, id);
