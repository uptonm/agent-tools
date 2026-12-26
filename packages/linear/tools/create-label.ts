import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { createLabel } from "../operations/labels";
import { text } from "./inputs";

export const createLabelTool = defineLinearTool({
  name: "linear_create_label",
  description:
    "Create a label or single-select label group for Linear issues, for one team or for all of them. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z
    .strictObject({
      name: text().max(80).describe("What it's called."),
      team: text()
        .optional()
        .describe(
          "The team's key, exact name or UUID. Every team gets it without one.",
        ),
      description: text().max(255).optional().describe("What it's for."),
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, "Must be like #EB5757.")
        .optional()
        .describe("Such as #EB5757."),
      isGroup: z
        .boolean()
        .optional()
        .describe("Create a group that allows one label per issue."),
      parentId: z
        .uuid()
        .optional()
        .describe("The UUID of the group this label belongs to."),
    })
    .refine(
      ({ isGroup, parentId }) => !(isGroup && parentId),
      "A label group cannot belong to another group.",
    ),
  action: ({ name, team, isGroup, parentId }) =>
    `create the ${isGroup ? "label group" : "label"} "${name}"${parentId ? ` in group ${parentId}` : ""} for ${team ? `team "${team}"` : "every team"}`,
  run: (label, { client }) => createLabel(client, label),
});
