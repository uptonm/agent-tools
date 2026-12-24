import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";

export const createBranchTool = defineTool({
  name: "graphite_create_branch",
  description:
    "Create a branch on top of the one that's checked out, and commit what's staged to it. Stages nothing itself.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    name: z
      .string()
      .regex(
        /^\w[\w./-]*$/,
        "Use only letters, digits and . _ / -, and don't start with a sign. Graphite would change the name.",
      )
      .describe("The new branch's name."),
    message: z.string().trim().min(1).describe("The commit message."),
  }),
  action: ({ name }) => `create ${name} from what's staged`,
  run: ({ name, message }) => act(["create", name, `--message=${message}`]),
});
