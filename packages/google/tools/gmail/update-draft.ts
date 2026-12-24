import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts } from "../../lines";
import { headLines, wholeText } from "../../operations/gmail/describe-mail";
import { hasAttachments, readDraft, updateDraft } from "../../servers/mail";
import { text } from "../inputs";
import {
  attachment,
  bcc,
  body,
  cc,
  FILE_NAME_MISSING,
  hasFileName,
  subject,
  to,
  toMail,
} from "./write-inputs";

export const updateDraftTool = defineServerTool("gmail", {
  name: "google_gmail_update_draft",
  description:
    "Change a Gmail draft. What you leave out stays, except attachments: Google drops those, so send the file again. Needs confirm: true.",
  effect: "destructive",
  careful: "Replaces what's there",
  input: z
    .strictObject({
      id: text().describe("The draft's ID, which is not its message's ID."),
      to,
      cc,
      bcc,
      subject,
      body: body.optional(),
      ...attachment,
    })
    .refine(hasFileName, FILE_NAME_MISSING)
    .refine(
      ({ id: _, ...change }) =>
        Object.values(change).some((value) => value !== undefined),
      "Nothing to change. Send to, cc, bcc, subject, body or file.",
    ),
  privateInputs: ["subject", "body", "file", "fileName"],
  action: ({ id }) => `change draft ${id}`,
  async preview({ id }, google) {
    const [draft, hasFiles] = await Promise.all([
      readDraft(google, id),
      hasAttachments(google, id),
    ]);
    return parts(
      "The draft as it is now:",
      lines(headLines(draft)),
      wholeText(draft),
      hasFiles &&
        `It holds files or pictures. Changing it here removes them.${draft.viewUrl ? ` To keep them, change it in Gmail: ${draft.viewUrl}` : ""}`,
    );
  },
  run: ({ id, ...change }, google) => updateDraft(google, id, toMail(change)),
});
