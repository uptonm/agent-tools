import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { HEALTHS, planProjectReport } from "../operations/project-updates";
import { projectRef, text } from "./inputs";

export const createProjectUpdateTool = definePreviewedTool({
  name: "linear_create_project_update",
  description:
    "Post a status update on a Linear project, in your name. It also sets the project's health, and Linear tells the people who follow the project. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    project: projectRef,
    body: text().describe("The update, in Markdown."),
    health: z.enum(HEALTHS).describe("How the project is doing."),
  }),
  privateInputs: ["body"],
  action: ({ project, health }) =>
    `post an update on project "${project}" that says ${health}`,
  ...planned(planProjectReport),
});
