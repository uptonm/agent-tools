import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { getOverview } from "../operations/overview";

export const getOverviewTool = defineBeszelTool({
  name: "beszel_get_overview",
  description:
    "See how all machines Beszel watches are doing: how many are up or down, how many alerts are firing, and each one's load.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => getOverview(client),
});
