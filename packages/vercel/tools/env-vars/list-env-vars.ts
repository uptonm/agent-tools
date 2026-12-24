import { z } from "zod";
import { listEnvVars } from "../../operations/env-vars";
import { defineVercelTool } from "../../vercel-tool";
import { projectRef } from "../inputs";

export const listEnvVarsTool = defineVercelTool({
  name: "vercel_list_env_vars",
  description:
    "List a Vercel project's environment variables: their names, where they count, who made them, and whether Agent Tools can change them. Never shows a value.",
  effect: "read",
  input: z.strictObject({ project: projectRef }),
  run: ({ project }, context) => listEnvVars(context, project),
});
