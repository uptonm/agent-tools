import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";

export const syncStackTool = defineTool({
  name: "graphite_sync_stack",
  description:
    "Pull the trunk and restack open branches on it. `output` names any branch that Graphite skipped, or deleted because of your own Graphite settings.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({}),
  action: () => "sync every branch with the remote",
  run: () => act(["sync"], 120),
});
