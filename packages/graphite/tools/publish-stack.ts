import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { act } from "../client";
import { branch, branchToRead } from "./inputs";
import { submitTargetArgs, withSubmitPreview } from "./submit-preview";

const input = z.strictObject({
  branch: branch.describe("A tracked branch in the stack to submit."),
  targetTrunk: branchToRead.describe(
    "The remote base. Defaults to the configured target of the stack's trunk.",
  ),
});

function stackChange(
  name: "graphite_publish_stack" | "graphite_queue_stack",
  description: string,
  careful: string,
  verb: string,
  option: "--publish" | "--merge-when-ready",
): Tool {
  const tool = defineTool({
    name,
    description,
    effect: "destructive",
    careful,
    input,
    action: ({ branch }) => `submit the stack at ${branch} and ${verb}`,
    run: ({ branch, targetTrunk }) =>
      act(
        [
          "submit",
          `--branch=${branch}`,
          "--stack",
          option,
          "--no-edit",
          "--no-ai",
          ...submitTargetArgs(targetTrunk),
        ],
        120,
      ),
  });
  return withSubmitPreview(tool, "stack");
}

export const stackPublishingTools = [
  stackChange(
    "graphite_publish_stack",
    "Push the named stack and publish its draft pull requests.",
    "Sends to other people",
    "publish its draft pull requests",
    "--publish",
  ),
  stackChange(
    "graphite_queue_stack",
    "Push the named stack and mark its pull requests to merge when ready.",
    "May go live",
    "mark its pull requests to merge when ready",
    "--merge-when-ready",
  ),
];
