import type { LinearClient } from "../client";
import { readProjectStatuses } from "./find/project-status";
import { readStates } from "./find/state";
import { findTeamIfGiven } from "./find/team";

/** The states of issues, which each team has its own of, and the ones of projects. */
export async function listStates(
  client: LinearClient,
  teamRef: string | undefined,
) {
  const team = await findTeamIfGiven(client, teamRef);
  const [states, projectStates] = await Promise.all([
    readStates(client, team?.id),
    readProjectStatuses(client),
  ]);
  return {
    issueStates: states.map(({ team, ...state }) => ({
      ...state,
      team: team.key,
    })),
    projectStates,
  };
}
