import { z } from "zod";
import { listProjects } from "../operations/list-projects";
import { defineVercelTool } from "../vercel-tool";
import { limit } from "./inputs";

export const listProjectsTool = defineVercelTool({
  name: "vercel_list_projects",
  description:
    "List the Vercel team's projects, each with its framework and linked repo.",
  effect: "read",
  input: z.strictObject({ limit: limit(50) }),
  run: (input, { client }) => listProjects(client, input.limit),
});
