import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { findFile, listPermissions } from "../../servers/files";
import { untrusted } from "../../untrusted";
import { file } from "./inputs";

export const listFileAccessTool = defineServerTool("drive", {
  name: "google_drive_list_file_access",
  description:
    "Who can open a file or folder in Google Drive, and what they may do with it.",
  effect: "read",
  input: z.strictObject({ file }),
  async run({ file }, google) {
    const { id, title, viewUrl } = await findFile(google, file);
    const permissions = await listPermissions(google, id);
    const about = { id, name: title, url: viewUrl };
    if (permissions.length === 0) {
      return untrusted({
        ...about,
        note: "Google doesn't say who can open it. That doesn't mean nobody can.",
      });
    }
    return untrusted({
      ...about,
      access: permissions.map(
        ({ type, role, emailAddress, displayName, expirationTime }) => ({
          type,
          role,
          email: emailAddress,
          name: displayName,
          until: expirationTime,
        }),
      ),
    });
  },
});
