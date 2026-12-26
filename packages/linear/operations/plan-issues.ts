import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import {
  collect,
  collectAll,
  EVERYTHING,
  finishPage,
  pageInfo,
  pageOf,
} from "../pages";
import { CLOSED } from "./actionable-order";
import { ISSUE_LABELS, issueLabels, issueLabelsSchema } from "./issue-labels";

const RELATIONS =
  "nodes { type issue { identifier state { type } } } pageInfo { hasNextPage endCursor }";
const relation = z.object({
  type: z.string(),
  issue: z.object({
    identifier: z.string(),
    state: z.object({ type: z.string() }),
  }),
});
const MORE_RELATIONS = `
  query PlanIssueRelations($id: String!, $first: Int!, $after: String) {
    issue(id: $id) { inverseRelations(first: $first, after: $after) { ${RELATIONS} } }
  }
`;
const relationsSchema = z.object({
  issue: z.object({ inverseRelations: pageOf(relation) }),
});

/** What the queue needs to know about an issue: its text, and whether it's ready. */
export const PLAN_ISSUE = `
  id identifier title description url priority archivedAt trashed
  state { type }
  assignee { id }
  team { id }
  project { id }
  ${ISSUE_LABELS}
  inverseRelations(first: 25) { ${RELATIONS} }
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
  labels: issueLabelsSchema,
  inverseRelations: pageOf(relation).extend({ pageInfo: pageInfo.optional() }),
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
    waitsFor: [
      ...new Set(
        issue.inverseRelations.nodes
          .filter(
            ({ type, issue: other }) =>
              type === "blocks" && !CLOSED.includes(other.state.type),
          )
          .map(({ issue: other }) => other.identifier),
      ),
    ],
  };
}

export type PlanIssue = ReturnType<typeof toPlanIssue>;

export async function readPlanIssue(
  client: LinearClient,
  node: z.output<typeof planIssueSchema>,
) {
  const { id } = node;
  const [labels, relations] = await Promise.all([
    issueLabels(client, id, node.labels),
    finishPage(node.inverseRelations, async (page) => {
      return (
        await client.query(MORE_RELATIONS, { id, ...page }, relationsSchema)
      ).issue.inverseRelations;
    }),
  ]);
  return toPlanIssue({
    ...node,
    labels: { nodes: labels },
    inverseRelations: { nodes: relations },
  });
}

const EXACT = `
  query QueuePickupIssue($id: String!) {
    issue(id: $id) { ${PLAN_ISSUE} }
  }
`;
const exactSchema = z.object({ issue: planIssueSchema.nullable() });

export async function findPlanIssue(client: LinearClient, id: string) {
  const before = client.warnings.length;
  const { issue } = await client.query(EXACT, { id }, exactSchema);
  const found = issue && (await readPlanIssue(client, issue));
  if (client.warnings.length > before)
    throw new ToolError("upstream", "Linear returned an incomplete task.");
  return found;
}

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
  complete = false,
  allOpenStates = false,
) {
  if (projects.length === 0) return { issues: [], hasMore: false };
  const filter = {
    project: { id: { in: projects } },
    state: {
      type: allOpenStates
        ? { nin: CLOSED }
        : { in: ["backlog", "unstarted", "started"] },
    },
  };
  const pageOfIssues = async (page: { first: number; after?: string }) => {
    // The root page also requests labels and relations for every issue.
    // Leave room for those connections under Linear's per-query complexity limit.
    const variables = { filter, ...page, first: Math.min(page.first, 25) };
    return (await client.query(ALL, variables, allSchema)).issues;
  };
  const warnings = client.warnings.length;
  const { nodes, hasMore, interrupted } = complete
    ? {
        nodes: await collectAll(pageOfIssues),
        hasMore: false,
        interrupted: false,
      }
    : await collect(EVERYTHING, pageOfIssues);
  if (interrupted)
    throw new ToolError(
      "upstream",
      "Linear did not finish the list. Try again.",
    );
  const unique = new Map(nodes.map((node) => [node.id, node]));
  const visible = [...unique.values()].filter(
    ({ archivedAt, trashed }) => archivedAt === null && !trashed,
  );
  const issues = await Promise.all(
    visible.map((node) => readPlanIssue(client, node)),
  );
  if (client.warnings.length > warnings)
    throw new ToolError(
      "upstream",
      "Linear returned an incomplete plan. Try again.",
    );
  return {
    issues: issues.toSorted(
      (one, other) =>
        rank(one) - rank(other) ||
        one.identifier.localeCompare(other.identifier, "en", { numeric: true }),
    ),
    hasMore,
  };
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

async function projectPage(
  client: LinearClient,
  filter: object,
  page: { first: number; after?: string },
) {
  const before = client.warnings.length;
  const { projects } = await client.query(
    PROJECTS,
    { filter, ...page },
    projectsSchema,
  );
  if (client.warnings.length !== before)
    throw new ToolError(
      "upstream",
      "Linear returned an incomplete project list.",
    );
  return projects;
}

/** The projects that aren't completed or canceled, by name. */
export async function listOpenProjects(client: LinearClient, complete = false) {
  const filter = { status: { type: { nin: ["completed", "canceled"] } } };
  const load = (page: { first: number; after?: string }) =>
    projectPage(client, filter, page);
  const nodes = complete
    ? await collectAll(load)
    : (await collect(EVERYTHING, load)).nodes;
  return [...new Map(nodes.map((node) => [node.id, node])).values()]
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
  const nodes = await collectAll((page) => projectPage(client, filter, page));
  return [...new Map(nodes.map((node) => [node.id, node])).values()];
}
