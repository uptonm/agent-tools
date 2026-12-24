import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { checkBranch } from "../operations/check-branch";
import { branchToRead } from "./inputs";

export const checkBranchTool = defineTool({
  name: "graphite_check_branch",
  description:
    "Check that a branch is ready: tracked, with a parent, not in need of a restack, and no uncommitted changes. Fixes nothing.",
  effect: "read",
  input: z.strictObject({ branch: branchToRead }),
  run: ({ branch }) => checkBranch(branch),
});
