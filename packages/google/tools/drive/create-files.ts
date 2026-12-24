import { fileInput } from "@agent-tools/internal";
import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { privateFolder } from "../../operations/drive/who-sees";
import { readRows, toCsv } from "../../operations/table";
import { createFile, FOLDER } from "../../servers/files";
import { typeOf } from "../file-types";
import { folder, name } from "./inputs";

/** What makes something new in Drive. Nobody else sees it, so none of these always asks. */

export const uploadFileTool = defineServerTool("driveFiles", {
  name: "google_drive_upload_file",
  description:
    "Put a file of up to 3 MB in Google Drive, as it is. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    file: fileInput().describe("The file."),
    name: name.describe("What to call it, with its ending: offer.pdf."),
    folder,
  }),
  privateInputs: ["file"],
  action: ({ name }) => `upload ${name} to Drive`,
  run: async ({ file, name, folder }, google) =>
    createFile(google, {
      title: name,
      base64Content: file,
      contentMimeType: typeOf(name),
      disableConversionToGoogleType: true,
      parentId: await privateFolder(google, folder),
    }),
});

export const createFolderTool = defineServerTool("driveFiles", {
  name: "google_drive_create_folder",
  description: "Make a folder in Google Drive. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({ name, folder }),
  action: ({ name }) => `make the folder ${name} in Drive`,
  run: async ({ name, folder }, google) =>
    createFile(google, {
      title: name,
      contentMimeType: FOLDER,
      parentId: await privateFolder(google, folder),
    }),
});

export const createDocTool = defineServerTool("driveFiles", {
  name: "google_drive_create_doc",
  description: "Make a Google Doc from text. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    name,
    text: z.string().min(1).describe("What's in it. Plain text."),
    folder,
  }),
  privateInputs: ["text"],
  action: ({ name }) => `make the Google Doc ${name}`,
  run: async ({ name, text, folder }, google) =>
    createFile(google, {
      title: name,
      textContent: text,
      contentMimeType: "text/plain",
      parentId: await privateFolder(google, folder),
    }),
});

export const createSheetTool = defineServerTool("driveFiles", {
  name: "google_drive_create_sheet",
  description:
    "Make a Google Sheet from CSV, without formulas. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    name,
    rows: z.string().min(1).describe("The rows, as CSV."),
    folder,
  }),
  privateInputs: ["rows"],
  action: ({ name }) => `make the Google Sheet ${name}`,
  async run({ name, rows, folder }, google) {
    return createFile(google, {
      title: name,
      // Google would turn a cell that looks like a formula into one.
      textContent: toCsv(readRows(rows)),
      contentMimeType: "text/csv",
      parentId: await privateFolder(google, folder),
    });
  },
});
