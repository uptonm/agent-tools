import type { LinearClient } from "../../client";
import { listTeams, type Team } from "../list-teams";
import { isSame, pickOne } from "./pick-one";

/** By id or key first, then by name. */
export async function findTeam(
  client: LinearClient,
  name: string,
): Promise<Team> {
  const { teams } = await listTeams(client);
  const exact = teams.find(
    ({ id, key }) => isSame(id, name) || isSame(key, name),
  );
  if (exact) return exact;
  return pickOne(
    "team",
    name,
    teams.filter((team) => isSame(team.name, name)),
    (team) => `${team.name} (${team.key})`,
    teams.map(({ key }) => key),
  );
}

/** Undefined means every team. */
export async function findTeamIfGiven(
  client: LinearClient,
  name: string | undefined,
): Promise<Team | undefined> {
  return name === undefined ? undefined : findTeam(client, name);
}
