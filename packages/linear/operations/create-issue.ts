import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { findPersonId } from "./find/person";
import { findProjectId } from "./find/project";
import { findStateId } from "./find/state";
import { findTeam } from "./find/team";
import { type Priority, priorityNumber } from "./priority";

const CREATE_ISSUE = `
  mutation CreateIssue($input: IssueCreateInput!) {
    issueCreate(input: $input) {
      success
      issue { id identifier title url }
    }
  }
`;

const createdSchema = z.object({
  issueCreate: z.object({
    success: z.boolean(),
    issue: z
      .object({
        id: z.string(),
        identifier: z.string(),
        title: z.string(),
        url: z.url(),
      })
      .nullable(),
  }),
});

interface NewIssue {
  title: string;
  team: string;
  description?: string;
  project?: string;
  assignee?: string;
  priority?: Priority;
  state?: string;
}

export async function createIssue(client: LinearClient, issue: NewIssue) {
  const team = await findTeam(client, issue.team);
  const [projectId, assigneeId, stateId] = await Promise.all([
    issue.project && findProjectId(client, issue.project),
    issue.assignee && findPersonId(client, issue.assignee),
    issue.state && findStateId(client, team.id, issue.state),
  ]);
  const input = {
    title: issue.title,
    teamId: team.id,
    description: issue.description,
    projectId,
    assigneeId,
    priority: issue.priority && priorityNumber(issue.priority),
    stateId,
  };
  const { issueCreate } = await client.mutate(
    CREATE_ISSUE,
    { input },
    createdSchema,
  );
  if (!issueCreate.success || !issueCreate.issue) {
    throw new ToolError("upstream", "Linear did not create the issue.");
  }
  return {
    issue: issueCreate.issue,
    team: { key: team.key, name: team.name },
  };
}
