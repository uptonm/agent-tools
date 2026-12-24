import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GoogleClient } from "../../client";
import { pickFile } from "../../pick-file";
import { getFile, listFiles } from "./files";

const FIELDS = "id,name,mimeType,size,webViewLink";
const foundSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  size: z.string().optional(),
  webViewLink: z.string().optional(),
});
export type FoundFile = z.output<typeof foundSchema>;

/** Drive's IDs are long and have no spaces or dots, unlike most names. */
const LOOKS_LIKE_ID = /^[A-Za-z0-9_-]{19,}$/;

const quote = (text: string) =>
  `'${text.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;

async function findById(client: GoogleClient, id: string) {
  if (!LOOKS_LIKE_ID.test(id)) return undefined;
  try {
    return await getFile(client, id, FIELDS);
  } catch (error) {
    // Then it may be a name after all.
    if (error instanceof ToolError && error.code === "not_found")
      return undefined;
    throw error;
  }
}

/** Finds the one file with this ID or exact name. Refuses to guess. */
export async function findFile(
  client: GoogleClient,
  idOrName: string,
): Promise<FoundFile> {
  const byId = await findById(client, idOrName);
  if (byId) return foundSchema.parse(byId);

  const name = quote(idOrName);
  return pickFile<FoundFile>(
    idOrName,
    (file) => file.name,
    async (pageToken) => {
      const { files, nextPageToken } = await listFiles(client, {
        // `contains` alone only looks at how words start.
        q: `(name = ${name} or name contains ${name}) and trashed = false`,
        pageSize: 1000,
        fields: `nextPageToken,files(${FIELDS})`,
        ...(pageToken && { pageToken }),
      });
      return { files: z.array(foundSchema).parse(files), nextPageToken };
    },
  );
}
