import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planUnlink } from "../operations/link-issues";
import { issueRef } from "./inputs";

export const unlinkIssuesTool = definePreviewedTool({
  name: "linear_unlink_issues",
  description:
    "Take away the link between two Linear issues, whatever it says. The issues stay. Without confirm: true, it shows the link.",
  effect: "destructive",
  careful: "Deletes a link",
  input: z.strictObject({
    issue: issueRef,
    relatedIssue: issueRef.describe("The other issue, such as ENG-124."),
  }),
  action: ({ issue, relatedIssue }) =>
    `remove the link between ${issue} and ${relatedIssue}`,
  ...planned(planUnlink),
});
