import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";
import { syncWithoutCleanup } from "../operations/sync-without-cleanup";

export const syncStackTool = defineTool({
  name: "graphite_sync_stack",
  description:
    "Pull the trunk and restack open branches on it. `output` names any branch that Graphite skipped, or deleted because of your own Graphite settings.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({}),
  action: () => "sync every branch with the remote",
  run: () => act(["sync"], 120),
});

export const syncAllTrunksTool = defineTool({
  name: "graphite_sync_all_trunks",
  description:
    "Sync branches across all configured trunks and optionally restack them.",
  effect: "destructive",
  careful: "Updates all trunks",
  input: z.strictObject({ skipRestack: z.boolean().default(false) }),
  action: () => "sync all configured trunks and their branches with the remote",
  run: ({ skipRestack }) =>
    syncWithoutCleanup([
      "sync",
      "--all",
      ...(skipRestack ? ["--no-restack"] : []),
    ]),
});

export const syncWithoutRestackTool = defineTool({
  name: "graphite_sync_without_restack",
  description:
    "Sync the current trunk and its branches with the remote, leaving restack for a separate call.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({}),
  action: () => "sync the current trunk without restacking its branches",
  run: () => syncWithoutCleanup(["sync", "--no-restack"]),
});

export const syncAndCleanUpTool = defineTool({
  name: "graphite_sync_and_clean_up",
  description:
    "Sync the current trunk and delete local branches for merged or closed pull requests.",
  effect: "destructive",
  careful: "Deletes local branches",
  input: z.strictObject({}),
  action: () =>
    "sync the current trunk and delete local branches for merged or closed pull requests",
  run: () => act(["sync", "--delete-all"], 120),
});
