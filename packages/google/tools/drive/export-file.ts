import { toolFile } from "@agent-tools/internal";
import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { FORMAT_NAMES } from "../../operations/drive/export-formats";
import { exportFile } from "../../operations/drive/file-content";
import { exportFile as exportThroughServers } from "../../operations/drive/through-servers";
import { untrusted } from "../../untrusted";
import { text } from "../inputs";
import { file } from "./inputs";

const answerWith = ({
  id,
  name,
  mimeType,
  bytes,
}: Awaited<ReturnType<typeof exportFile>>) => ({
  ...untrusted({ id, name, mimeType, size: bytes.length }),
  file: toolFile(name, mimeType, bytes),
});

export const exportFileTool = defineGoogleTool("drive", {
  name: "google_drive_export_file",
  description:
    "Convert a Google document, sheet, slides or drawing to another format and get it, up to 3 MB. For uploaded files, use google_drive_download_file.",
  effect: "read",
  returnsFile: true,
  input: z.strictObject({
    file,
    format: text().describe(`${FORMAT_NAMES}, or a full MIME type.`),
  }),
  run: async ({ file, format }, client) =>
    answerWith(await exportFile(client, file, format)),
  throughServers: {
    run: async ({ file, format }, servers) =>
      answerWith(await exportThroughServers(servers, file, format)),
  },
});
