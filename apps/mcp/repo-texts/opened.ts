import {
  type FilePlace,
  readTexts,
  type Shelf,
  type Version,
} from "../db/repo-texts";

/**
 * Texts that this server has opened already. The database's plan has a limit
 * for what it sends in a month, so a search only fetches what changed.
 */

/** In characters, for everybody together. */
const MOST_KEPT = 8_000_000;

/** By what's in them, the ones that were used last at the end. */
const opened = new Map<string, string>();
let kept = 0;

function keep(key: string, text: string) {
  kept += text.length - (opened.get(key)?.length ?? 0);
  opened.delete(key);
  opened.set(key, text);
  for (const [oldest, { length }] of opened) {
    if (kept <= MOST_KEPT) return;
    opened.delete(oldest);
    kept -= length;
  }
}

interface Wanted extends FilePlace {
  /** The ID of the version that's asked for. */
  readonly blob: string | null;
}

/** The text of each file in one version, or undefined for one that can't be shown. */
export async function openTexts<File extends Wanted>(
  shelf: Shelf,
  files: readonly File[],
  version: Version,
): Promise<Map<File, string | undefined>> {
  const keyOf = ({ repoId, blob }: Pick<Wanted, "repoId" | "blob">) =>
    `${shelf.userId}/${repoId}/${blob}`;
  const texts = new Map(files.map((file) => [file, opened.get(keyOf(file))]));
  const missing = files.filter(
    (file) => file.blob !== null && texts.get(file) === undefined,
  );
  const read = new Map(
    (await readTexts(shelf, missing, version)).map((row) => [
      keyOf(row),
      row.text,
    ]),
  );
  for (const file of files) {
    const key = keyOf(file);
    const text = texts.get(file) ?? read.get(key);
    texts.set(file, text);
    if (text !== undefined) keep(key, text);
  }
  return texts;
}
