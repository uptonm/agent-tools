import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { createDraft } from "../../servers/mail";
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

export const createDraftTool = defineServerTool("gmail", {
  name: "google_gmail_create_draft",
  description:
    "Write a Gmail draft. Nobody gets it until it's sent. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z
    .strictObject({
      to,
      cc,
      bcc,
      subject,
      body,
      replyToMessageId: text()
        .optional()
        .describe("The ID of the message that this answers, if it does."),
      ...attachment,
    })
    .refine(hasFileName, FILE_NAME_MISSING),
  privateInputs: ["subject", "body", "file", "fileName"],
  action: ({ to }) => `write a draft${to ? ` to ${to.join(", ")}` : ""}`,
  run: (input, google) => createDraft(google, toMail(input)),
});
