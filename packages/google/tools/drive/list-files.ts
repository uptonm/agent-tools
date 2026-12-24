import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { listFiles } from "../../operations/drive/files";
import { findFiles } from "../../operations/drive/through-servers";
import { untrusted } from "../../untrusted";
import { limit, pageToken, text } from "../inputs";

export const listFilesTool = defineGoogleTool("drive", {
  name: "google_drive_list_files",
  description:
    "Find files in Google Drive, including shared drives. Without q, lists everything that isn't in the trash.",
  effect: "read",
  input: z.strictObject({
    q: text()
      .default("trashed = false")
      .describe(
        "In Drive's query language: name contains 'budget' and mimeType = 'application/pdf' and trashed = false. Use '<folder ID>' in parents for what's in a folder, with an ID from google_drive_list_folders.",
      ),
    orderBy: text().optional().describe("Such as modifiedTime desc, or name."),
    driveId: text()
      .optional()
      .describe(
        "Only this shared drive: its ID, from google_drive_list_shared_drives.",
      ),
    limit: limit(100, 1000),
    pageToken,
    fields: text()
      .optional()
      .describe("Drive's fields to return: nextPageToken,files(id,name)."),
  }),
  run: async ({ limit: pageSize, ...input }, client) =>
    untrusted(await listFiles(client, { ...input, pageSize })),
  throughServers: {
    description:
      "Find files in Google Drive, including shared drives, up to 100 at a time. Without q, lists everything that isn't in the trash. Only sorts by modifiedTime or viewedByMeTime, and always returns the same fields.",
    run: async ({ limit: pageSize, fields: _, ...input }, servers) =>
      untrusted(await findFiles(servers, { ...input, pageSize })),
  },
});
