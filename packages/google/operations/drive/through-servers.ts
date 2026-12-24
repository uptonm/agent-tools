import { ToolError } from "@agent-tools/internal";
import type { GoogleServers } from "../../servers/client";
import {
  type DriveFile,
  findFile,
  quote,
  readFile,
  searchFiles,
} from "../../servers/files";
import { exportFormat } from "./export-formats";
import { checkBytes, checkDownload, checkExport } from "./file-content";

/** What the earlier Drive tools do once they go through Google's servers. */

const MAX_FILES = 100;

const TEXT = /('(?:\\.|[^'\\])*')/;

/**
 * Drive's own search language in the words of Google's servers, which only
 * differ in a few. What's between quotes stays as it is.
 */
export function translate(q: string): string {
  return q
    .replaceAll(
      new RegExp(`${TEXT.source}\\s+in\\s+(parents|owners)\\b`, "g"),
      (_, value, list) =>
        `${list === "parents" ? "parentId" : "owner"} = ${value}`,
    )
    .split(TEXT)
    .map((part) =>
      part.startsWith("'")
        ? part
        : part
            .replaceAll(/\bname\b/g, "title")
            .replaceAll(/\bsharedWithMe\b(?!\s*!?=)/g, "sharedWithMe = true"),
    )
    .join("");
}

const SORTS = /^(modifiedTime|viewedByMeTime)( desc| asc)?$/;

/** Google's servers sort the newest first when nobody says, and Drive the oldest. */
function sortFrom(orderBy: string): string {
  const [, field, direction = " asc"] = orderBy.match(SORTS) ?? [];
  if (field) return field + direction;
  throw new ToolError(
    "invalid_input",
    "Google only sorts by modifiedTime or viewedByMeTime, each with desc for the newest first.",
  );
}

/** A file in the words of Drive's API. */
const describe = (file: DriveFile) => ({
  id: file.id,
  name: file.title,
  mimeType: file.mimeType,
  size: file.fileSize,
  modifiedTime: file.modifiedTime,
  trashed: file.trashed,
  parents: file.parentId ? [file.parentId] : undefined,
  driveId: file.sharedDriveId,
  owners: file.owner
    ? [{ displayName: file.ownerName, emailAddress: file.owner }]
    : undefined,
  webViewLink: file.viewUrl,
  shortcutDetails: file.shortcutDetails,
});

export async function findFiles(
  google: GoogleServers,
  search: {
    q: string;
    pageSize: number;
    orderBy?: string | undefined;
    driveId?: string | undefined;
    pageToken?: string | undefined;
  },
) {
  const { q, driveId, orderBy, pageToken } = search;
  const query = translate(q);
  const { files, nextPageToken } = await searchFiles(google, {
    // A shared drive has the same ID as the folder at its top.
    query: driveId ? `(${query}) and ${quote(driveId)} in ancestors` : query,
    pageSize: Math.min(search.pageSize, MAX_FILES),
    orderBy: orderBy && sortFrom(orderBy),
    pageToken,
  });
  return { files: files.map(describe), nextPageToken };
}

/** Everything that Google's servers say about one file. */
export async function describeFile(google: GoogleServers, idOrName: string) {
  const { id } = await findFile(google, idOrName);
  const file = await readFile(google, id);
  return { ...file, ...describe(file) };
}

export async function downloadFile(google: GoogleServers, idOrName: string) {
  const { id, ...file } = describe(await findFile(google, idOrName));
  checkDownload(file);
  const bytes = await google.readFile({ fileId: id });
  checkBytes(bytes, file);
  return { id, name: file.name, mimeType: file.mimeType, bytes };
}

export async function exportFile(
  google: GoogleServers,
  idOrName: string,
  format: string,
) {
  const { id, ...file } = describe(await findFile(google, idOrName));
  checkExport(file);
  const { mimeType, extension } = exportFormat(format);
  const bytes = await google.readFile({ fileId: id, exportMimeType: mimeType });
  checkBytes(bytes, file);
  return { id, name: `${file.name}.${extension}`, mimeType, bytes };
}
