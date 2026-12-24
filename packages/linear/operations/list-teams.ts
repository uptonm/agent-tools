import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, EVERYTHING, pageOf } from "../pages";

const TEAMS = `
  query Teams($first: Int!, $after: String) {
    teams(first: $first, after: $after) {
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
