import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts, startOf } from "../../lines";
import { othersWithAccess } from "../../operations/drive/who-sees";
import type { GoogleServers } from "../../servers/client";
import {
  appendText,
  readParagraphs,
  replaceText,
} from "../../servers/documents";
import { type DriveFile, findDocument } from "../../servers/files";
import { file } from "./inputs";

/** Which document, and who else sees the change. */
export async function describeOpenFile(
  google: GoogleServers,
  { id, title, viewUrl }: DriveFile,
): Promise<string> {
  const others = await othersWithAccess(google, id);
  return lines([
    ["In", title],
    ["Others who can open it", others.length > 0 ? others : "nobody"],
    ["Link", viewUrl],
  ]);
}

export const appendToDocTool = defineServerTool("driveFiles", {
  name: "google_drive_append_to_doc",
  title: "Add to a Drive doc",
  description:
    "Add text at the end of a Google Doc, as a new paragraph. Needs confirm: true.",
  effect: "write",
  careful: "Others may see it",
  input: z.strictObject({
    file,
    text: z.string().min(1).describe("The text. Plain."),
  }),
  privateInputs: ["text"],
  action: ({ file }) => `add text to ${file}`,
  preview: async ({ file }, google) =>
    describeOpenFile(google, await findDocument(google, file)),
  async run({ file, text }, google) {
    const { id, viewUrl } = await findDocument(google, file);
    await appendText(google, id, text);
    return { added: true, id, url: viewUrl };
  },
});

/** The paragraphs that hold a text, and how often it's in them. */
async function findText(google: GoogleServers, id: string, text: string) {
  const paragraphs = await readParagraphs(google, id);
  const found = paragraphs.filter((paragraph) => paragraph.includes(text));
  const count = found.reduce(
    (sum, paragraph) => sum + paragraph.split(text).length - 1,
    0,
  );
  if (count > 0) return { count, found };
  throw new ToolError(
    "not_found",
    "That text isn't in the document. Capital letters count, and it has to be within one paragraph.",
  );
}

const MOST_SHOWN = 10;

export const replaceInDocTool = defineServerTool("driveFiles", {
  name: "google_drive_replace_in_doc",
  title: "Replace text in a Drive doc",
  description:
    "Replace a text everywhere in a Google Doc. Capital letters count. Needs confirm: true.",
  effect: "destructive",
  careful: "Replaces what's there",
  input: z.strictObject({
    file,
    find: z
      .string()
      .min(1)
      .regex(/^[^\r\n]+$/, "Must be within one paragraph.")
      .describe("The text to replace, within one paragraph."),
    replacement: z.string().describe("What to put there. Empty removes it."),
  }),
  privateInputs: ["find", "replacement"],
  action: ({ file }) => `replace text in ${file}`,
  async preview({ file, find }, google) {
    const document = await findDocument(google, file);
    const [about, { count, found }] = await Promise.all([
      describeOpenFile(google, document),
      findText(google, document.id, find),
    ]);
    const more = found.length - MOST_SHOWN;
    return parts(
      about,
      `${count === 1 ? "It's replaced once" : `It's replaced ${count} times`}, in:`,
      found
        .slice(0, MOST_SHOWN)
        .map((paragraph) => `- ${startOf(paragraph.trim(), 300)}`)
        .join("\n"),
      more > 0 && `and in ${more} more paragraphs.`,
    );
  },
  async run({ file, find, replacement }, google) {
    const { id, viewUrl } = await findDocument(google, file);
    const { count } = await findText(google, id, find);
    const replaced = await replaceText(google, id, find, replacement);
    return { replaced: replaced ?? count, id, url: viewUrl };
  },
});
