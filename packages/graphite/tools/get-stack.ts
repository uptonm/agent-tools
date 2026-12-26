import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";
import { syncWithoutCleanup } from "../operations/sync-without-cleanup";
import { branch } from "./inputs";

const input = z.strictObject({
  ref: branch.describe("A branch name or pull request number."),
  remoteUpstack: z.boolean().default(false),
  checkout: z.boolean().default(false),
  downstack: z.boolean().default(false),
  unfrozen: z.boolean().default(false),
  skipRestack: z.boolean().default(false),
});

function getStackArgs({
  ref,
  remoteUpstack,
  checkout,
  downstack,
  unfrozen,
  skipRestack,
}: z.output<typeof input>) {
  return [
    "get",
    ref,
    checkout ? "--checkout" : "--no-checkout",
    ...(remoteUpstack ? ["--remote-upstack"] : []),
    ...(downstack ? ["--downstack"] : []),
    ...(unfrozen ? ["--unfrozen"] : []),
    ...(skipRestack ? ["--no-restack"] : []),
  ];
}

export const getStackTool = defineTool({
  name: "graphite_get_stack",
  description:
    "Fetch the stack for a branch or pull request and update local branches.",
  effect: "destructive",
  careful: "Updates local branches",
  input,
  action: () =>
    "fetch the stack for a branch or pull request and update local branches",
  run: (values) => syncWithoutCleanup(getStackArgs(values)),
});

export const getStackAndCleanUpTool = defineTool({
  name: "graphite_get_stack_and_clean_up",
  description:
    "Fetch a stack and delete local branches for merged or closed pull requests during the fetch.",
  effect: "destructive",
  careful: "Deletes local branches",
  input,
  action: ({ ref }) =>
    `fetch the stack for ${ref} and delete local branches for merged or closed pull requests`,
  run: (values) => act([...getStackArgs(values), "--delete-all"], 120),
});
