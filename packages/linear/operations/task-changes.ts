import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";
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

/** `skipLinkback`, or Linear writes a comment on a GitHub pull request that it links, for everyone there. */
const ATTACH_LINK = `
  mutation AttachLink($issueId: String!, $url: String!, $title: String) {
    attachmentLinkURL(issueId: $issueId, url: $url, title: $title, skipLinkback: true) {
      success
      attachment { id }
    }
  }
`;

/** Puts a link on an issue. Linear keeps one for each address, so twice is the same as once. */
export async function attachLink(
  client: LinearClient,
  issueId: string,
  url: string,
): Promise<void> {
  await save(client, {
    document: ATTACH_LINK,
    field: "attachmentLinkURL",
    variables: { issueId, url },
    result: z.object({ attachment: z.object({ id: z.string() }) }),
    toDo: "attach the link",
  });
}

const CREATE = `
  mutation CreateIssue($input: IssueCreateInput!) {
    issueCreate(input: $input) {
      success
      issue { id identifier title url }
    }
  }
`;

const createdSchema = z.object({
  issue: z.object({
    id: z.string(),
    identifier: z.string(),
    title: z.string(),
    url: z.url(),
  }),
});

export interface NewTaskIssue {
  /** The ID that the issue gets, as a UUID. Linear takes the caller's own. */
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** The team's ID. */
  readonly teamId: string;
  /** The kind of state that it starts in. */
  readonly place: StateType;
  /** Linear's ID of the issue that this one is a part of. */
  readonly parentId?: string | undefined;
}

/**
 * Makes an issue in the team's first state of a kind, such as its backlog.
 * Refuses a team without one: Linear would put it wherever that team starts.
 */
export async function createIssueIn(
  client: LinearClient,
  { id, title, description, teamId, place, parentId }: NewTaskIssue,
) {
  const state = await firstState(client, teamId, place);
  if (!state) {
    throw new ToolError(
      "upstream",
      `This team has no ${place} state in Linear, so a new task has no place there.`,
    );
  }
  const { issue } = await save(client, {
    document: CREATE,
    field: "issueCreate",
    variables: {
      input: { id, title, description, teamId, stateId: state.id, parentId },
    },
    result: createdSchema,
    toDo: "create the issue",
  });
  return issue;
}

const RELATE = `
  mutation LinkIssues($input: IssueRelationCreateInput!) {
    issueRelationCreate(input: $input) {
      success
      issueRelation { id }
    }
  }
`;

/** Says that one issue blocks another, or only that they belong together. */
export async function relateIssues(
  client: LinearClient,
  issueId: string,
  relatedIssueId: string,
  type: "blocks" | "related",
): Promise<void> {
  await save(client, {
    document: RELATE,
    field: "issueRelationCreate",
    variables: { input: { issueId, relatedIssueId, type } },
    result: z.object({ issueRelation: z.object({ id: z.string() }) }),
    toDo: "link the issues",
  });
}
