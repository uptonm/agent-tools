import type { FilePlace } from "../db/repo-texts";

/**
 * How everybody else calls a text: GitHub's ID of the repo and the path in it,
 * such as `1234/docs/specs/backups.md`. It stays the same when the repo gets
 * another name.
 */
export const placeOf = ({ repoId, path }: FilePlace) => `${repoId}/${path}`;

/** The database has no room for a much longer one. */
const MOST_BYTES = 1_000;
/** Such as the end of a line, or half a character. Nobody sees them, and the database doesn't take all of them. */
const UNSEEN = /[\p{Cc}\p{Cs}]/u;

/** Whether a Markdown file in this folder can be there, and has a name that can be kept. */
export const isPathIn = (folder: string, path: string): boolean =>
  path.startsWith(`${folder}/`) &&
  /\.md$/i.test(path) &&
  path.split("/").every((part) => !/^\.{0,2}$/.test(part)) &&
  !UNSEEN.test(path) &&
  Buffer.byteLength(path) <= MOST_BYTES;

/** Undefined for anything that can't be a Markdown file in this folder. */
export function readPlace(
  place: string,
  folder: string,
): FilePlace | undefined {
  const [, id = "", path = ""] = place.match(/^([1-9]\d{0,14})\/(.+)$/s) ?? [];
  return isPathIn(folder, path) ? { repoId: Number(id), path } : undefined;
}
