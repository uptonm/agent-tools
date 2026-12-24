import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listStates } from "../operations/list-states";
import { teamToRead } from "./inputs";

export const listStatesTool = defineLinearTool({
  name: "linear_list_states",
  description:
    "List the states that Linear issues can be in, which each team has its own of, and the ones of projects.",
  effect: "read",
  input: z.strictObject({ team: teamToRead }),
  run: ({ team }, { client, defaultTeam }) =>
    listStates(client, team ?? defaultTeam),
});
