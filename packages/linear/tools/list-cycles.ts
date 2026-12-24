import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listCycles } from "../operations/list-cycles";
import { limit, teamToRead } from "./inputs";

export const listCyclesTool = defineLinearTool({
  name: "linear_list_cycles",
  description:
    "List Linear cycles with their number, name, dates and progress.",
  effect: "read",
  input: z.strictObject({
    team: teamToRead,
    active: z
      .boolean()
      .default(false)
      .describe("Only cycles that are running now."),
    limit: limit(30),
  }),
  run: ({ team, ...query }, { client, defaultTeam }) =>
    listCycles(client, { ...query, team: team ?? defaultTeam }),
});
