import { ToolError } from "@agent-tools/internal";
import type { GoogleClient } from "../../client";
import { exportFormat } from "./export-formats";
import { type FoundFile, findFile } from "./find-file";

/** The limit of `toolFile`. Checked here first, to skip the download and give a link. */
const MAX_BYTES = 3_000_000;

const GOOGLE_TYPE = "application/vnd.google-apps.";
const FOLDER = `${GOOGLE_TYPE}folder`;

const refuse = (message: string) => new ToolError("invalid_input", message);

type Known = Pick<FoundFile, "mimeType" | "size" | "webViewLink">;

const tooLarge = ({ webViewLink }: Known) =>
  `The file is over 3 MB, which is too large to send here. ${webViewLink ? `Open it in Drive: ${webViewLink}` : "Open it in Drive."}`;

/** Refuses what can't be downloaded, before asking for it. */
export function checkDownload(file: Known): void {
  if (file.mimeType === FOLDER) {
    throw refuse("That is a folder. List its files and download those.");
  }
  if (file.mimeType.startsWith(GOOGLE_TYPE)) {
    throw refuse("That is a Google document. Export it instead.");
  }
  if (Number(file.size ?? 0) > MAX_BYTES) throw refuse(tooLarge(file));
}

/** The same for what can't be converted. */
export function checkExport(file: Known): void {
  if (!file.mimeType.startsWith(GOOGLE_TYPE)) {
    throw refuse("That is not a Google document. Download it instead.");
  }
  if (file.mimeType === FOLDER) {
    throw refuse("That is a folder. List its files and export those.");
  }
}

/** For a file whose size nobody knew before. */
export function checkBytes(bytes: Buffer, file: Known): void {
  if (bytes.length > MAX_BYTES) throw refuse(tooLarge(file));
}

/** The bytes of a file that was uploaded to Drive. */
export async function downloadFile(client: GoogleClient, idOrName: string) {
  const file = await findFile(client, idOrName);
  checkDownload(file);
  const request = {
    path: ["files", file.id],
    query: { alt: "media", supportsAllDrives: true },
  };
  const bytes = await client.bytes(request, MAX_BYTES, tooLarge(file));
  return { id: file.id, name: file.name, mimeType: file.mimeType, bytes };
}

/** A Google document, sheet, slides or drawing, converted to another format. */
export async function exportFile(
  client: GoogleClient,
  idOrName: string,
  format: string,
) {
  const file = await findFile(client, idOrName);
  checkExport(file);
  const { mimeType, extension } = exportFormat(format);
  const request = {
    path: ["files", file.id, "export"],
    query: { mimeType },
  };
  const bytes = await client.bytes(request, MAX_BYTES, tooLarge(file));
  const name = `${file.name}.${extension}`;
  return { id: file.id, name, mimeType, bytes };
}
