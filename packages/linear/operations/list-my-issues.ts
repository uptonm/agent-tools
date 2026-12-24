import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { CLOSED, inActionableOrder } from "./actionable-order";
import { findStateIds } from "./find/state";
import { ISSUE_ROW, issueRowSchema, toIssueRow } from "./issue-row";

const MY_ISSUES = `
  query MyIssues($filter: IssueFilter, $first: Int!, $after: String) {
    viewer {
      assignedIssues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) {
        nodes { ${ISSUE_ROW} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const myIssuesSchema = z.object({
  viewer: z.object({ assignedIssues: pageOf(issueRowSchema) }),
});

/** Linear can't sort by what to do next, so that sorts this many recent issues. */
export const SORTED_AT_MOST = 100;

export const ORDERS = ["updated", "actionable"] as const;

interface MyIssuesQuery {
  state?: string;
  order: (typeof ORDERS)[number];
  limit: number;
}

export async function listMyIssues(client: LinearClient, query: MyIssuesQuery) {
  const { state, order, limit } = query;
  const filter = {
    state: state
      ? { id: { in: await findStateIds(client, undefined, state) } }
      : { type: { nin: CLOSED } },
  };
  const { nodes, hasMore } = await collect(
    order === "actionable" ? SORTED_AT_MOST : limit,
    async (page) => {
      const variables = { filter, ...page };
      return (await client.query(MY_ISSUES, variables, myIssuesSchema)).viewer
        .assignedIssues;
    },
  );
  const rows = nodes.map(toIssueRow);
  const sorted = order === "actionable" ? inActionableOrder(rows) : rows;
  return {
    // `state` was a plain name before the other tools came, and stays one.
    issues: sorted.slice(0, limit).map((issue) => ({
      ...issue,
      state: issue.state.name,
      stateType: issue.state.type,
    })),
    hasMore: hasMore || sorted.length > limit,
  };
}
