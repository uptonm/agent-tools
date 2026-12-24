import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts } from "../../lines";
import { headLines, wholeText } from "../../operations/gmail/describe-mail";
import { hasAttachments, readDraft, sendMail } from "../../servers/mail";
import { text } from "../inputs";

export const sendDraftTool = defineServerTool("gmail", {
  name: "google_gmail_send_draft",
  description:
    "Send a Gmail draft as it is. Can't be undone. Needs confirm: true.",
  effect: "destructive",
  careful: "Sends to other people",
  input: z.strictObject({
    id: text().describe("The draft's ID, which is not its message's ID."),
  }),
  action: ({ id }) => `send draft ${id}`,
  async preview({ id }, google) {
    const [draft, hasFiles] = await Promise.all([
      readDraft(google, id),
      hasAttachments(google, id),
    ]);
    const { toRecipients, ccRecipients, bccRecipients, viewUrl } = draft;
    if ([toRecipients, ccRecipients, bccRecipients].flat().length === 0) {
      throw new ToolError(
        "invalid_input",
        "This draft has no recipient yet. Add one with google_gmail_update_draft.",
      );
    }
    return parts(
      lines(headLines(draft)),
      wholeText(draft),
      hasFiles &&
        `This draft also holds files or pictures, and Google doesn't say which. Look at it in Gmail before you approve${viewUrl ? `: ${viewUrl}` : "."}`,
    );
  },
  run: ({ id }, google) => sendMail(google, { draftId: id }),
});
