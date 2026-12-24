import { z } from "zod";
import { planEnvVar } from "../../operations/changes/env-vars";
import { defineVercelChange } from "../../vercel-tool";
import { environments, projectRef, text } from "../inputs";

export const setEnvVarTool = defineVercelChange({
  name: "vercel_set_env_var",
  description:
    "Add an environment variable to a Vercel project, or give one a new value if vercel_list_env_vars says `canChange`: usually only those that Agent Tools made itself. The site only notices with its next deployment. The value never comes back, and the owner who approves it only sees how long it is. Needs confirm: true.",
  effect: "destructive",
  careful: "Can break a site",
  input: z.strictObject({
    project: projectRef,
    name: text()
      .max(256)
      .regex(
        /^[A-Za-z_]\w*$/,
        "Must have only letters, digits and underscores.",
      )
      .describe("The variable's name, such as API_KEY."),
    value: z.string().min(1).max(60_000).describe("The value to set."),
    environments,
    sensitive: z
      .boolean()
      .optional()
      .describe(
        "Whether nobody can read it on Vercel again. A new one is, unless it's for development.",
      ),
  }),
  secretInputs: ["value"],
  action: ({ project, name, environments }) =>
    `set the environment variable ${name} of the project ${project}, for ${environments.join(", ")}`,
  plan: ({ project, ...variable }, context) =>
    planEnvVar(context, project, variable),
});
