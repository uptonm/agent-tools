import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listTeams } from "../operations/list-teams";

export const listTeamsTool = defineLinearTool({
  name: "linear_list_teams",
  description: "List the Linear teams, each with its id, key and name.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, { client }) => listTeams(client),
});
