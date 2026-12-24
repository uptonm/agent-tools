import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { findPerson } from "./find/person";
import { findProject } from "./find/project";
import { findStateIds } from "./find/state";
import { findTeamIfGiven } from "./find/team";
import { ISSUE_ROW, issueRowSchema, toIssueRow } from "./issue-row";

const ISSUES = `
  query Issues($filter: IssueFilter, $archived: Boolean, $first: Int!, $after: String) {
    issues(filter: $filter, includeArchived: $archived, first: $first, after: $after, orderBy: updatedAt) {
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
  updatedSince?: string;
  archived: boolean;
  limit: number;
  pageToken?: string;
}

export async function listIssues(client: LinearClient, query: IssueQuery) {
  const team = await findTeamIfGiven(client, query.team);
  const [stateIds, assignee, project] = await Promise.all([
    query.state && findStateIds(client, team, query.state),
    query.assignee && findPerson(client, query.assignee),
    query.project && findProject(client, query.project),
  ]);
  const filter = {
    ...(team && { team: { id: { eq: team.id } } }),
    ...(stateIds && { state: { id: { in: stateIds } } }),
    ...(assignee && { assignee: { id: { eq: assignee.id } } }),
    ...(project && { project: { id: { eq: project.id } } }),
    ...(query.updatedSince && { updatedAt: { gte: query.updatedSince } }),
    ...(query.archived && { archivedAt: { null: false } }),
  };
  const { archived } = query;
  const { nodes, ...more } = await collect(
    query.limit,
    async (page) => {
      const variables = { filter, archived, ...page };
      return (await client.query(ISSUES, variables, issuesSchema)).issues;
    },
    query.pageToken,
  );
  return { issues: nodes.map(toIssueRow), ...more };
}
