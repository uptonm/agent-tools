import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { findPersonId } from "./find/person";
import { findStateId } from "./find/state";
import { type Priority, priorityNumber } from "./priority";

const UPDATE_ISSUE = `
  mutation UpdateIssue($id: String!, $input: IssueUpdateInput!) {
    issueUpdate(id: $id, input: $input) {
      success
      issue { id identifier url }
    }
  }
`;

const updatedSchema = z.object({
  issueUpdate: z.object({
    success: z.boolean(),
    issue: z
      .object({ id: z.string(), identifier: z.string(), url: z.url() })
      .nullable(),
  }),
});

const ISSUE_TEAM = `
  query IssueTeam($id: String!) { issue(id: $id) { team { id } } }
`;

const issueTeamSchema = z.object({
  issue: z.object({ team: z.object({ id: z.string() }) }),
});

interface IssueChanges {
  title?: string;
  description?: string;
  assignee?: string;
  priority?: Priority;
  state?: string;
}

/** State names belong to a team, so the issue's team comes first. */
async function findIssueStateId(
  client: LinearClient,
  id: string,
  name: string,
) {
  const { issue } = await client.query(ISSUE_TEAM, { id }, issueTeamSchema);
  return findStateId(client, issue.team.id, name);
}

/** Sends only what was given, so everything else stays as it is. */
export async function updateIssue(
  client: LinearClient,
  id: string,
  changes: IssueChanges,
) {
  const [assigneeId, stateId] = await Promise.all([
    changes.assignee && findPersonId(client, changes.assignee),
    changes.state && findIssueStateId(client, id, changes.state),
  ]);
  const input = {
    title: changes.title,
    description: changes.description,
    assigneeId,
    priority: changes.priority && priorityNumber(changes.priority),
    stateId,
  };
  const { issueUpdate } = await client.mutate(
    UPDATE_ISSUE,
    { id, input },
    updatedSchema,
  );
  if (!issueUpdate.success || !issueUpdate.issue) {
    throw new ToolError("upstream", "Linear did not update the issue.");
  }
  return { issue: issueUpdate.issue, changed: input };
}
