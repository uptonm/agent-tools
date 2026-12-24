import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { getBranch } from "../operations/get-branch";
import { branchToRead } from "./inputs";

export const getBranchTool = defineTool({
  name: "graphite_get_branch",
  description:
    "Get one branch's parent, children, pull request and newest commit. `info` is all of Graphite's own text.",
  effect: "read",
  input: z.strictObject({ branch: branchToRead }),
  run: ({ branch }) => getBranch(branch),
});
