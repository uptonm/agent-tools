import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listProjectUpdates } from "../operations/project-updates";
import { limit, pageToken, projectRef } from "./inputs";

export const listProjectUpdatesTool = defineLinearTool({
  name: "linear_list_project_updates",
  description:
    "Read the status updates of a Linear project, newest first, with its health at the time.",
  effect: "read",
  input: z.strictObject({ project: projectRef, limit: limit(10), pageToken }),
  run: (input, { client }) => listProjectUpdates(client, input),
});
