import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";
import { CLOSED } from "./actionable-order";

const FIELDS = `
  id identifier title url priority archivedAt trashed
  project { id name }
  parent { id }
  state { type }
  labels { nodes { name parent { name } } }
`;
const PAGE = `nodes { ${FIELDS} } pageInfo { hasNextPage endCursor }`;

const LIST = `
  query TaskList($filter: IssueFilter, $first: Int!, $after: String) {
    issues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) {
      ${PAGE}
    }
  }
`;
const SEARCH = `
  query TaskListSearch($term: String!, $first: Int!, $after: String) {
    searchIssues(term: $term, first: $first, after: $after) { ${PAGE} }
  }
`;
const EXACT = `
  query TaskListIssue($id: String!) { issue(id: $id) { ${FIELDS} } }
`;

const issueSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  url: z.url(),
  priority: z.number(),
  archivedAt: z.string().nullable(),
  trashed: z.boolean().nullable(),
  project: z.object({ id: z.string(), name: z.string() }).nullable(),
  parent: z.object({ id: z.string() }).nullable(),
  state: z.object({ type: z.string() }),
  labels: z.object({
    nodes: z.array(
      z.object({
        name: z.string(),
        parent: z.object({ name: z.string() }).nullable(),
      }),
    ),
  }),
});
const listSchema = z.object({ issues: pageOf(issueSchema) });
const searchSchema = z.object({ searchIssues: pageOf(issueSchema) });
const exactSchema = z.object({ issue: issueSchema.nullable() });

function toTaskIssue({
  archivedAt: _archive,
  trashed: _trash,
  parent,
  state,
  labels,
  ...issue
}: z.output<typeof issueSchema>) {
  return {
    ...issue,
    parentId: parent?.id,
    state: state.type,
    closed: CLOSED.includes(state.type),
    labels: labels.nodes,
  };
}

export type TaskListIssue = ReturnType<typeof toTaskIssue>;

export interface TaskListResult {
  issues: TaskListIssue[];
  hasMore: boolean;
  incomplete?: boolean;
}

export interface TaskListQuery {
  readonly find: string;
  readonly queuedIds: readonly string[];
}

const byFilter = (client: LinearClient, filter: object, limit = EVERYTHING) =>
  collect(limit, async (page) => {
    return (await client.query(LIST, { filter, ...page }, listSchema)).issues;
  });

async function search(client: LinearClient, term: string) {
  if (/^[\w-]+-\d+$/.test(term)) {
    try {
      const { issue } = await client.query(
        EXACT,
        { id: term.toUpperCase() },
        exactSchema,
      );
      return { nodes: issue ? [issue] : [], hasMore: false };
    } catch (error) {
      if (!(error instanceof ToolError) || error.code !== "not_found")
        throw error;
      return { nodes: [], hasMore: false };
    }
  }
  return collect(EVERYTHING, async (page) => {
    return (await client.query(SEARCH, { term, ...page }, searchSchema))
      .searchIssues;
  });
}

/** Recent open and closed issues, with workspace search and nearby hierarchy. */
export async function listTaskIssues(
  client: LinearClient,
  { find, queuedIds }: TaskListQuery,
): Promise<TaskListResult> {
  const issues = new Map<string, TaskListIssue>();
  let incomplete = false;
  let hasMore = false;
  async function add(
    read: Promise<{ nodes: z.output<typeof issueSchema>[]; hasMore: boolean }>,
  ) {
    try {
      const page = await read;
      hasMore ||= page.hasMore;
      for (const node of page.nodes) {
        if (node.archivedAt === null && !node.trashed) {
          issues.set(node.id, toTaskIssue(node));
        }
      }
    } catch {
      incomplete = true;
    }
  }
  await Promise.all([
    add(byFilter(client, { state: { type: { nin: CLOSED } } })),
    add(byFilter(client, { state: { type: { in: CLOSED } } })),
    ...(find ? [add(search(client, find))] : []),
  ]);

  // A queue issue or a parent can fall outside either recent window. Fetch
  // those by ID, following ancestors until every known link has been tried.
  const tried = new Set<string>();
  const missing = () =>
    [
      ...new Set([
        ...queuedIds,
        ...Array.from(issues.values(), ({ parentId }) => parentId),
      ]),
    ].filter((id): id is string => !!id && !issues.has(id) && !tried.has(id));
  for (let ids = missing(); ids.length; ids = missing()) {
    for (let start = 0; start < ids.length; start += 50) {
      const batch = ids.slice(start, start + 50);
      for (const id of batch) tried.add(id);
      await add(byFilter(client, { id: { in: batch } }, batch.length));
      incomplete ||= batch.some((id) => !issues.has(id));
    }
  }

  return {
    issues: [...issues.values()].toSorted(
      (one, other) =>
        (one.priority || 5) - (other.priority || 5) ||
        one.identifier.localeCompare(other.identifier, "en", { numeric: true }),
    ),
    hasMore,
    incomplete,
  };
}
