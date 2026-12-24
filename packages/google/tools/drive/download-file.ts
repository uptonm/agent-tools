import { toolFile } from "@agent-tools/internal";
import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { downloadFile } from "../../operations/drive/file-content";
import { downloadFile as downloadThroughServers } from "../../operations/drive/through-servers";
import { untrusted } from "../../untrusted";
import { file } from "./inputs";

const answerWith = ({
  id,
  name,
  mimeType,
  bytes,
}: Awaited<ReturnType<typeof downloadFile>>) => ({
  ...untrusted({ id, name, mimeType, size: bytes.length }),
  file: toolFile(name, mimeType, bytes),
});

export const downloadFileTool = defineGoogleTool("drive", {
  name: "google_drive_download_file",
  description:
    "Get an uploaded file from Google Drive, such as a PDF or an image, up to 3 MB. For Google's own documents, use google_drive_export_file.",
  effect: "read",
  returnsFile: true,
  input: z.strictObject({ file }),
  run: async ({ file }, client) => answerWith(await downloadFile(client, file)),
  throughServers: {
    run: async ({ file }, servers) =>
      answerWith(await downloadThroughServers(servers, file)),
  },
});
