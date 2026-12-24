import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listLabels } from "../operations/labels";
import { teamToRead } from "./inputs";

export const listLabelsTool = defineLinearTool({
  name: "linear_list_labels",
  description:
    "List the labels that Linear issues can have: a team's own, and the ones that every team has. A group of labels can't be put on an issue itself.",
  effect: "read",
  input: z.strictObject({ team: teamToRead }),
  run: ({ team }, { client, defaultTeam }) =>
    listLabels(client, team ?? defaultTeam),
});
