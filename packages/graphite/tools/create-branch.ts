import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";
import { branch } from "./inputs";

const input = z.strictObject({
  name: z
    .string()
    .regex(
      /^\w[\w./-]*$/,
      "Use only letters, digits and . _ / -, and don't start with a sign. Graphite would change the name.",
    )
    .describe("The new branch's name."),
  message: z.string().trim().min(1).describe("The commit message."),
});

export const createBranchTool = defineTool({
  name: "graphite_create_branch",
  description:
    "Create a branch on top of the one that's checked out, and commit what's staged to it. Stages nothing itself.",
  effect: "write",
  careful: false,
  input,
  action: ({ name }) => `create ${name} from what's staged`,
  run: ({ name, message }) => act(["create", name, `--message=${message}`]),
});

export const createBranchOnTool = defineTool({
  name: "graphite_create_branch_on",
  description:
    "Create a branch on a named base and commit staged changes to it.",
  effect: "write",
  careful: false,
  input: input.extend({ onto: branch.describe("The base branch.") }),
  action: ({ name, onto }) => `create ${name} on ${onto} from what's staged`,
  run: ({ name, onto, message }) =>
    act(["create", name, `--onto=${onto}`, `--message=${message}`, "--no-ai"]),
});
