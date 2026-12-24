import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import {
  FOLDER,
  findFolder,
  listSharedDrives,
  quote,
  searchFiles,
} from "../../servers/files";
import { untrusted } from "../../untrusted";
import { limit, pageToken, text } from "../inputs";

export const listSharedDrivesTool = defineServerTool("drive", {
  name: "google_drive_list_shared_drives",
  description:
    "List the shared drives that I'm in, with their IDs. Only Google accounts of a company or school have any.",
  effect: "read",
  input: z.strictObject({ limit: limit(50, 100), pageToken }),
  async run({ limit: pageSize, pageToken }, google) {
    const page = await listSharedDrives(google, { pageSize, pageToken });
    return untrusted({
      drives: page.sharedDrives.map(({ id, name, hidden }) => ({
        id,
        name,
        hidden,
      })),
      nextPageToken: page.nextPageToken,
    });
  },
});

export const listFoldersTool = defineServerTool("drive", {
  name: "google_drive_list_folders",
  description:
    "List the folders in Google Drive, each with its ID and that of the folder it's in. All of them, or only those directly inside of one.",
  effect: "read",
  input: z.strictObject({
    folder: text()
      .optional()
      .describe(
        "Only what's directly in this folder: its ID or exact name, or root for the top of My Drive.",
      ),
    driveId: text()
      .optional()
      .describe(
        "Only in this shared drive: its ID, from google_drive_list_shared_drives.",
      ),
    limit: limit(100, 100),
    pageToken,
  }),
  async run({ folder, driveId, limit: pageSize, pageToken }, google) {
    const parent = folder && (await findFolder(google, folder));
    const terms = [
      `mimeType = ${quote(FOLDER)}`,
      parent && `parentId = ${quote(parent.id)}`,
      // A shared drive has the same ID as the folder at its top.
      driveId && `${quote(driveId)} in ancestors`,
    ];
    const { files, nextPageToken } = await searchFiles(google, {
      query: terms.filter(Boolean).join(" and "),
      pageSize,
      pageToken,
    });
    return untrusted({
      folders: files.map(({ id, title, parentId, sharedDriveId, viewUrl }) => ({
        id,
        name: title,
        parentId,
        driveId: sharedDriveId,
        url: viewUrl,
      })),
      nextPageToken,
    });
  },
});
