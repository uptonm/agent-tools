import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { createLabel } from "../operations/labels";
import { text } from "./inputs";

export const createLabelTool = defineLinearTool({
  name: "linear_create_label",
  description:
    "Create a label for Linear issues, for one team or for all of them. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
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
  }),
  action: ({ name, team }) =>
    `create the label "${name}" for ${team ? `team "${team}"` : "every team"}`,
  run: (label, { client }) => createLabel(client, label),
});
