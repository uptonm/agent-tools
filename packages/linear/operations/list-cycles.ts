import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { CYCLE, cycleSchema, getActiveCycle } from "./cycle";
import { findTeamIfGiven } from "./find/team";

const CYCLES = `
  query Cycles($filter: CycleFilter, $first: Int!, $after: String) {
    cycles(filter: $filter, first: $first, after: $after) {
      nodes { ${CYCLE} team { key } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const cyclesSchema = z.object({
  cycles: pageOf(cycleSchema.extend({ team: z.object({ key: z.string() }) })),
});

interface CycleQuery {
  team?: string;
  active: boolean;
  limit: number;
}

function isActive(cycle: z.output<typeof cycleSchema>): boolean {
  const now = Date.now();
  return Date.parse(cycle.startsAt) <= now && now < Date.parse(cycle.endsAt);
}

export async function listCycles(client: LinearClient, query: CycleQuery) {
  const team = await findTeamIfGiven(client, query.team);
  // Linear knows a team's active cycle. It could be on any page of the list.
  if (query.active && team) {
    const cycle = await getActiveCycle(client, team.id);
    return {
      cycles: cycle ? [{ ...cycle, team: team.key, active: true }] : [],
      hasMore: false,
    };
  }
  const filter = {
    ...(team && { team: { id: { eq: team.id } } }),
    ...(query.active && { isActive: { eq: true } }),
  };
  const { nodes, hasMore } = await collect(
    query.limit,
    async (page) =>
      (await client.query(CYCLES, { filter, ...page }, cyclesSchema)).cycles,
  );
  return {
    cycles: nodes.map((cycle) => ({
      ...cycle,
      team: cycle.team.key,
      active: isActive(cycle),
    })),
    hasMore,
  };
}
