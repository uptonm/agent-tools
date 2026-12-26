import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";
import { CLOSED } from "./actionable-order";
import { ISSUE_LABELS, issueLabels, issueLabelsSchema } from "./issue-labels";
import { hasTeamKey } from "./list-teams";

const RECENT_PER_STATE = 1000;

export const taskIdentifierPrefix = (text: string) =>
  /^([a-z][a-z0-9]*)-\d+$/i.exec(text)?.[1]?.toLowerCase();

const FIELDS = `
  id identifier title url priority archivedAt trashed
  project { id name }
  parent { id }
  state { type }
  ${ISSUE_LABELS}
`;
const PAGE = `nodes { ${FIELDS} } pageInfo { hasNextPage endCursor }`;

const LIST = `
  query TaskList($filter: IssueFilter, $first: Int!, $after: String, $archived: Boolean) {
    issues(filter: $filter, first: $first, after: $after, orderBy: updatedAt, includeArchived: $archived) {
      ${PAGE}
    }
  }
`;
const SEARCH = `
  query TaskListSearch($filter: IssueFilter!, $first: Int!, $after: String) {
    issues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) { ${PAGE} }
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
  labels: issueLabelsSchema,
});
const listSchema = z.object({ issues: pageOf(issueSchema) });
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

export type TaskListIssue = ReturnType<typeof toTaskIssue> & {
  labelsUnavailable?: true;
};

export interface TaskListResult {
  issues: TaskListIssue[];
  hasMore: boolean;
  next?: TaskListCursors;
  incomplete?: boolean;
  /** An exact lookup's stable issue ID, or null when that issue does not exist. */
  exactIssueId?: string | null;
  /** Linear could not settle if the query names an issue number. */
  numberLookupUnavailable?: boolean;
  /** IDs belonging to the current text-search page. Other issues provide context. */
  searchIds?: Set<string>;
}

export type TaskListCursors = Partial<
  Record<"open" | "closed" | "search", string>
>;

export interface TaskListQuery {
  readonly find: string;
  readonly queuedIds: readonly string[] | Promise<readonly string[]>;
  readonly after?: TaskListCursors;
}

const byFilter = (
  client: LinearClient,
  filter: object,
  limit: number,
  archived = false,
  after?: string,
  keepOnError = false,
) =>
  collect(
    limit,
    async (page) => {
      return (
        await client.query(LIST, { filter, archived, ...page }, listSchema)
      ).issues;
    },
    after,
    keepOnError,
  );

async function issueNumber(client: LinearClient, term: string) {
  try {
    const before = client.warnings.length;
    const { issue } = await client.query(
      EXACT,
      { id: term.toUpperCase() },
      exactSchema,
    );
    if (client.warnings.length !== before)
      throw new ToolError(
        "upstream",
        "Linear could not verify the issue number.",
      );
    return issue;
  } catch (error) {
    if (!(error instanceof ToolError) || error.code !== "not_found")
      throw error;
    return null;
  }
}

async function search(client: LinearClient, term: string, after?: string) {
  const prefix = taskIdentifierPrefix(term);
  if (prefix) {
    try {
      const issue = await issueNumber(client, term);
      if (issue || (await hasTeamKey(client, prefix))) {
        return {
          nodes: issue ? [issue] : [],
          hasMore: false,
          exactIssueId: issue?.id ?? null,
        };
      }
    } catch {
      return { nodes: [], hasMore: false, numberLookupUnavailable: true };
    }
  }
  const contains = { containsIgnoreCase: term };
  const filter = { or: [{ title: contains }, { project: { name: contains } }] };
  return collect(
    EVERYTHING,
    async (page) => {
      return (await client.query(SEARCH, { filter, ...page }, listSchema))
        .issues;
    },
    after,
    true,
  );
}

/** Recent open and closed issues, with workspace search and nearby hierarchy. */
export async function listTaskIssues(
  client: LinearClient,
  { find, queuedIds, after = {} }: TaskListQuery,
): Promise<TaskListResult> {
  const issues = new Map<string, TaskListIssue>();
  const labelsToRead = new Map<string, z.output<typeof issueLabelsSchema>>();
  const found = new Set<string>();
  let incomplete = false;
  let hasMore = false;
  let exactIssueId: string | null | undefined;
  let numberLookupUnavailable: boolean | undefined;
  let searchIds: Set<string> | undefined;
  const warnings = client.warnings.length;
  const next: TaskListCursors = {};
  async function add(
    read: Promise<{
      nodes: z.output<typeof issueSchema>[];
      hasMore: boolean;
      nextPageToken?: string;
      exactIssueId?: string | null;
      numberLookupUnavailable?: boolean;
      interrupted?: true;
    }>,
    view?: keyof TaskListCursors,
  ) {
    try {
      const page = await read;
      incomplete ||= !!page.interrupted;
      if (view === "search") {
        exactIssueId = page.exactIssueId;
        numberLookupUnavailable = page.numberLookupUnavailable;
        if (exactIssueId === undefined && !numberLookupUnavailable)
          searchIds = new Set(
            page.nodes
              .filter(({ archivedAt, trashed }) => !archivedAt && !trashed)
              .map(({ id }) => id),
          );
      }
      if (view) {
        hasMore ||= page.hasMore;
        if (page.nextPageToken) next[view] = page.nextPageToken;
        else if (page.hasMore) incomplete = true;
      }
      for (const node of page.nodes) {
        found.add(node.id);
        if (node.archivedAt === null && !node.trashed) {
          issues.set(node.id, toTaskIssue(node));
          if (node.labels.pageInfo?.hasNextPage)
            labelsToRead.set(node.id, node.labels);
        }
      }
    } catch {
      incomplete = true;
    }
  }
  await Promise.all([
    add(
      byFilter(
        client,
        { state: { type: { nin: CLOSED } } },
        RECENT_PER_STATE,
        false,
        after.open,
        true,
      ),
      "open",
    ),
    add(
      byFilter(
        client,
        { state: { type: { in: CLOSED } } },
        RECENT_PER_STATE,
        false,
        after.closed,
        true,
      ),
      "closed",
    ),
    ...(find ? [add(search(client, find, after.search), "search")] : []),
  ]);

  // A queue issue or a parent can fall outside either recent window. Fetch
  // those by ID, following ancestors until every known link has been tried.
  const queued = await queuedIds;
  const tried = new Set<string>();
  const missing = () =>
    [
      ...new Set([
        ...queued,
        ...Array.from(issues.values(), ({ parentId }) => parentId),
      ]),
    ].filter((id): id is string => !!id && !found.has(id) && !tried.has(id));
  for (let ids = missing(); ids.length; ids = missing()) {
    for (let start = 0; start < ids.length; start += 50) {
      const batch = ids.slice(start, start + 50);
      for (const id of batch) tried.add(id);
      await add(byFilter(client, { id: { in: batch } }, batch.length, true));
      incomplete ||= batch.some((id) => !found.has(id));
    }
  }

  for (const [id, first] of labelsToRead) {
    const issue = issues.get(id);
    if (!issue) continue;
    try {
      issue.labels = await issueLabels(client, id, first);
    } catch {
      issue.labelsUnavailable = true;
      incomplete = true;
    }
  }

  return {
    issues: [...issues.values()].toSorted(
      (one, other) =>
        (one.priority || 5) - (other.priority || 5) ||
        one.identifier.localeCompare(other.identifier, "en", { numeric: true }),
    ),
    hasMore,
    next,
    incomplete: incomplete || client.warnings.length !== warnings,
    exactIssueId,
    numberLookupUnavailable,
    searchIds,
  };
}
