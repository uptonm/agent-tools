import { z } from "zod";
import type { LinearClient } from "../client";

export const CYCLE = "id number name startsAt endsAt progress";

export const cycleSchema = z.object({
  id: z.string(),
  number: z.number(),
  name: z.string().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  progress: z.number(),
});

const ACTIVE_CYCLE = `
  query ActiveCycle($teamId: String!) {
    team(id: $teamId) { activeCycle { ${CYCLE} } }
  }
`;

const activeCycleSchema = z.object({
  team: z.object({ activeCycle: cycleSchema.nullable() }),
});

/** The cycle a team is in now, or null when it's between cycles or has none. */
export async function getActiveCycle(client: LinearClient, teamId: string) {
  const { team } = await client.query(
    ACTIVE_CYCLE,
    { teamId },
    activeCycleSchema,
  );
  return team.activeCycle;
}
