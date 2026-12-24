import { z } from "zod";
import type { GoogleClient } from "../../client";

/** Everything is optional, because the caller can pick the fields. */
const fileSchema = z.looseObject({
  id: z.string().optional(),
  name: z.string().optional(),
  mimeType: z.string().optional(),
  size: z.string().optional(),
});

const pageSchema = z.object({
  files: z.array(fileSchema).default([]),
  nextPageToken: z.string().optional(),
});

const DEFAULT_FIELDS =
  "nextPageToken,files(id,name,mimeType,size,modifiedTime,trashed,parents,driveId,owners(displayName,emailAddress),webViewLink,shortcutDetails)";

export function listFiles(
  client: GoogleClient,
  options: {
    q: string;
    pageSize: number;
    orderBy?: string;
    driveId?: string;
    pageToken?: string;
    fields?: string;
  },
) {
  const query = {
    fields: DEFAULT_FIELDS,
    ...options,
    corpora: options.driveId && "drive",
    // Without both of these, Google leaves out shared drives.
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  };
  return client.json({ path: ["files"], query }, pageSchema);
}

export function getFile(client: GoogleClient, id: string, fields: string) {
  const query = { fields, supportsAllDrives: true };
  return client.json({ path: ["files", id], query }, fileSchema);
}
