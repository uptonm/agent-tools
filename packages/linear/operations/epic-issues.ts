import { z } from "zod";
import type { LinearClient } from "../client";
import { pageOf } from "../pages";

// The issues that are small enough to ask for 250 at once: an ID, the kind of
// state, and the project.

const PAGE_SIZE = 250;
/** After this many, the answer says that it isn't all. */
const MOST_PAGES = 4;

const EPIC_ISSUES = `
  query EpicIssues($filter: IssueFilter, $first: Int!, $after: String) {
    issues(filter: $filter, first: $first, after: $after, orderBy: createdAt) {
      nodes { id state { type } project { id name url } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const epicIssueSchema = z.object({
  id: z.string(),
  state: z.object({ type: z.string() }),
  project: z.object({ id: z.string(), name: z.string(), url: z.url() }),
});

const epicIssuesSchema = z.object({ issues: pageOf(epicIssueSchema) });

/** In a project that's still open, and not dropped itself. Linear leaves out what's archived or deleted. */
const FILTER = {
  project: {
    null: false,
    status: { type: { nin: ["completed", "canceled"] } },
  },
  state: { type: { nin: ["canceled", "duplicate"] } },
};

/** A project that's still open, with the issues in it that count. */
export interface Epic {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  /** Each issue's own ID and the kind of state it's in, such as `completed`. */
  readonly issues: readonly { readonly id: string; readonly state: string }[];
}

/**
 * Every project that isn't completed or canceled and has an issue, by name,
 * with its issues. Issues that are canceled or duplicates aren't in it.
 * `hasMore` when Linear has more issues than this reads.
 */
export async function listEpicIssues(
  client: LinearClient,
): Promise<{ epics: Epic[]; hasMore: boolean }> {
  const epics = new Map<string, Epic & { issues: Epic["issues"][number][] }>();
  let after: string | undefined;
  let hasMore = true;
  for (let pages = 0; hasMore && pages < MOST_PAGES; pages++) {
    const variables = { filter: FILTER, first: PAGE_SIZE, after };
    const { issues } = await client.query(
      EPIC_ISSUES,
      variables,
      epicIssuesSchema,
    );
    for (const { id, state, project } of issues.nodes) {
      const epic = epics.get(project.id) ?? { ...project, issues: [] };
      epic.issues.push({ id, state: state.type });
      epics.set(project.id, epic);
    }
    const { hasNextPage, endCursor } = issues.pageInfo;
    // An empty page with a cursor would otherwise go on forever.
    hasMore = hasNextPage && issues.nodes.length > 0 && Boolean(endCursor);
    after = endCursor ?? undefined;
  }
  return {
    epics: [...epics.values()].toSorted((one, other) =>
      one.name.localeCompare(other.name, "en", { numeric: true }),
    ),
    hasMore,
  };
}
