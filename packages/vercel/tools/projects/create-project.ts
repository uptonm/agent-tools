import { z } from "zod";
import { planProject } from "../../operations/changes/projects";
import { defineVercelChange } from "../../vercel-tool";
import { buildSettings, projectName, text } from "../inputs";

export const createProjectTool = defineVercelChange({
  name: "vercel_create_project",
  description:
    "Add a project to the Vercel team. With a repo, Vercel builds every push there from then on. Without confirm: true, it shows what it would add.",
  effect: "write",
  careful: "May go live",
  input: z.strictObject({
    name: projectName.describe("The new project's name."),
    repo: text()
      .regex(/^[\w.-]+\/[\w.-]+$/, "Must be owner/name.")
      .optional()
      .describe("The GitHub repo to connect, as owner/name."),
    ...buildSettings,
  }),
  action: ({ name, repo }) =>
    `add the project ${name}${repo ? ` for the repo ${repo}` : ""} to Vercel`,
  plan: (project, context) => planProject(context, project),
});
