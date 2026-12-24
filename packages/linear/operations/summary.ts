import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { CLOSED, inActionableOrder } from "./actionable-order";
import { getActiveCycle } from "./cycle";
import { findTeamIfGiven } from "./find/team";
import { ISSUE_ROW, issueRowSchema, toIssueRow } from "./issue-row";
import { listProjects } from "./list-projects";

const ISSUES_AT_MOST = 50;

const MY_ACTIVE_ISSUES = `
  query MyActiveIssues($filter: IssueFilter, $first: Int!, $after: String) {
    viewer {
      assignedIssues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) {
        nodes {
          ${ISSUE_ROW}
          inverseRelations(first: 25) {
            nodes { type issue { identifier title state { type } } }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const activeIssueSchema = issueRowSchema.extend({
  inverseRelations: z.object({
    nodes: z.array(
      z.object({
        type: z.string(),
        issue: z.object({
          identifier: z.string(),
          title: z.string(),
          state: z.object({ type: z.string() }),
        }),
      }),
    ),
  }),
});
type ActiveIssue = z.output<typeof activeIssueSchema>;

const myActiveIssuesSchema = z.object({
  viewer: z.object({ assignedIssues: pageOf(activeIssueSchema) }),
});

/** A blocker shows up on the blocked issue as a relation from the other side. */
function openBlockers(issue: ActiveIssue) {
  return issue.inverseRelations.nodes
    .filter(
      (relation) =>
        relation.type === "blocks" &&
        !CLOSED.includes(relation.issue.state.type),
    )
    .map(({ issue: { identifier, title } }) => ({ identifier, title }));
}

async function listMyActiveIssues(client: LinearClient, teamId?: string) {
  const filter = {
    ...(teamId && { team: { id: { eq: teamId } } }),
    state: { type: { in: ["triage", "started", "unstarted"] } },
  };
  return collect(ISSUES_AT_MOST, async (page) => {
    const variables = { filter, ...page };
    const { viewer } = await client.query(
      MY_ACTIVE_ISSUES,
      variables,
      myActiveIssuesSchema,
    );
    return viewer.assignedIssues;
  });
}

async function listProjectsAtRisk(client: LinearClient) {
  const { projects } = await listProjects(client);
  return projects.filter(
    ({ state, health }) =>
      !CLOSED.includes(state) && (health === "atRisk" || health === "offTrack"),
  );
}

export async function summarize(client: LinearClient, teamName?: string) {
  const team = await findTeamIfGiven(client, teamName);
  const [mine, activeCycle, projectsAtRisk] = await Promise.all([
    listMyActiveIssues(client, team?.id),
    team ? getActiveCycle(client, team.id) : null,
    listProjectsAtRisk(client),
  ]);
  return {
    team: team ? { key: team.key, name: team.name } : null,
    myActiveIssues: inActionableOrder(mine.nodes.map(toIssueRow)),
    hasMoreIssues: mine.hasMore,
    blockedIssues: mine.nodes
      .map((issue) => ({
        identifier: issue.identifier,
        title: issue.title,
        blockedBy: openBlockers(issue),
      }))
      .filter(({ blockedBy }) => blockedBy.length > 0),
    activeCycle,
    projectsAtRisk,
  };
}
