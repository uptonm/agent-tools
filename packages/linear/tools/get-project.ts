import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { getProject } from "../operations/get-project";
import { projectRef } from "./inputs";

export const getProjectTool = defineLinearTool({
  name: "linear_get_project",
  description:
    "Get one Linear project in full, with its description, overview, teams and milestones.",
  effect: "read",
  input: z.strictObject({ project: projectRef }),
  run: ({ project }, { client }) => getProject(client, project),
});
