import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planLink, RELATIONS } from "../operations/link-issues";
import { issueRef } from "./inputs";

export const linkIssuesTool = definePreviewedTool({
  name: "linear_link_issues",
  description:
    "Say how two Linear issues belong together. An issue that duplicates another one gets closed. Without confirm: true, it shows both issues and how they're linked now.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({
    issue: issueRef,
    relation: z
      .enum(RELATIONS)
      .describe("What the first issue is to the second."),
    relatedIssue: issueRef.describe("The second issue, such as ENG-124."),
  }),
  action: ({ issue, relation, relatedIssue }) =>
    `say that ${issue} ${relation.replaceAll("-", " ")} ${relatedIssue}`,
  ...planned(planLink),
});
