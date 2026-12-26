import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";

const TEAMS = `
  query Teams($first: Int!, $after: String, $filter: TeamFilter) {
    teams(first: $first, after: $after, filter: $filter) {
      nodes { id key name }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const teamSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
});
export type Team = z.output<typeof teamSchema>;

const teamsSchema = z.object({ teams: pageOf(teamSchema) });

export async function listTeams(client: LinearClient) {
  const { nodes, hasMore } = await collect(
    EVERYTHING,
    async (page) => (await client.query(TEAMS, page, teamsSchema)).teams,
  );
  return { teams: nodes, hasMore };
}

/** A workspace team key, independent of the issues on any one page. */
export async function hasTeamKey(client: LinearClient, key: string) {
  const before = client.warnings.length;
  const filter = { key: { eqIgnoreCase: key } };
  const { teams } = await client.query(
    TEAMS,
    { first: 1, filter },
    teamsSchema,
  );
  if (
    client.warnings.length !== before ||
    (!teams.nodes.length && teams.pageInfo.hasNextPage)
  )
    throw new ToolError("upstream", "Linear could not verify the team key.");
  return teams.nodes.length > 0;
}
