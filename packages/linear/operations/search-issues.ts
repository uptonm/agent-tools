import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { findTeamIfGiven } from "./find/team";
import { ISSUE_ROW, issueRowSchema, toIssueRow } from "./issue-row";

const SEARCH = `
  query SearchIssues($term: String!, $filter: IssueFilter, $first: Int!, $after: String) {
    searchIssues(term: $term, filter: $filter, first: $first, after: $after) {
      nodes { ${ISSUE_ROW} }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const searchSchema = z.object({ searchIssues: pageOf(issueRowSchema) });

interface Search {
  query: string;
  team?: string;
  limit: number;
  pageToken?: string;
}

export async function searchIssues(client: LinearClient, search: Search) {
  const team = await findTeamIfGiven(client, search.team);
  const filter = team && { team: { id: { eq: team.id } } };
  const { nodes, ...more } = await collect(
    search.limit,
    async (page) => {
      const variables = { term: search.query, filter, ...page };
      return (await client.query(SEARCH, variables, searchSchema)).searchIssues;
    },
    search.pageToken,
  );
  return { issues: nodes.map(toIssueRow), ...more };
}
