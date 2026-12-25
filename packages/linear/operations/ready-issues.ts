import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";
import { CLOSED } from "./actionable-order";

/** What Tasks needs to know about an issue to offer it. */
const TASK = `
  id identifier title url priority priorityLabel archivedAt trashed
  state { name type }
  assignee { id }
  team { id key }
  project { name }
  parent { identifier title }
  inverseRelations(first: 25) { nodes { type issue { identifier state { type } } } }
`;

const taskSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  url: z.url(),
  priority: z.number(),
  priorityLabel: z.string(),
  archivedAt: z.string().nullable(),
  trashed: z.boolean().nullable(),
  state: z.object({ name: z.string(), type: z.string() }),
  assignee: z.object({ id: z.string() }).nullable(),
  team: z.object({ id: z.string(), key: z.string() }),
  project: z.object({ name: z.string() }).nullable(),
  parent: z.object({ identifier: z.string(), title: z.string() }).nullable(),
  inverseRelations: z.object({
    nodes: z.array(
      z.object({
        type: z.string(),
        issue: z.object({
          identifier: z.string(),
          state: z.object({ type: z.string() }),
        }),
      }),
    ),
  }),
});

type Task = z.output<typeof taskSchema>;

function toTaskIssue({
  archivedAt,
  trashed,
  assignee,
  project,
  inverseRelations,
  ...rest
}: Task) {
  return {
    ...rest,
    project: project?.name,
    /** Whether a person has it. Tasks never says who. */
    hasPerson: assignee !== null,
    isGone: archivedAt !== null || trashed === true,
    /** The issues that block this one and aren't closed. It comes after them. */
    waitsFor: inverseRelations.nodes
      .filter(
        ({ type, issue }) =>
          type === "blocks" && !CLOSED.includes(issue.state.type),
      )
      .map(({ issue }) => issue.identifier),
  };
}

export type TaskIssue = ReturnType<typeof toTaskIssue>;

/** What Linear calls unstarted, and nobody's. */
const READY_FILTER = {
  state: { type: { eq: "unstarted" } },
  assignee: { null: true },
};

/** Whether it's still as `READY_FILTER` found it. Linear may have changed since. */
export const isReady = ({ state, hasPerson, isGone }: TaskIssue) =>
  state.type === "unstarted" && !hasPerson && !isGone;

const READY = `
  query ReadyIssues($filter: IssueFilter, $first: Int!, $after: String) {
    issues(filter: $filter, first: $first, after: $after, orderBy: createdAt) {
      nodes { ${TASK} }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const readySchema = z.object({ issues: pageOf(taskSchema) });

/** Linear counts from 1 for urgent to 4 for low. 0 is none, which goes last. */
const rank = ({ priority }: TaskIssue) => priority || 5;

/**
 * Every issue of every team that is unstarted and has no person on it, the
 * most urgent first. `hasMore` when there are more than Linear gives at once.
 */
export async function listReadyIssues(client: LinearClient) {
  const { nodes, hasMore } = await collect(EVERYTHING, async (page) => {
    const variables = { filter: READY_FILTER, ...page };
    return (await client.query(READY, variables, readySchema)).issues;
  });
  const issues = nodes
    .map(toTaskIssue)
    .toSorted(
      (one, other) =>
        rank(one) - rank(other) ||
        one.identifier.localeCompare(other.identifier, "en", { numeric: true }),
    );
  return { issues, hasMore };
}

const ONE = `
  query TaskIssue($id: String!) {
    issue(id: $id) { ${TASK} description }
  }
`;

const oneSchema = z.object({
  issue: taskSchema.extend({ description: z.string().nullable() }),
});

/** One issue with its text, whatever state it's in. Throws `not_found` when Linear has none. */
export async function getTaskIssue(client: LinearClient, id: string) {
  const { issue } = await client.query(ONE, { id }, oneSchema);
  return { ...toTaskIssue(issue), description: issue.description };
}
