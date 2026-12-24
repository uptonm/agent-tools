import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { findPersonId } from "./find/person";
import { findProjectId } from "./find/project";
import { findStateIds } from "./find/state";
import { findTeamIfGiven } from "./find/team";
import { ISSUE_ROW, issueRowSchema, toIssueRow } from "./issue-row";

const ISSUES = `
  query Issues($filter: IssueFilter, $first: Int!, $after: String) {
    issues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) {
      nodes { ${ISSUE_ROW} }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const issuesSchema = z.object({ issues: pageOf(issueRowSchema) });

interface IssueQuery {
  team?: string;
  state?: string;
  assignee?: string;
  project?: string;
  limit: number;
}

export async function listIssues(client: LinearClient, query: IssueQuery) {
  const team = await findTeamIfGiven(client, query.team);
  const [stateIds, assigneeId, projectId] = await Promise.all([
    query.state && findStateIds(client, team, query.state),
    query.assignee && findPersonId(client, query.assignee),
    query.project && findProjectId(client, query.project),
  ]);
  const filter = {
    ...(team && { team: { id: { eq: team.id } } }),
    ...(stateIds && { state: { id: { in: stateIds } } }),
    ...(assigneeId && { assignee: { id: { eq: assigneeId } } }),
    ...(projectId && { project: { id: { eq: projectId } } }),
  };
  const { nodes, hasMore } = await collect(
    query.limit,
    async (page) =>
      (await client.query(ISSUES, { filter, ...page }, issuesSchema)).issues,
  );
  return { issues: nodes.map(toIssueRow), hasMore };
}
