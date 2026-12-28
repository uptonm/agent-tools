import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";
import { PLAN_ISSUE, planIssueSchema, toPlanIssue } from "./plan-issues";
import { save } from "./save";

/** The kinds of state that Linear has, by its own names. A team can have several of a kind. */
export type StateType =
  "backlog" | "unstarted" | "started" | "completed" | "canceled";

const STATES = `
  query TaskStates($filter: WorkflowStateFilter, $first: Int!, $after: String) {
    workflowStates(filter: $filter, first: $first, after: $after) {
      nodes { id name position }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const statesSchema = z.object({
  workflowStates: pageOf(
    z.object({ id: z.string(), name: z.string(), position: z.number() }),
  ),
});

/** A team's first state of a kind, as its board has them. Undefined when it has none. */
async function firstState(
  client: LinearClient,
  teamId: string,
  type: StateType,
) {
  const filter = { team: { id: { eq: teamId } }, type: { eq: type } };
  const { nodes } = await collect(EVERYTHING, async (page) => {
    const variables = { filter, ...page };
    return (await client.query(STATES, variables, statesSchema)).workflowStates;
  });
  return nodes.toSorted((one, other) => one.position - other.position)[0];
}

const NOW = `
  query TaskState($id: String!) {
    issue(id: $id) { id identifier archivedAt trashed state { type } team { id key } }
  }
`;

const nowSchema = z.object({
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    archivedAt: z.string().nullable(),
    trashed: z.boolean().nullable(),
    state: z.object({ type: z.string() }),
    team: z.object({ id: z.string(), key: z.string() }),
  }),
});

const MOVE = `
  mutation UpdateIssue($id: String!, $input: IssueUpdateInput!) {
    issueUpdate(id: $id, input: $input) {
      success
      issue { id }
    }
  }
`;

/**
 * Moves an issue from one kind of state to another, to the team's first state
 * of that kind. Returns false, and changes nothing, when the issue isn't in the
 * kind of state that it's moved from: then somebody changed it in Linear, and
 * that counts. Linear can't look and change in one step, so a change in
 * between is overwritten.
 */
export async function moveIssue(
  client: LinearClient,
  id: string,
  { from, to }: { from: StateType; to: StateType },
): Promise<boolean> {
  const { issue } = await client.query(NOW, { id }, nowSchema);
  const isGone = issue.archivedAt !== null || issue.trashed === true;
  if (isGone || issue.state.type !== from) return false;
  const state = await firstState(client, issue.team.id, to);
  if (!state) {
    throw new ToolError(
      "upstream",
      `The team ${issue.team.key} has no ${to} state in Linear, so ${issue.identifier} can't move there.`,
    );
  }
  await save(client, {
    document: MOVE,
    field: "issueUpdate",
    variables: { id: issue.id, input: { stateId: state.id } },
    result: z.object({ issue: z.object({ id: z.string() }) }),
    toDo: "move the issue",
  });
  return true;
}

const CREATE = `
  mutation CreateIssue($input: IssueCreateInput!) {
    issueCreate(input: $input) {
      success
      issue { ${PLAN_ISSUE} }
    }
  }
`;

export interface NewTaskIssue {
  readonly id?: string;
  readonly labelIds?: readonly string[];
  readonly title: string;
  readonly description: string;
  /** The team's ID. */
  readonly teamId: string;
  /** Linear's ID of the project that it's a task of. */
  readonly projectId: string;
}

/**
 * Makes an issue in the team's first state of the requested kind, and returns it as
 * Linear has it now: its text can differ a little from what was sent. Refuses
 * a team without such a state: Linear would put it wherever that team starts.
 */
export async function createIssueIn(
  client: LinearClient,
  issueInput: NewTaskIssue,
  type: "backlog" | "unstarted" = "unstarted",
) {
  const state = await firstState(client, issueInput.teamId, type);
  if (!state) {
    throw new ToolError(
      "upstream",
      `This team has no ${type} state in Linear, so a new task has no place there.`,
    );
  }
  const { issue } = await save(client, {
    document: CREATE,
    field: "issueCreate",
    variables: {
      input: { ...issueInput, stateId: state.id },
    },
    result: z.object({ issue: planIssueSchema }),
    toDo: "create the issue",
  });
  return toPlanIssue(issue);
}
