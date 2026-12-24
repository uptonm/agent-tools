import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { summarize } from "../operations/summary";
import { teamToRead } from "./inputs";

export const getSummaryTool = defineLinearTool({
  name: "linear_get_summary",
  description:
    "Where things stand in Linear: my active issues with what to do first on top, which of them are blocked and by what, the team's active cycle, and projects at risk.",
  effect: "read",
  input: z.strictObject({ team: teamToRead }),
  run: ({ team }, { client, defaultTeam }) =>
    summarize(client, team ?? defaultTeam),
});
