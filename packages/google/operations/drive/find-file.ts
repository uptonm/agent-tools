import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GoogleClient } from "../../client";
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
  const { files } = await listFiles(client, {
    // `contains` alone only looks at how words start.
    q: `(name = ${name} or name contains ${name}) and trashed = false`,
    pageSize: 1000,
    fields: `files(${FIELDS})`,
  });
  const found = z.array(foundSchema).parse(files);
  const wanted = idOrName.toLowerCase();
  const exact = found.filter(({ name }) => name.toLowerCase() === wanted);
  const [file, ...others] = exact;
  if (file && others.length === 0) return file;

  // Names stay out of errors, because errors are logged.
  const candidates = exact.length > 0 ? exact : found;
  const ids = candidates.slice(0, 10).map(({ id }) => id);
  const hint = `Pass an ID. These come close: ${ids.join(", ")}.`;
  if (exact.length > 0) {
    throw new ToolError("ambiguous", `Several files have that name. ${hint}`);
  }
  throw new ToolError(
    "not_found",
    `No file has that ID or exact name.${ids.length > 0 ? ` ${hint}` : ""}`,
  );
}
