import { fileInput } from "@agent-tools/internal";
import { z } from "zod";
import type { NewMail } from "../../servers/mail";
import { typeOf } from "../file-types";
import { emails, text } from "../inputs";

/** Inputs that the tools for writing mail share. */

export const to = emails()
  .optional()
  .describe("Addresses, separated by commas.");
export const cc = emails()
  .optional()
  .describe("Addresses that get a copy, separated by commas.");
export const bcc = emails()
  .optional()
  .describe("The same, but the others don't see them.");

export const subject = text().optional().describe("The subject.");

export const body = z
  .string()
  .min(1)
  .describe("The text. Plain, without Markdown.");

export const attachment = {
  file: fileInput().optional().describe("One file to attach, up to 3 MB."),
  fileName: text()
    .optional()
    .describe("What the attached file is called, with its ending: offer.pdf."),
};

export const FILE_NAME_MISSING = {
  path: ["fileName"],
  message: "Send file and fileName together.",
};
export const hasFileName = ({
  file,
  fileName,
}: {
  file?: string | undefined;
  fileName?: string | undefined;
}) => (file === undefined) === (fileName === undefined);

/** A mail as the caller sent it, for Google. */
export function toMail<
  Input extends { file?: string | undefined; fileName?: string | undefined },
>({ file, fileName, ...mail }: Input) {
  if (file === undefined || fileName === undefined) return mail;
  const content = { filename: fileName, mimeType: typeOf(fileName) };
  return { ...mail, attachments: [{ ...content, content: file }] };
}

/** Everybody a mail goes to, for the first line of an approval. */
export const recipients = ({ to = [], cc = [], bcc = [] }: NewMail) =>
  [...to, ...cc, ...bcc].join(", ");

export const hasRecipient = (mail: NewMail) => recipients(mail) !== "";
export const NO_RECIPIENT = {
  path: ["to"],
  message: "Say who gets it: send to, cc or bcc.",
};
