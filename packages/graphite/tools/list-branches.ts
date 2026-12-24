import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { listBranches } from "../operations/list-branches";

export const listBranchesTool = defineTool({
  name: "graphite_list_branches",
  description:
    "List the branches Graphite tracks in this repository: each one's parent, whether it's a trunk, and whether it needs a restack.",
  effect: "read",
  input: z.strictObject({}),
  run: () => listBranches(),
});
