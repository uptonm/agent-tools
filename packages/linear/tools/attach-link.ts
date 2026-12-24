import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planAttachment } from "../operations/attach-link";
import { issueRef, text } from "./inputs";

export const attachLinkTool = definePreviewedTool({
  name: "linear_attach_link",
  description:
    "Add a link to a Linear issue, such as a pull request or a page. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    issue: issueRef,
    url: z.url({ protocol: /^https?$/ }).describe("The link."),
    title: text().optional().describe("What the link is called on the issue."),
  }),
  action: ({ issue, url }) => `add the link ${url} to issue ${issue}`,
  ...planned(planAttachment),
});
