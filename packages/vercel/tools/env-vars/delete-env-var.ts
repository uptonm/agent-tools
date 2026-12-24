import { z } from "zod";
import { planEnvVarRemoval } from "../../operations/changes/env-vars";
import { defineVercelChange } from "../../vercel-tool";
import { projectRef, text } from "../inputs";

export const deleteEnvVarTool = defineVercelChange({
  name: "vercel_delete_env_var",
  description:
    "Delete an environment variable from a Vercel project, if vercel_list_env_vars says `canChange`: usually only those that Agent Tools made itself. The site only notices with its next deployment. Without confirm: true, it shows which one that is.",
  effect: "destructive",
  careful: "Can break a site",
  input: z.strictObject({
    project: projectRef,
    id: text().describe("The variable's id, from vercel_list_env_vars."),
  }),
  action: ({ project, id }) =>
    `delete the environment variable ${id} of the project ${project}`,
  plan: ({ project, id }, context) => planEnvVarRemoval(context, project, id),
});
