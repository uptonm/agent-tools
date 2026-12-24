import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { sendMail } from "../../servers/mail";
import {
  attachment,
  bcc,
  body,
  cc,
  FILE_NAME_MISSING,
  hasFileName,
  hasRecipient,
  NO_RECIPIENT,
  recipients,
  subject,
  to,
  toMail,
} from "./write-inputs";

export const sendMessageTool = defineServerTool("gmail", {
  name: "google_gmail_send_message",
  description:
    "Send a new email from my Gmail address. Can't be undone. To answer one, use google_gmail_reply. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z
    .strictObject({ to, cc, bcc, subject, body, ...attachment })
    .refine(hasRecipient, NO_RECIPIENT)
    .refine(hasFileName, FILE_NAME_MISSING),
  privateInputs: ["subject", "body", "file", "fileName"],
  action: (mail) => `send an email to ${recipients(mail)}`,
  run: (input, google) => sendMail(google, toMail(input)),
});
