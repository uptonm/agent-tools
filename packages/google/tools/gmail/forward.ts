import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts } from "../../lines";
import { quoteOf, sentLines } from "../../operations/gmail/describe-mail";
import { forwardMail, readMail } from "../../servers/mail";
import { text } from "../inputs";
import {
  bcc,
  body,
  cc,
  hasRecipient,
  NO_RECIPIENT,
  recipients,
  to,
} from "./write-inputs";

export const forwardTool = defineServerTool("gmail", {
  name: "google_gmail_forward",
  title: "Forward a mail",
  description:
    "Forward an email with its attachments. Can't be undone. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z
    .strictObject({
      id: text().describe("The ID of the message to forward."),
      to,
      cc,
      bcc,
      body: body.optional().describe("Text to put above it. Plain."),
    })
    .refine(hasRecipient, NO_RECIPIENT),
  privateInputs: ["body"],
  action: ({ id, ...mail }) => `forward message ${id} to ${recipients(mail)}`,
  async preview({ id }, google) {
    const mail = await readMail(google, id);
    return parts(
      "This mail is forwarded, with all of its attachments:",
      lines(sentLines(mail)),
      quoteOf(mail),
    );
  },
  run: ({ id, ...mail }, google) => forwardMail(google, id, mail),
});
