import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts } from "../../lines";
import { quoteOf, sentLines } from "../../operations/gmail/describe-mail";
import { replyRecipients } from "../../operations/gmail/reply-recipients";
import { readMail, replyTo } from "../../servers/mail";
import { text } from "../inputs";
import {
  attachment,
  bcc,
  body,
  cc,
  FILE_NAME_MISSING,
  hasFileName,
  to,
  toMail,
} from "./write-inputs";

export const replyTool = defineServerTool("gmail", {
  name: "google_gmail_reply",
  title: "Reply to a mail",
  description:
    "Answer an email, in its conversation. Goes to who sent it, or with all: true to everybody on it. Can't be undone. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z
    .strictObject({
      id: text().describe(
        "The ID of the message to answer, not of the conversation.",
      ),
      body,
      all: z
        .boolean()
        .default(false)
        .describe("Also to everybody else who got it."),
      to: to.describe("Only these instead, separated by commas."),
      cc,
      bcc,
      ...attachment,
    })
    .refine(hasFileName, FILE_NAME_MISSING),
  privateInputs: ["body", "file", "fileName"],
  action: ({ id }) => `answer message ${id}`,
  async preview({ id, bcc, ...asked }, google) {
    const mail = await readMail(google, id);
    const { to, cc } = await replyRecipients(google, mail, asked);
    return parts(
      lines([
        ["Goes to", to],
        ["Cc", cc],
        ["Bcc", bcc],
      ]),
      "It answers this mail:",
      lines(sentLines(mail)),
      quoteOf(mail),
    );
  },
  async run({ id, all, to, cc, ...rest }, google) {
    // Read as for the preview, so that it goes to exactly those the owner saw.
    const mail = await readMail(google, id);
    const recipients = await replyRecipients(google, mail, { all, to, cc });
    return replyTo(google, id, { ...toMail(rest), ...recipients });
  },
});
