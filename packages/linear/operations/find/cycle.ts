import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../../client";
import { collect, EVERYTHING, pageOf } from "../../pages";
import { getActiveCycle } from "../cycle";
import { isSame, isUuid, pickOne } from "./pick-one";

const CYCLES_OF = `
  query CyclesOf($filter: CycleFilter, $first: Int!, $after: String) {
    cycles(filter: $filter, first: $first, after: $after) {
      nodes { id number name }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const cycleSchema = z.object({
  id: z.string(),
  number: z.number(),
  name: z.string().nullable(),
});
type Cycle = z.output<typeof cycleSchema>;

export const cycleName = ({ number, name }: Omit<Cycle, "id">) =>
  name ? `${number} (${name})` : String(number);

/** A team's cycle by its number, name or ID, or the one that's running for "active". */
export async function findCycle(
  client: LinearClient,
  teamId: string,
  ref: string,
): Promise<Cycle> {
  if (isSame(ref, "active")) {
    const active = await getActiveCycle(client, teamId);
    if (active) return active;
    throw new ToolError("not_found", "The issue's team has no active cycle.");
  }
  const which = isUuid(ref)
    ? { id: { eq: ref.toLowerCase() } }
    : /^\d+$/.test(ref)
      ? { number: { eq: Number(ref) } }
      : { name: { eqIgnoreCase: ref } };
  const filter = { team: { id: { eq: teamId } }, ...which };
  const { nodes } = await collect(EVERYTHING, async (page) => {
    const schema = z.object({ cycles: pageOf(cycleSchema) });
    const variables = { filter, ...page };
    return (await client.query(CYCLES_OF, variables, schema)).cycles;
  });
  return pickOne(
    "cycle in the issue's team",
    ref,
    nodes,
    (cycle) => `${cycleName(cycle)} (${cycle.id})`,
  );
}
