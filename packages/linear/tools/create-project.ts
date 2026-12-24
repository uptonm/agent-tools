import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { createProject } from "../operations/create-project";
import {
  date,
  description,
  lead,
  overview,
  projectState,
  text,
} from "./inputs";

export const createProjectTool = defineLinearTool({
  name: "linear_create_project",
  description: "Create a Linear project for one team. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    name: text().describe("What it's called."),
    team: text().describe(
      "The team's key, exact name or UUID. Always needed: the default team is only for reads.",
    ),
    description: description.describe(
      "The short description under the name, as plain text.",
    ),
    overview,
    state: projectState,
    lead,
    startDate: date.describe("The start date, as YYYY-MM-DD."),
    targetDate: date.describe("The target date, as YYYY-MM-DD."),
  }),
  privateInputs: ["description", "overview"],
  action: ({ name, team }) => `create project "${name}" in team "${team}"`,
  run: (project, { client }) => createProject(client, project),
});
