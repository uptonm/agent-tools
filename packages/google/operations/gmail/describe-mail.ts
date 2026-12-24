import { ToolError } from "@agent-tools/internal";
import { type Line, startOf } from "../../lines";
import type { Mail } from "../../servers/mail";

/** As much as somebody can read before they approve. The same limit holds for what an agent writes itself. */
const MOST_TO_READ = 20_000;
/** Enough of somebody else's mail to know which one it is. */
const MOST_TO_QUOTE = 3_000;

/** Who a mail goes to, and what it's about. */
export const headLines = (mail: Mail): Line[] => [
  ["To", mail.toRecipients],
  ["Cc", mail.ccRecipients],
  ["Bcc", mail.bccRecipients],
  ["Subject", mail.subject || "(none)"],
];

/** A mail that somebody sent already, to know which one it is. */
export const sentLines = (mail: Mail): Line[] => [
  ["From", mail.sender],
  ["Date", mail.date],
  ["Subject", mail.subject || "(none)"],
  ["Attachments", mail.attachments.map(({ filename }) => filename)],
  ["Link", mail.viewUrl],
];

export const quoteOf = (mail: Mail) =>
  startOf(mail.plaintextBody ?? mail.snippet ?? "(no text)", MOST_TO_QUOTE);

/** All of a mail's text. Refuses one that nobody would read to the end. */
export function wholeText({ plaintextBody, viewUrl }: Mail): string {
  const text = plaintextBody ?? "";
  if (text.length <= MOST_TO_READ) return text || "(no text)";
  throw new ToolError(
    "invalid_input",
    `The owner has to read this before they approve it, and ${text.length} characters are too many. They can send it in Gmail${viewUrl ? `: ${viewUrl}` : "."}`,
  );
}
