import { toolFile } from "@agent-tools/internal";
import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { downloadFile } from "../../operations/drive/file-content";
import { untrusted } from "../../untrusted";
import { file } from "./inputs";

export const downloadFileTool = defineGoogleTool("drive", {
  name: "google_drive_download_file",
  description:
    "Get an uploaded file from Google Drive, such as a PDF or an image, up to 3 MB. For Google's own documents, use google_drive_export_file.",
  effect: "read",
  returnsFile: true,
  input: z.strictObject({ file }),
  async run({ file }, client) {
    const { id, name, mimeType, bytes } = await downloadFile(client, file);
    return {
      ...untrusted({ id, name, mimeType, size: bytes.length }),
      file: toolFile(name, mimeType, bytes),
    };
  },
});
