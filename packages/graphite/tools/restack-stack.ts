import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";
import { branch } from "./inputs";

export const restackStackTool = defineTool({
  name: "graphite_restack_stack",
  description:
    "Rebase every branch in the stack onto its parent. Stops at a conflict and says how to go on or cancel.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    branch: branch
      .optional()
      .describe("Restack from this branch. Defaults to the checked-out one."),
  }),
  action: ({ branch }) => `restack from ${branch ?? "the checked-out branch"}`,
  run: ({ branch }) =>
    act(["restack", ...(branch ? [`--branch=${branch}`] : [])], 60),
});
