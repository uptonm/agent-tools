import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";
import { CLOSED } from "./actionable-order";

/** What the queue needs to know about an issue: its text, and whether it's ready. */
export const PLAN_ISSUE = `
  id identifier title description url priority archivedAt trashed
  state { type }
  assignee { id }
  team { id }
  project { id }
  labels { nodes { name parent { name } } }
  inverseRelations(first: 25) { nodes { type issue { identifier state { type } } } }
`;

export const planIssueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  url: z.url(),
  priority: z.number(),
  archivedAt: z.string().nullable(),
  trashed: z.boolean().nullable(),
  state: z.object({ type: z.string() }),
  assignee: z.object({ id: z.string() }).nullable(),
  team: z.object({ id: z.string() }),
  project: z.object({ id: z.string() }).nullable(),
  labels: z.object({
    nodes: z.array(
      z.object({
        name: z.string(),
        parent: z.object({ name: z.string() }).nullable(),
      }),
    ),
  }),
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

export function toPlanIssue(issue: z.output<typeof planIssueSchema>) {
  const { id, identifier, title, url, priority } = issue;
  return {
    ...{ id, identifier, title, url, priority },
    /** Never null, so that no text and an empty one are the same. */
    description: issue.description ?? "",
    /** The kind of state, such as `unstarted`. */
    state: issue.state.type,
    teamId: issue.team.id,
    /** Linear's ID of its project. Undefined when it has none. */
    plan: issue.project?.id,
    labels: issue.labels.nodes,
    /** Whether a person has it. Nobody is told who. */
    hasPerson: issue.assignee !== null,
    isGone: issue.archivedAt !== null || issue.trashed === true,
    /** The issues that block this one and aren't closed. It comes after them. */
    waitsFor: issue.inverseRelations.nodes
      .filter(
        ({ type, issue: other }) =>
          type === "blocks" && !CLOSED.includes(other.state.type),
      )
      .map(({ issue: other }) => other.identifier),
  };
}

export type PlanIssue = ReturnType<typeof toPlanIssue>;

const ALL = `
  query PlanIssues($filter: IssueFilter, $first: Int!, $after: String) {
    issues(filter: $filter, first: $first, after: $after, orderBy: createdAt) {
      nodes { ${PLAN_ISSUE} }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const allSchema = z.object({ issues: pageOf(planIssueSchema) });

/** Linear counts from 1 for urgent to 4 for low. 0 is none, which goes last. */
const rank = ({ priority }: PlanIssue) => priority || 5;

/**
 * The issues of these projects that aren't closed, the most urgent first and
 * then by number. `hasMore` when there are more than Linear gives at once.
 */
export async function listPlanIssues(
  client: LinearClient,
  projects: readonly string[],
) {
  if (projects.length === 0) return { issues: [], hasMore: false };
  const filter = {
    project: { id: { in: projects } },
    state: { type: { in: ["backlog", "unstarted", "started"] } },
  };
  const { nodes, hasMore } = await collect(EVERYTHING, async (page) => {
    const variables = { filter, ...page };
    return (await client.query(ALL, variables, allSchema)).issues;
  });
  const issues = nodes
    .map(toPlanIssue)
    .filter(({ isGone }) => !isGone)
    .toSorted(
      (one, other) =>
        rank(one) - rank(other) ||
        one.identifier.localeCompare(other.identifier, "en", { numeric: true }),
    );
  return { issues, hasMore };
}

const PROJECTS = `
  query TaskProjects($filter: ProjectFilter, $first: Int!, $after: String) {
    projects(filter: $filter, first: $first, after: $after) {
      nodes { id name url }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const projectsSchema = z.object({
  projects: pageOf(
    z.object({ id: z.string(), name: z.string(), url: z.url() }),
  ),
});

/** The projects that aren't completed or canceled, by name. */
export async function listOpenProjects(client: LinearClient) {
  const filter = { status: { type: { nin: ["completed", "canceled"] } } };
  const { nodes } = await collect(EVERYTHING, async (page) => {
    const variables = { filter, ...page };
    return (await client.query(PROJECTS, variables, projectsSchema)).projects;
  });
  return nodes
    .map(({ id, name }) => ({ id, name }))
    .toSorted((one, other) =>
      one.name.localeCompare(other.name, "en", { numeric: true }),
    );
}

/** These projects as Linear has them now, whatever their status. One that's gone isn't among them. */
export async function listProjectsById(
  client: LinearClient,
  ids: readonly string[],
) {
  if (ids.length === 0) return [];
  const filter = { id: { in: ids } };
  const { nodes } = await collect(EVERYTHING, async (page) => {
    const variables = { filter, ...page };
    return (await client.query(PROJECTS, variables, projectsSchema)).projects;
  });
  return nodes;
}
