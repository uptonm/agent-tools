import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GoogleServers } from "./client";

const fileSchema = z.looseObject({
  id: z.string(),
  title: z.string().default("(no name)"),
  mimeType: z.string().default(""),
  fileSize: z.string().optional(),
  parentId: z.string().optional(),
  sharedDriveId: z.string().optional(),
  owner: z.string().optional(),
  ownerName: z.string().optional(),
  modifiedTime: z.string().optional(),
  trashed: z.boolean().default(false),
  viewUrl: z.string().optional(),
});
export type DriveFile = z.output<typeof fileSchema>;

export const FOLDER = "application/vnd.google-apps.folder";
/** The top of My Drive. Nobody can share it, and Google takes this for its ID. */
export const TOP = { id: "root", title: "My Drive" };
const DOCUMENT = "application/vnd.google-apps.document";
const SPREADSHEET = "application/vnd.google-apps.spreadsheet";

const pageSchema = z.object({
  files: z.array(fileSchema).default([]),
  nextPageToken: z.string().optional(),
});

export const searchFiles = (
  google: GoogleServers,
  search: {
    query: string;
    pageSize: number;
    pageToken?: string | undefined;
    orderBy?: string | undefined;
  },
) =>
  google.read(
    "drive",
    "search_files",
    { ...search, excludeContentSnippets: true },
    pageSchema,
  );

export const readFile = (
  google: GoogleServers,
  fileId: string,
): Promise<DriveFile> =>
  google.read(
    "drive",
    "get_file_metadata",
    { fileId, excludeContentSnippets: true, includeRichMetadata: true },
    fileSchema,
  );

const drivesSchema = z.object({
  sharedDrives: z
    .array(
      z.looseObject({
        id: z.string(),
        name: z.string().optional(),
        hidden: z.boolean().default(false),
      }),
    )
    .default([]),
  nextPageToken: z.string().optional(),
});

export const listSharedDrives = (
  google: GoogleServers,
  page: { pageSize: number; pageToken?: string | undefined },
) => google.read("drive", "list_shared_drives", page, drivesSchema);

/** Drive's IDs are long and have no spaces or dots, unlike most names. A shared drive's are the shortest. */
const LOOKS_LIKE_ID = /^[A-Za-z0-9_-]{19,}$/;

export const quote = (text: string) =>
  `'${text.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;

async function findById(google: GoogleServers, id: string) {
  if (!LOOKS_LIKE_ID.test(id)) return undefined;
  try {
    return await readFile(google, id);
  } catch (error) {
    // Then it may be a name after all.
    if (error instanceof ToolError && error.code === "not_found") {
      return undefined;
    }
    throw error;
  }
}

/** Finds the one file with this ID or exact name. Refuses to guess. */
export async function findFile(
  google: GoogleServers,
  idOrName: string,
  { isFolder = false } = {},
): Promise<DriveFile> {
  const byId = await findById(google, idOrName);
  if (byId) return byId;

  const { files, nextPageToken } = await searchFiles(google, {
    query: `title contains ${quote(idOrName)}${isFolder ? ` and mimeType = '${FOLDER}'` : ""}`,
    pageSize: 100,
  });
  const wanted = idOrName.toLowerCase();
  // The same file can be on a list twice.
  const found = [...new Map(files.map((file) => [file.id, file])).values()];
  const exact = found.filter(({ title }) => title.toLowerCase() === wanted);
  const [file, ...others] = exact;
  if (file && others.length === 0 && !nextPageToken) return file;

  // Names stay out of errors, because errors are logged.
  const candidates = exact.length > 0 ? exact : found;
  const ids = candidates.slice(0, 10).map(({ id }) => id);
  const close = ids.length > 0 ? ` These come close: ${ids.join(", ")}.` : "";
  const hint = `Pass an ID.${close}`;
  const what = isFolder ? "folder" : "file";
  if (exact.length > 1) {
    throw new ToolError(
      "ambiguous",
      `Several ${what}s have that name. ${hint}`,
    );
  }
  if (nextPageToken) {
    throw new ToolError(
      "ambiguous",
      `Too many ${what}s have a name like that, so there may be another one. ${hint}`,
    );
  }
  throw new ToolError(
    "not_found",
    `No ${what} has that ID or exact name.${close && ` ${hint}`}`,
  );
}

const refuseKind = (message: string) => new ToolError("invalid_input", message);

export async function findFolder(
  google: GoogleServers,
  idOrName: string,
): Promise<Pick<DriveFile, "id" | "title">> {
  if (idOrName === TOP.id) return TOP;
  const folder = await findFile(google, idOrName, { isFolder: true });
  if (folder.mimeType === FOLDER) return folder;
  throw refuseKind("That isn't a folder.");
}

export async function findDocument(google: GoogleServers, idOrName: string) {
  const file = await findFile(google, idOrName);
  if (file.mimeType === DOCUMENT) return file;
  throw refuseKind("That isn't a Google Doc.");
}

export async function findSpreadsheet(google: GoogleServers, idOrName: string) {
  const file = await findFile(google, idOrName);
  if (file.mimeType === SPREADSHEET) return file;
  throw refuseKind("That isn't a Google Sheet.");
}

const permissionsSchema = z.object({
  permissions: z
    .array(
      z.looseObject({
        id: z.string().optional(),
        type: z.string().optional(),
        role: z.string().default("reader"),
        emailAddress: z.string().optional(),
        displayName: z.string().optional(),
        expirationTime: z.string().optional(),
      }),
    )
    .default([]),
});
export type Permission = z.output<
  typeof permissionsSchema
>["permissions"][number];

export async function listPermissions(
  google: GoogleServers,
  fileId: string,
): Promise<Permission[]> {
  const input = { fileId };
  const { permissions } = await google.read(
    "drive",
    "get_file_permissions",
    input,
    permissionsSchema,
  );
  return permissions;
}

/** Where to find a file. */
const place = ({ id, viewUrl }: DriveFile) => ({ id, url: viewUrl });

export const createFile = async (google: GoogleServers, file: object) =>
  place(await google.change("drive", "create_file", { ...file }, fileSchema));

export const copyFile = async (
  google: GoogleServers,
  copy: { fileId: string; title?: string | undefined; parentId: string },
) => place(await google.change("drive", "copy_file", copy, fileSchema));

export const updateFile = async (
  google: GoogleServers,
  change: { fileId: string; title?: string; parentId?: string },
) => place(await google.change("drive", "update_file", change, fileSchema));

export const trashFile = (google: GoogleServers, fileId: string) =>
  google.change("drive", "trash_file", { fileId }, z.unknown());

export const shareFile = (
  google: GoogleServers,
  share: { fileId: string; emailAddress: string; role: string },
) => google.change("drive", "share_file", share, z.unknown());
