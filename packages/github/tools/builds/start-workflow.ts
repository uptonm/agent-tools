import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planWorkflow } from "../../operations/changes/builds";
import { branch, inRepo, repo, text } from "../inputs";

const NOT_INPUTS =
  'Must be a JSON object of texts, such as {"environment":"staging"}.';

export const startWorkflowTool = defineGithubChange({
  name: "github_start_workflow",
  description:
    "Start a GitHub Actions workflow that can be started by hand, which may deploy something. Needs confirm: true.",
  effect: "destructive",
  careful: "May go live",
  input: z.strictObject({
    workflow: text()
      .regex(/^[\w.-]+$/, "Must be the file's name, such as deploy.yml.")
      .describe("The workflow's file name, such as deploy.yml, or its ID."),
    ref: branch()
      .optional()
      .describe("The branch or tag. Defaults to the repo's default branch."),
    inputs: z
      .string()
      .default("{}")
      .transform((value, context) => {
        try {
          return z.record(z.string(), z.string()).parse(JSON.parse(value));
        } catch {
          context.addIssue(NOT_INPUTS);
          return z.NEVER;
        }
      })
      .describe(
        'What the workflow asks for, as a JSON object of texts: {"environment":"staging"}.',
      ),
    repo,
  }),
  action: ({ workflow, ref, repo }) =>
    `start the workflow ${workflow} on ${ref ?? "the default branch"} ${inRepo(repo)}`,
  plan: ({ workflow, ref, inputs, repo }, { client, repoFrom }) =>
    planWorkflow(client, repoFrom(repo), workflow, ref, inputs),
});
