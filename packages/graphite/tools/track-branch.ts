import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";
import { branch } from "./inputs";

export const trackBranchTool = defineTool({
  name: "graphite_track_branch",
  description:
    "Start tracking an existing branch with Graphite. A branch that is tracked already moves to the new parent.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    branch: branch.describe("The branch to track."),
    parent: branch.describe("The branch it's based on. Must be tracked."),
  }),
  action: ({ branch, parent }) => `track ${branch} on top of ${parent}`,
  run: ({ branch, parent }) => act(["track", branch, `--parent=${parent}`]),
});
