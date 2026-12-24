import { z } from "zod";
import { defineGoogleTool } from "../../google-tool";
import { getFile } from "../../operations/drive/files";
import { findFile } from "../../operations/drive/find-file";
import { describeFile } from "../../operations/drive/through-servers";
import { untrusted } from "../../untrusted";
import { text } from "../inputs";
import { file } from "./inputs";

export const getFileTool = defineGoogleTool("drive", {
  name: "google_drive_get_file",
  description:
    "Get everything Google Drive knows about one file, but not what's in it.",
  effect: "read",
  input: z.strictObject({
    file,
    fields: text()
      .default("*")
      .describe("Drive's fields to return: id,name,parents,permissions."),
  }),
  async run({ file, fields }, client) {
    const { id } = await findFile(client, file);
    return untrusted(await getFile(client, id, fields));
  },
  throughServers: {
    description:
      "Get everything Google Drive knows about one file, but not what's in it. Always returns the same fields. For who can open it, use google_drive_list_file_access.",
    run: async ({ file }, servers) =>
      untrusted(await describeFile(servers, file)),
  },
});
