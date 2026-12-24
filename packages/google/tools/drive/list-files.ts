import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { listFiles } from "../../operations/drive/files";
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
        "In Drive's query language: name contains 'budget' and mimeType = 'application/pdf' and trashed = false. Use '<folder ID>' in parents for a folder.",
      ),
    orderBy: text().optional().describe("Such as modifiedTime desc, or name."),
    driveId: text().optional().describe("Only this shared drive."),
    limit: limit(100, 1000),
    pageToken,
    fields: text()
      .optional()
      .describe("Drive's fields to return: nextPageToken,files(id,name)."),
  }),
  run: async ({ limit: pageSize, ...input }, client) =>
    untrusted(await listFiles(client, { ...input, pageSize })),
});
