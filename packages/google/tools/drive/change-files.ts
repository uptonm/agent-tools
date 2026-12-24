import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { lines, parts } from "../../lines";
import {
  othersWithAccess,
  privateFolder,
} from "../../operations/drive/who-sees";
import type { GoogleServers } from "../../servers/client";
import {
  copyFile,
  type DriveFile,
  FOLDER,
  findFile,
  findFolder,
  readFile,
  shareFile,
  trashFile,
  updateFile,
} from "../../servers/files";
import { text } from "../inputs";
import { file, folder, name } from "./inputs";

const kindOf = ({ mimeType }: DriveFile) =>
  mimeType === FOLDER ? "Folder" : "File";

/** Which file a preview is about, and who else can open it. */
async function describeFile(
  google: GoogleServers,
  found: DriveFile,
): Promise<string> {
  const others = await othersWithAccess(google, found.id);
  return lines([
    [kindOf(found), found.title],
    ["Owner", found.owner],
    ["Others who can open it", others.length > 0 ? others : "nobody"],
    ["Link", found.viewUrl],
  ]);
}

/** The name of the folder that a file is in, unless the owner can't open that one. */
async function folderOf(google: GoogleServers, { parentId }: DriveFile) {
  if (!parentId) return undefined;
  try {
    return (await readFile(google, parentId)).title;
  } catch (error) {
    if (error instanceof ToolError && error.code === "not_found") {
      return undefined;
    }
    throw error;
  }
}

export const renameFileTool = defineServerTool("driveFiles", {
  name: "google_drive_rename_file",
  description: "Rename a file or folder in Google Drive. Needs confirm: true.",
  effect: "destructive",
  careful: "Others may see it",
  input: z.strictObject({ file, name: name.describe("The new name.") }),
  action: ({ file, name }) => `rename ${file} to ${name} in Drive`,
  preview: async ({ file }, google) =>
    describeFile(google, await findFile(google, file)),
  async run({ file, name }, google) {
    const { id } = await findFile(google, file);
    return updateFile(google, { fileId: id, title: name });
  },
});

export const copyFileTool = defineServerTool("driveFiles", {
  name: "google_drive_copy_file",
  description:
    "Copy a file in Google Drive. Only I can open the copy. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    file,
    name: name
      .optional()
      .describe("What to call the copy. Copy of … by default."),
    folder,
  }),
  action: ({ file }) => `copy ${file} in Drive`,
  async run({ file, name, folder }, google) {
    const { id } = await findFile(google, file);
    const parentId = await privateFolder(google, folder);
    return copyFile(google, { fileId: id, title: name, parentId });
  },
});

export const moveFileTool = defineServerTool("driveFiles", {
  name: "google_drive_move_file",
  description:
    "Move a file or folder to another folder in Google Drive. Who can open that folder can open it then. Needs confirm: true.",
  effect: "destructive",
  careful: "Changes who sees it",
  input: z.strictObject({
    file,
    folder: text().describe(
      "The ID or exact name of the folder it goes to, or root for the top of My Drive. Refused when several match.",
    ),
  }),
  action: ({ file, folder }) => `move ${file} to ${folder} in Drive`,
  async preview({ file, folder }, google) {
    const [found, target] = await Promise.all([
      findFile(google, file),
      findFolder(google, folder),
    ]);
    const [from, isNow, willSee] = await Promise.all([
      folderOf(google, found),
      describeFile(google, found),
      othersWithAccess(google, target.id),
    ]);
    return parts(
      isNow,
      lines([
        ["From", from],
        ["To", target.title],
        [
          "Others who can open that folder",
          willSee.length > 0 ? willSee : "nobody",
        ],
      ]),
    );
  },
  async run({ file, folder }, google) {
    const [found, target] = await Promise.all([
      findFile(google, file),
      findFolder(google, folder),
    ]);
    return updateFile(google, { fileId: found.id, parentId: target.id });
  },
});

export const trashFileTool = defineServerTool("driveFiles", {
  name: "google_drive_trash_file",
  description:
    "Move a file or folder in Google Drive to the trash, with everything in it. Drive deletes it after 30 days. I can take it out before that, in Drive. Needs confirm: true.",
  effect: "destructive",
  careful: "Deletes after 30 days",
  input: z.strictObject({ file }),
  action: ({ file }) => `move ${file} to the trash in Drive`,
  preview: async ({ file }, google) =>
    describeFile(google, await findFile(google, file)),
  async run({ file }, google) {
    const { id } = await findFile(google, file);
    await trashFile(google, id);
    return { trashed: true, id };
  },
});

export const shareFileTool = defineServerTool("driveFiles", {
  name: "google_drive_share_file",
  description:
    "Share a file or folder in Google Drive with one person. Only I can end that, in Drive. Needs confirm: true.",
  effect: "destructive",
  careful: "Shares with other people",
  input: z.strictObject({
    file,
    email: z.email().describe("Who gets it."),
    role: z
      .enum(["reader", "commenter", "writer"])
      .default("reader")
      .describe("What they may do. A writer can change it."),
  }),
  action: ({ file, email, role }) =>
    `share ${file} in Drive with ${email} as ${role}`,
  async preview({ file }, google) {
    const found = await findFile(google, file);
    return parts(
      await describeFile(google, found),
      kindOf(found) === "Folder" &&
        "They get everything in this folder, also what's added later.",
      "No agent can undo this. You can, in Drive: open the link, then Share.",
    );
  },
  async run({ file, email, role }, google) {
    const { id, viewUrl } = await findFile(google, file);
    await shareFile(google, { fileId: id, emailAddress: email, role });
    return { shared: true, id, with: email, role, url: viewUrl };
  },
});
