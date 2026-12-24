import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";

export const mergeStackTool = defineTool({
  name: "graphite_merge_stack",
  description:
    "Merge every pull request from the trunk up to the checked-out branch.",
  effect: "destructive",
  careful: "May go live",
  input: z.strictObject({}),
  action: () =>
    "merge every pull request from the trunk up to the checked-out branch",
  run: () => act(["merge"], 120),
});
