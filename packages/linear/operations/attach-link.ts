import type { Plan } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearContext } from "../connect";
import { describeIssue, readIssueNow } from "./issue-now";
import { save } from "./save";

/** `skipLinkback`, or Linear writes a comment on a GitHub pull request that it links, for everyone there. */
const ATTACH_LINK = `
  mutation AttachLink($issueId: String!, $url: String!, $title: String) {
    attachmentLinkURL(issueId: $issueId, url: $url, title: $title, skipLinkback: true) {
      success
      attachment { id title url }
    }
  }
`;

const attachedSchema = z.object({
  attachment: z.object({ id: z.string(), title: z.string(), url: z.string() }),
});

export async function planAttachment(
  { client }: LinearContext,
  input: { issue: string; url: string; title?: string },
): Promise<Plan> {
  const { url, title } = input;
  const issue = await readIssueNow(client, input.issue);
  return {
    description: `Would add this link to ${describeIssue(issue)}:\n${title ? `${title}, ` : ""}${url}`,
    async apply() {
      const { attachment } = await save(client, {
        document: ATTACH_LINK,
        field: "attachmentLinkURL",
        variables: { issueId: issue.id, url, title },
        result: attachedSchema,
        toDo: "attach the link",
      });
      return { issue: { identifier: issue.identifier }, link: attachment };
    },
  };
}
