import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../../client";
import { collect, EVERYTHING, pageOf } from "../../pages";
import type { Team } from "../list-teams";
import { isSame, pickOne } from "./pick-one";

const STATES = `
  query States($filter: WorkflowStateFilter, $first: Int!, $after: String) {
    workflowStates(filter: $filter, first: $first, after: $after) {
      nodes { id name type }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const statesSchema = z.object({
  workflowStates: pageOf(
    z.object({ id: z.string(), name: z.string(), type: z.string() }),
  ),
});

async function listStates(client: LinearClient, teamId: string | undefined) {
  const filter = teamId && { team: { id: { eq: teamId } } };
  const { nodes } = await collect(EVERYTHING, async (page) => {
    const variables = { filter, ...page };
    return (await client.query(STATES, variables, statesSchema)).workflowStates;
  });
  return nodes;
}

/** The one state with this id or name in a team. */
export async function findStateId(
  client: LinearClient,
  teamId: string,
  name: string,
): Promise<string> {
  const states = await listStates(client, teamId);
  return pickOne(
    "state",
    name,
    states.filter(
      (state) => isSame(state.id, name) || isSame(state.name, name),
    ),
    (state) => `${state.name} (${state.type}, ${state.id})`,
    states.map((state) => state.name),
  ).id;
}

/** For filters. Without a team, a name stands for that state in every team. */
export async function findStateIds(
  client: LinearClient,
  team: Team | undefined,
  name: string,
): Promise<string[]> {
  if (team) return [await findStateId(client, team.id, name)];
  const states = await listStates(client, undefined);
  const matches = states.filter(
    (state) => isSame(state.id, name) || isSame(state.name, name),
  );
  if (matches.length === 0) {
    const names = [...new Set(states.map((state) => state.name))].join(", ");
    throw new ToolError("not_found", `No state "${name}". Use: ${names}.`);
  }
  return matches.map(({ id }) => id);
}
