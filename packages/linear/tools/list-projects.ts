import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listProjects, PROJECT_STATES } from "../operations/list-projects";

export const listProjectsTool = defineLinearTool({
  name: "linear_list_projects",
  description:
    "List Linear projects with their state, health, progress, dates and lead.",
  effect: "read",
  input: z.strictObject({
    state: z.enum(PROJECT_STATES).optional().describe("Only this state."),
  }),
  run: ({ state }, { client }) => listProjects(client, state),
});
