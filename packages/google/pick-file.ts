import { ToolError } from "@agent-tools/internal";

/** A page may have fewer files than it was asked for, and still have a next one. */
const MOST_PAGES = 5;

/**
 * Finds the one file with this exact name on the pages of a search for it.
 * Refuses to guess, also when there are more files than it reads.
 */
export async function pickFile<File extends { readonly id: string }>(
  name: string,
  nameOf: (file: File) => string,
  listPage: (pageToken: string | undefined) => Promise<{
    readonly files: readonly File[];
    readonly nextPageToken?: string | undefined;
  }>,
  { what = "file" } = {},
): Promise<File> {
  // By ID, because the same file can be on a list twice.
  const byId = new Map<string, File>();
  let pageToken: string | undefined;
  for (let pages = 0; pages < MOST_PAGES; pages++) {
    const page = await listPage(pageToken);
    for (const file of page.files) byId.set(file.id, file);
    pageToken = page.nextPageToken;
    if (!pageToken) break;
  }
  const hasMore = Boolean(pageToken);

  const found = [...byId.values()];
  const wanted = name.toLowerCase();
  const exact = found.filter((file) => nameOf(file).toLowerCase() === wanted);
  const [file, ...others] = exact;
  if (file && others.length === 0 && !hasMore) return file;

  // Names stay out of errors, because errors are logged.
  const candidates = exact.length > 0 ? exact : found;
  const ids = candidates.slice(0, 10).map(({ id }) => id);
  const close = ids.length > 0 ? ` These come close: ${ids.join(", ")}.` : "";
  const hint = `Pass an ID.${close}`;
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      `Several ${what}s have that name. ${hint}`,
    );
  }
  if (hasMore) {
    throw new ToolError(
      "ambiguous",
      `Too many ${what}s have a name like that, so there may be another one. ${hint}`,
    );
  }
  throw new ToolError(
    "not_found",
    `No ${what} has that ID or exact name.${close && ` ${hint}`}`,
  );
}
